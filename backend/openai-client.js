export class ApiError extends Error {
    constructor(status, message) { super(message); this.status = status; }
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
export async function openaiRequest(path, payload, { binary = false, fetcher = fetch } = {}) {
    const token = process.env.OPENAI_TOKEN;
    if (!token) throw new ApiError(503, 'OPENAI_TOKEN is not configured');
    const multipart = payload instanceof FormData;
    let response;
    try {
        response = await fetcher(`https://api.openai.com/v1/${path}`, {
            method: 'POST', headers: { Authorization: `Bearer ${token}`, ...(!multipart && { 'Content-Type': 'application/json' }) },
            body: multipart ? payload : JSON.stringify(payload), signal: AbortSignal.timeout(110000)
        });
    } catch { throw new ApiError(502, 'AI provider connection failed'); }
    if (!response.ok) throw new ApiError(response.status === 429 ? 429 : 502, `AI provider rejected request (${response.status})`);
    return binary ? Buffer.from(await response.arrayBuffer()) : response.json();
}
export const handler = (fn) => async (req, res) => {
    try { res.json(await fn(req.body || {})); }
    catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Unexpected server error' }); }
};
