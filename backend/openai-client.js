export class ApiError extends Error {
    constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
export function providerError(provider, status, details = {}) {
    const reason = details?.code;
    if (provider === 'gwai') {
        if (reason === 'cost_limit_exceeded') {
            return new ApiError(429, 'UniversalAI spending limit reached', 'GWAI_COST_LIMIT');
        }
        if (status === 402 || ['insufficient_quota', 'credit_balance_exhausted'].includes(reason)) {
            return new ApiError(402, 'UniversalAI credit unavailable', 'GWAI_BILLING');
        }
        if (status === 404) return new ApiError(502, 'UniversalAI model unavailable', 'PROVIDER_MODEL');
        if (status === 503 || status === 529) return new ApiError(502, 'UniversalAI unavailable', 'PROVIDER_BUSY');
    }
    if (provider === 'anthropic') {
        if (status === 402 || details?.type === 'billing_error' ||
            (status === 400 && /credit balance|insufficient credits/i.test(details?.message || ''))) {
            return new ApiError(402, 'Claude API billing unavailable', 'ANTHROPIC_BILLING');
        }
        if (status === 404) return new ApiError(502, 'Claude model unavailable', 'PROVIDER_MODEL');
        if (status === 529) return new ApiError(502, 'Claude overloaded', 'PROVIDER_BUSY');
    }
    if (provider === 'openai' && (['credit_balance_exhausted', 'insufficient_quota', 'billing_hard_limit_reached'].includes(reason)
        || details?.type === 'insufficient_quota')) {
        return new ApiError(429, 'OpenAI API credit unavailable', 'OPENAI_CREDIT_EXHAUSTED');
    }
    if (provider === 'gemini' && status === 429 && /limit:?\s*0\b/i.test(details?.message || '')) {
        return new ApiError(429, 'Gemini model quota unavailable', 'GEMINI_QUOTA_UNAVAILABLE');
    }
    if (status === 429 || reason === 'rate_limit_exceeded') return new ApiError(429, 'Provider rate limit reached', 'PROVIDER_RATE_LIMIT');
    if ([401, 403].includes(status)) return new ApiError(502, 'Provider authorization failed', 'PROVIDER_ACCESS');
    return new ApiError(502, `AI provider rejected request (${status})`);
}

export function validateMessages(messages) {
    return Array.isArray(messages) && messages.length > 0 && messages.length <= 100 &&
        messages.every(m => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string' && m.content.trim() && m.content.length <= 20000);
}
export function requireText(value, max = 20000) {
    if (typeof value !== 'string' || !value.trim() || value.length > max) throw new ApiError(400, 'Invalid or missing text');
    return value.trim();
}
export function decodeBase64(value) {
    if (typeof value !== 'string' || !value || value.length > 18000000) throw new ApiError(400, 'Invalid image');
    const encoded = value.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 === 1) throw new ApiError(400, 'Invalid base64');
    return Buffer.from(encoded, 'base64');
}
export async function openaiRequest(path, payload, { binary = false, fetcher = fetch, gateway = false } = {}) {
    if (gateway && !['images/generations', 'images/edits'].includes(path)) {
        throw new ApiError(503, 'Unsupported UniversalAI route');
    }
    const base = gateway ? 'https://1gw.gwai.cloud/v1/' : 'https://api.openai.com/v1/';
    const key = gateway ? 'GWAI_API_KEY' : 'OPENAI_TOKEN';
    const token = process.env[key]?.trim();
    if (!token) throw new ApiError(503, key + ' is not configured');
    const multipart = payload instanceof FormData;
    let response;
    try {
        response = await fetcher(base + path, {
            method: 'POST', redirect: 'error',
            headers: { Authorization: 'Bearer ' + token, ...(gateway && { 'User-Agent': 'curl/8.7.1' }),
                ...(!multipart && { 'Content-Type': 'application/json' }) },
            body: multipart ? payload : JSON.stringify(payload), signal: AbortSignal.timeout(gateway ? 210000 : 110000)
        });
    } catch { throw new ApiError(502, 'AI provider connection failed', 'PROVIDER_CONNECTION'); }
    if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw providerError(gateway ? 'gwai' : 'openai', response.status, body?.error);
    }
    if (binary) return Buffer.from(await response.arrayBuffer());
    return response.json().catch(() => { throw new ApiError(502, 'Invalid AI response', 'PROVIDER_INCOMPLETE'); });
}
export const handler = (fn) => async (req, res) => {
    try { res.json(await fn(req.body || {}, req.hubUser)); }
    catch (err) {
        if (!(err instanceof ApiError)) return res.status(500).json({ error: 'Unexpected server error' });
        res.status(err.status).json({ error: err.message, ...(err.code && { code: err.code }) });
    }
};
