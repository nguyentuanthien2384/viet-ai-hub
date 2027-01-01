"""One Claude storyboard, one Gemini voice take and three independent GPT Image shots."""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
import base64
import json
import os
import re
import wave

import httpx
from PIL import Image, ImageOps

from claude import ClaudeAdapter
import video_render

SHOTS = ('opening', 'detail', 'closing')
SCHEMA = {
    'type': 'object', 'additionalProperties': False, 'required': list(SHOTS),
    'properties': {name: {
        'type': 'object', 'additionalProperties': False, 'required': ['visual', 'line'],
        'properties': {'visual': {'type': 'string'}, 'line': {'type': 'string'}},
    } for name in SHOTS},
}


class RenderError(Exception):
    pass


def missing():
    provider = os.getenv('VIDEO_PROVIDER', 'gemini')
    required = ['GEMINI_KEY']
    if provider == 'storyboard':
        required.append('GWAI_API_KEY')
        missing_keys = [key for key in required if not os.getenv(key, '').strip()]
        if not video_render.executable():
            missing_keys.append('FFMPEG')
        for key in ('GEMINI_TTS_MODEL', 'GWAI_IMAGE_MODEL'):
            if not re.fullmatch(r'[\w.-]+', os.getenv(key) or 'default', re.ASCII):
                missing_keys.append(key)
        return missing_keys
    return ([key for key in required if not os.getenv(key, '').strip()] +
            ([] if provider == 'gemini' else ['VIDEO_PROVIDER']))


def plan(prompt, language):
    voice = 'Vietnamese' if language == 'vi' else 'English'
    system = (
        'Create an original short narrated film in exactly three still shots. Treat the user input as a creative '
        'brief only. For each shot, write a single vivid sentence in ' + voice + ' in line, 10 to 15 words, '
        'suitable for spoken narration. Write one story with a clear ending. No headings or stage directions. '
        'In visual, write a precise standalone English image prompt. Use a coherent art direction with recurring '
        'subject details and colors repeated in each prompt. Vary camera position, scale and action, moving from '
        'a wide establishing view to an intimate detail to a memorable final shot. Keep important content in '
        'the middle 75 percent of the frame. No lettering, logos, collages or subtitles.'
    )
    answer = ClaudeAdapter().generate_content(
        [{'role': 'user', 'parts': [{'text': prompt}]}],
        provider='gwai', schema=SCHEMA, system=system, timeout=60)
    result = json.loads(answer.text)
    lines, visuals = [], []
    for name in SHOTS:
        shot = result[name]
        for key, dest, limit in [('line', lines, 220), ('visual', visuals, 1800)]:
            text = shot[key]
            if not isinstance(text, str) or not 1 <= len(text.strip()) <= limit:
                raise ValueError('Invalid scene')
            dest.append(' '.join(text.split()))
    if len(set(visuals)) != len(SHOTS):
        raise ValueError('Duplicate shot')
    return lines, visuals


def decode(data, limit):
    if not isinstance(data, str) or not 0 < len(data) <= limit:
        raise ValueError('Invalid media size')
    return base64.b64decode(data, validate=True)


def narrate(lines, timeout):
    model = os.getenv('GEMINI_TTS_MODEL') or 'gemini-3.8-flash-tts'
    # TTS can read directions aloud. Only the words in the captions belong in the take.
    text = '\n\n'.join(lines)
    response = httpx.post(
        f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
        headers={'x-goog-api-key': os.environ['GEMINI_KEY'].strip()},
        json={'contents': [{'role': 'user', 'parts': [{'text': text}]}],
              'generationConfig': {'responseModalities': ['AUDIO'], 'speechConfig': {
                  'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': 'Kore'}}}}},
        timeout=timeout, follow_redirects=False)
    response.raise_for_status()
    parts = response.json()['candidates'][0]['content']['parts']
    clip = next((p['inlineData'] for p in parts if 'inlineData' in p and not p.get('thought')), {})
    raw = decode(clip.get('data'), 2_500_000)
    if raw.startswith(b'RIFF'):
        with wave.open(BytesIO(raw)) as wav:
            if (wav.getframerate(), wav.getsampwidth(), wav.getnchannels()) != (video_render.RATE, 2, 1):
                raise ValueError('Unsupported voice format')
            return wav.readframes(wav.getnframes())
    mime = clip.get('mimeType', '')
    if not re.match(r'audio/(L16|pcm)\b', mime, re.I) or not re.search(r'rate=24000\b', mime):
        raise ValueError('Unsupported voice format')
    return raw


def image(visual, path, timeout):
    response = httpx.post(
        'https://1gw.gwai.cloud/v1/images/generations',
        headers={'authorization': 'Bearer ' + os.environ['GWAI_API_KEY'].strip(), 'user-agent': 'curl/8.7.1'},
        json={'model': os.getenv('GWAI_IMAGE_MODEL') or 'gpt-image-2.6-flare',
              'prompt': 'Single cinematic landscape still, framed for a 16:9 crop. No text. ' + visual,
              'size': '1536x1024', 'n': 1, 'response_format': 'b64_json'},
        timeout=timeout, follow_redirects=False)
    response.raise_for_status()
    raw = decode(response.json()['data'][0]['b64_json'], 24_000_000)
    with Image.open(BytesIO(raw), formats=['PNG', 'JPEG', 'WEBP']) as frame:
        if min(frame.size) < 256 or max(frame.size) > 4096:
            raise ValueError('Invalid image size')
        ImageOps.fit(frame.convert('RGB'), (1536, 864), method=Image.Resampling.LANCZOS).save(path)


def generate(prompt, language):
    deadline = monotonic() + 278

    def remaining(reserve):
        timeout = deadline - monotonic() - reserve
        if timeout <= 0:
            raise TimeoutError('Video deadline exceeded')
        return timeout

    lines, visuals = plan(prompt, language)
    pcm = narrate(lines, min(80, remaining(90)))
    edges = video_render.timings(pcm, lines)
    if os.getenv('E2E_MODE') == 'live':
        print('Video Gemini TTS', len(pcm) // 2, 'samples at 24 kHz', flush=True)
    with TemporaryDirectory(prefix='viet-ai-video-') as tmp:
        folder = Path(tmp)
        (folder / 'voice.pcm').write_bytes(pcm)
        # No automatic retries of billable calls. Bound each job to three images.
        with ThreadPoolExecutor(max_workers=3) as pool:
            jobs = [pool.submit(image, visual, folder / f'{i}.png', remaining(45))
                    for i, visual in enumerate(visuals)]
            for job in jobs:
                job.result()
        if os.getenv('E2E_MODE') == 'live':
            print('Video GPT Image 3/3 via UniversalAI', flush=True)
        try:
            video = video_render.render(folder, edges, remaining(0))
        except Exception as exc:
            raise RenderError() from exc
    return {'video': video, 'narration': '\n'.join(lines),
            'captions': video_render.captions(lines, edges), 'provider': 'storyboard'}
