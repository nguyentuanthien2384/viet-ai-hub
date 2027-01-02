import { readStream } from './stream.js';
import { runText } from './resilience.js';
import { claudeText } from './anthropic.js';
import { ApiError, openaiRequest, providerError } from './openai-client.js';

export function provider(kind) {
    const value = process.env[`${kind}_PROVIDER`] || 'openai';
    const choices = { CHAT: ['openai', 'gemini', 'anthropic', 'gwai'], TTS: ['openai', 'gemini'],
        STT: ['openai', 'gemini'], IMAGE: ['openai', 'gwai'] };
    if (!choices[kind]?.includes(value)) throw new ApiError(503, 'Invalid provider configuration');
    return value;
}

export const textModel = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

export async function geminiContent(model, payload, fetcher = fetch, stream) {
    const key = process.env.GEMINI_KEY;
    if (!key) throw new ApiError(503, 'GEMINI_KEY is not configured');
    if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new ApiError(503, 'Invalid Gemini model');
    let response;
    try {
        response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${stream ? "streamGenerateContent?alt=sse" : "generateContent"}`, {
            method: 'POST',
            headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload), signal: stream ? AbortSignal.any([stream.signal, AbortSignal.timeout(110000)]) : AbortSignal.timeout(110000), redirect: 'error',
        });
    } catch { throw new ApiError(502, 'Gemini connection failed', 'PROVIDER_CONNECTION'); }
    if (stream && response.ok && response.headers.get('content-type')?.includes('text/event-stream')) {
        return [{ text: await readStream(response, stream, 'gemini') }];
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw providerError('gemini', response.status, data?.error);
    const parts = data?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) throw new ApiError(502, 'No content returned by Gemini');
    return parts.filter(part => !part.thought);
}

export function readText(parts) {
    const text = parts.map(part => part.text || '').join('').trim();
    if (!text) throw new ApiError(502, 'Empty AI response');
    return text;
}

export function chatCompletion(messages, fetcher = fetch, stream, context) {
    return runText(provider('CHAT'), messages, fetcher, stream, context,
        (engine, request) => generateText(engine, messages, request, stream));
}

export async function generateText(engine, messages, fetcher, stream) {
    if (engine === 'anthropic' || engine === 'gwai') {
        return { role: 'assistant', content: await claudeText(messages, { fetcher, provider: engine, stream }) };
    }
    if (engine === 'gemini') {
        const system = messages.filter(m => m.role === 'system').map(m => ({ text: m.content }));
        const contents = messages.filter(m => m.role !== 'system').map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }],
        }));
        while (contents[0]?.role === 'model') contents.shift();
        if (contents.at(-1)?.role !== 'user') throw new ApiError(400, 'A user question is required');
        const parts = await geminiContent(textModel(), {
            contents,
            ...(system.length && { systemInstruction: { parts: system } }),
        }, fetcher, stream);
        return { role: 'assistant', content: readText(parts) };
    }
    const data = await openaiRequest('chat/completions', {
        model: process.env.OPENAI_CHAT_MODEL || 'gpt-6-luna', messages,
        ...(stream && { stream: true, stream_options: { include_usage: true } }),
    }, { fetcher, stream });
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new ApiError(502, 'Empty AI response');
    return { role: 'assistant', content };
}
