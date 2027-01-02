import { readStream } from './stream.js';
import { ApiError, providerError } from './openai-client.js';

export const defaultClaudeModel = 'claude-haiku-5-5';
export const defaultGwaiModel = 'claude-opus-4-7';

export async function claudeText(messages, { fetcher = fetch, stream, schema, maxTokens = 4096, model,
    provider = 'anthropic', workspace = process.env.ANTHROPIC_WORKSPACE_ID } = {}) {
    if (!['anthropic', 'gwai'].includes(provider)) throw new ApiError(503, 'Unknown Claude provider');
    const gateway = provider === 'gwai';
    const keyName = gateway ? 'GWAI_API_KEY' : 'ANTHROPIC_API_KEY';
    const key = process.env[keyName]?.trim();
    if (!key) throw new ApiError(503, keyName + ' is not configured');
    if (/[^!-~]|["']|^(?:GWAI|ANTHROPIC)_API_KEY=/i.test(key)) {
        throw new ApiError(503, 'Paste only the API key value', 'INVALID_KEY_FORMAT');
    }
    // The destination and credential are always paired. Never fall back across accounts.
    const url = gateway ? 'https://1gw.gwai.cloud/v1/messages' : 'https://api.anthropic.com/v1/messages';
    const headers = gateway
        ? { authorization: 'Bearer ' + key, 'anthropic-version': '2023-06-01', 'user-agent': 'curl/8.7.1' }
        : { 'x-api-key': key, 'anthropic-version': '2026-10-21' };
    if (!gateway && workspace?.trim()) headers['anthropic-workspace-id'] = workspace.trim();
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
    const turns = messages.filter(m => m.role !== 'system').map(({ role, content }) => ({ role, content }));
    while (turns[0]?.role === 'assistant') turns.shift();
    if (turns.at(-1)?.role !== 'user') throw new ApiError(400, 'A user question is required');
    const payload = {
        model: model || (gateway ? process.env.GWAI_MODEL || defaultGwaiModel
            : process.env.ANTHROPIC_MODEL || defaultClaudeModel),
        max_tokens: maxTokens,
        ...(stream && { stream: true }),
        ...(system && { system }),
        messages: turns,
        ...(schema && { output_config: { format: { type: 'json_schema', schema } } }),
    };
    let response;
    try {
        response = await fetcher(url, {
            method: 'POST', redirect: 'error', signal: stream ? AbortSignal.any([stream.signal, AbortSignal.timeout(105000)]) : AbortSignal.timeout(105000),
            headers: { ...headers, 'content-type': 'application/json' },
            body: JSON.stringify(payload),
        });
    } catch { throw new ApiError(502, 'Claude connection failed', 'PROVIDER_CONNECTION'); }
    if (stream && response.ok && response.headers.get('content-type')?.includes('text/event-stream')) {
        return (await readStream(response, stream, provider)).trim();
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const error = providerError(provider, response.status, data?.error);
        error.upstreamStatus = response.status;
        throw error;
    }
    if (data?.stop_reason === 'refusal') throw new ApiError(422, 'Claude declined the request', 'PROVIDER_REFUSAL');
    if (data?.stop_reason !== 'end_turn' || !Array.isArray(data.content)) {
        throw new ApiError(502, 'Incomplete Claude response', 'PROVIDER_INCOMPLETE');
    }
    const text = data.content.filter(b => b?.type === 'text' && typeof b.text === 'string')
        .map(b => b.text).join('\n').trim();
    if (!text) throw new ApiError(502, 'Empty Claude response', 'PROVIDER_INCOMPLETE');
    return text;
}
