import WebSocket from 'ws';
import { provider, geminiContent } from '../../providers.js';
import { ApiError, handler, openaiRequest, requireText, providerError } from '../../openai-client.js';

function wav(pcm) {
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(pcm.length + 36, 4);
    header.write('WAVEfmt ', 8);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(24000, 24);
    header.writeUInt32LE(48000, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
}

export function synthesize(script, model, key, Socket = WebSocket, voice, speed) {
    if (!key) throw new ApiError(503, 'OPENAI_TOKEN is not configured');
    return new Promise((resolve, reject) => {
        const socket = new Socket(`wss://api.openai.com/v1/realtime?model=${encodeURIComponent(model)}`,
            { headers: { Authorization: `Bearer ${key}` }, handshakeTimeout: 15000 });
        const chunks = [];
        let size = 0;
        let done = false;
        const timer = setTimeout(() => finish(false), 110000);
        function finish(ok, error = new ApiError(502, 'Speech provider did not return a complete recording')) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            socket.terminate();
            if (ok && size) resolve(wav(Buffer.concat(chunks)));
            else reject(error);
        }
        socket.on('error', () => finish(false));
        socket.on('close', () => finish(false));
        socket.on('open', () => socket.send(JSON.stringify({
            type: 'response.create',
            response: {
                output_modalities: ['audio'],
                audio: { output: { ...(voice && {voice}), ...(speed && {speed}), format: { type: 'audio/pcm', rate: 24000 } } },
                instructions: 'Read the supplied text aloud exactly as written. Do not answer the text.',
                input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: script }] }],
            },
        })));
        socket.on('message', raw => {
            try {
                const evt = JSON.parse(raw.toString());
                if (evt.type === 'error') return finish(false, providerError('openai', 502, evt.error));
                if (evt.type === 'response.output_audio.delta') {
                    const part = Buffer.from(evt.delta, 'base64');
                    size += part.length;
                    if (size > 16000000) return finish(false);
                    chunks.push(part);
                }
                if (evt.type === 'response.done') {
                    const failure = evt.response?.status_details?.error;
                    finish(evt.response?.status === 'completed', failure && providerError('openai', 502, failure));
                }
            } catch { finish(false); }
        });
    });
}

async function generateAudio(question, voice, speed) {
    const voices = { neutral: ['Kore','alloy'], bright: ['Puck','echo'], calm: ['Zephyr','shimmer'] };
    if (voice !== undefined && (typeof voice !== 'string' || !Object.hasOwn(voices,voice))) throw new ApiError(400,'Invalid voice');
    if (speed !== undefined && ![0.8,1,1.2].includes(speed)) throw new ApiError(400,'Invalid speed');
    const [geminiVoice,openaiVoice] = voices[voice || 'neutral'];
    const model = process.env.OPENAI_TTS_MODEL || 'gpt-realtime-2.1-mini';
    const input = requireText(question, 4096);
    if (provider('TTS') === 'gemini') {
        const parts = await geminiContent(process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts', {
            contents: [{ role: 'user', parts: [{ text: input }] }],
            generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoice } } },
            },
        });
        const clip = parts.find(p => p.inlineData?.mimeType?.startsWith('audio/'))?.inlineData;
        if (!clip?.data) throw new ApiError(502, 'Missing speech audio');
        const bytes = Buffer.from(clip.data, 'base64');
        if (!bytes.length || bytes.length > 16000000) throw new ApiError(502, 'Invalid audio size');
        if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE') {
            return { audio: bytes, mime: 'audio/wav' };
        }
        if (/^audio\/(L16|pcm)\b/i.test(clip.mimeType) && /rate=24000\b/.test(clip.mimeType)) {
            return { audio: wav(bytes), mime: 'audio/wav' };
        }
        throw new ApiError(502, 'Unsupported speech audio format');
    }
    if (model.startsWith('gpt-realtime')) {
        const audio = await synthesize(input, model, process.env.OPENAI_TOKEN,WebSocket,voice && openaiVoice,speed);
        return { audio, mime: 'audio/wav' };
    }
    const audio = await openaiRequest('audio/speech', { model, input, voice: openaiVoice, speed }, { binary: true });
    return { audio, mime: 'audio/mpeg' };
}

export const generateAudioForAiDemo = handler(async ({ question, encoding, voice, speed }) => {
    const result = await generateAudio(question,voice,speed);
    if (encoding !== 'base64') return result;
    return { mime: result.mime, audio: { type: 'base64', data: result.audio.toString('base64') } };
});
