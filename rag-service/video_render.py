"""Render three locally decoded frames and one 24 kHz mono narration track."""
import base64
from functools import lru_cache
from html import escape
import os
from pathlib import Path
import subprocess

import numpy as np

RATE = 24000
FPS = 24
LEAD = 0.5
TAIL = 0.75


@lru_cache(maxsize=1)
def executable():
    try:
        from imageio_ffmpeg import get_ffmpeg_exe
        binary = get_ffmpeg_exe()
        run_ffmpeg(binary, ['-version'], 5)
        return binary
    except (ImportError, OSError, RuntimeError, subprocess.SubprocessError):
        return None


def run_ffmpeg(binary, args, timeout):
    # Never pass prompts, provider keys, URLs or arbitrary FFmpeg options to the encoder.
    env = {k: v for k, v in os.environ.items()
           if k.upper() in ('PATH', 'SYSTEMROOT', 'TEMP', 'TMP', 'WINDIR', 'LANG')}
    subprocess.run([binary, '-nostdin', '-loglevel', 'error', *args], check=True,
                   stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                   timeout=timeout, env=env, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))


def timings(pcm, lines):
    """Snap estimated sentence boundaries to quiet regions in the single voice take."""
    audio = np.frombuffer(pcm, dtype='<i2').astype('float32')
    if not 3 * RATE <= audio.size <= 35 * RATE or np.max(np.abs(audio)) < 100:
        raise ValueError('Missing or invalid narration')
    window = RATE // 50
    rms = np.sqrt(np.mean(audio[:audio.size // window * window].reshape(-1, window) ** 2, axis=1))
    energy = np.convolve(rms, np.ones(7) / 7, mode='same')
    seconds = audio.size / RATE
    weights = [len(line.split()) for line in lines]
    edges = [0]
    for i in (1, 2):
        target = seconds * sum(weights[:i]) / sum(weights)
        lower = edges[-1] + 1
        upper = seconds - (3 - i)
        target = min(max(target, lower), upper)
        # Prefer the nearest pause over a longer silence in another sentence.
        times = np.arange(len(rms)) / 50
        score = energy / max(float(energy.max()), 1) + 0.08 * np.abs(times - target)
        valid = (times >= lower) & (times <= upper) & (np.abs(times - target) <= seconds * .14)
        edges.append(float(times[np.argmin(np.where(valid, score, np.inf))]) if valid.any() else target)
    return [round((t + LEAD) * FPS) for t in [*edges, seconds]]


def captions(lines, edges):
    def stamp(frame):
        minutes, ms = divmod(round(frame * 1000 / FPS), 60000)
        return f'00:{minutes:02}:{ms // 1000:02}.{ms % 1000:03}'
    return 'WEBVTT\n\n' + ''.join(
        f'{stamp(start)} --> {stamp(end)}\n{escape(line)}\n\n'
        for line, start, end in zip(lines, edges, edges[1:]))


def render(folder: Path, edges, timeout):
    # Extend both sides of each edit by half a second for one-second dissolves.
    total = edges[-1] + round(TAIL * FPS)
    cuts = [0, edges[1], edges[2], total]
    inputs, filters = [], []
    for i in range(3):
        inputs += ['-i', str(folder / f'{i}.png')]
        frames = cuts[i + 1] - cuts[i] + (FPS if i == 1 else FPS // 2)
        progress = f'on/{frames - 1}'
        zoom = f'1.075-0.075*{progress}' if i == 2 else f'1+0.075*{progress}'
        filters.append(
            f'[{i}:v]scale=3840:2160,format=yuv444p,'
            f"zoompan=z='{zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':"
            f'd={frames}:s=1280x720:fps={FPS},setsar=1[v{i}]')
    inputs += ['-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', str(folder / 'voice.pcm')]
    filters += [
        f'[v0][v1]xfade=duration=1:offset={cuts[1]/FPS-.5}[pair]',
        f'[pair][v2]xfade=duration=1:offset={cuts[2]/FPS-.5},'
        f'fade=out:st={total/FPS-.55}:d=0.55,format=yuv420p[out]',
        f'[3:a]adelay={round(LEAD*1000)}:all=1,apad=pad_dur=1,loudnorm=I=-16:TP=-1.5:LRA=9,'
        f'atrim=duration={total/FPS}[voice]',
    ]
    if (folder / 'music.pcm').exists():
        inputs += ['-stream_loop', '-1', '-f', 's16le', '-ar', str(RATE), '-ac', '1',
                   '-i', str(folder / 'music.pcm')]
        filters[-1] = filters[-1].replace('[voice]', '[speech]')
        filters += [f'[4:a]volume=0.12,atrim=duration={total/FPS},afade=t=out:st={total/FPS-1}:d=1[music]',
                    '[speech][music]amix=inputs=2:duration=first:normalize=0[voice]']
    output = folder / 'film.mp4'
    run_ffmpeg(executable(), [
        '-filter_complex_threads', '2', *inputs, '-filter_complex', ';'.join(filters),
        '-map', '[out]', '-map', '[voice]', '-c:v', 'libx264', '-threads', '4', '-preset', 'veryfast',
        '-crf', '18', '-maxrate', '3200k', '-bufsize', '6400k', '-c:a', 'aac', '-ar', '48000',
        '-b:a', '128k', '-movflags', '+faststart', '-t', str(total / FPS), str(output),
    ], timeout)
    if not 0 < output.stat().st_size <= 18_000_000:
        raise ValueError('Output size limit')
    return base64.b64encode(output.read_bytes()).decode('ascii')
