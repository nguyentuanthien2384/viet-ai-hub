import { ApiError, providerError } from './openai-client.js';

export function channel(req, res) {
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const emit = (data) => {
        if (controller.signal.aborted) return;
        if (!res.headersSent) {
            res.set({ 'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
        }
        res.write('data: ' + JSON.stringify(data) + '\n\n');
    };
    return { signal: controller.signal, emit, usage: {}, chars: 0 };
}

function count(stream, input, output) {
    if (Number.isSafeInteger(input) && input >= 0) stream.usage.input = input;
    if (Number.isSafeInteger(output) && output >= 0) stream.usage.output = output;
}

// Complete UTF-8 lines and SSE events independently of HTTP chunk boundaries.
export async function readStream(response, stream, engine) {
    let pending = '', text = '', complete = false, finish;
    const incomplete = () => new ApiError(502, 'Incomplete AI response', 'PROVIDER_INCOMPLETE');
    try {
        for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
            pending += chunk;
            if (pending.length > 2_000_000) throw incomplete();
            const frames = pending.split(/\r?\n\r?\n/);
            pending = frames.pop();
            for (const frame of frames) {
                const raw = frame.split(/\r?\n/).filter(s => s.startsWith('data:'))
                    .map(s => s.slice(5).trimStart()).join('\n');
                if (!raw) continue;
                if (raw.trim() === '[DONE]') { complete = true; continue; }
                const data = JSON.parse(raw);
                if (data.error) throw providerError(engine, data.error.code || 502, data.error);
                let delta;
                if (engine === 'openai') {
                    const choice = data.choices?.[0];
                    delta = choice?.delta?.content;
                    finish = choice?.finish_reason || finish;
                    count(stream, data.usage?.prompt_tokens, data.usage?.completion_tokens);
                } else if (engine === 'gemini') {
                    const choice = data.candidates?.[0];
                    delta = choice?.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('');
                    complete ||= choice?.finishReason === 'STOP';
                    count(stream, data.usageMetadata?.promptTokenCount, data.usageMetadata?.candidatesTokenCount);
                } else {
                    if (data.type === 'content_block_delta') delta = data.delta?.text;
                    if (data.type === 'message_delta') finish = data.delta?.stop_reason;
                    if (data.type === 'message_stop') complete = true;
                    count(stream, data.message?.usage?.input_tokens, data.usage?.output_tokens);
                }
                if (typeof delta === 'string' && delta.length) {
                    text += delta;
                    if (text.length > 500000) throw incomplete();
                    stream.chars = text.length;
                    stream.emit({ delta });
                }
            }
        }
    } catch (err) { throw err instanceof ApiError ? err : incomplete(); }
    if (finish === 'refusal') throw new ApiError(422, 'Provider refusal', 'PROVIDER_REFUSAL');
    if (!complete || !text.trim() || (engine === 'openai' && finish !== 'stop') ||
        (['anthropic', 'gwai'].includes(engine) && finish !== 'end_turn')) throw incomplete();
    return text;
}
