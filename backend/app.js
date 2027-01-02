import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import cors from 'cors';
import { provider } from './providers.js';
import { requireAccess, validServiceToken } from './access.js';
import { closeState, stateReady } from './shared-state.js';
import { observe, metrics } from './observability.js';
import aiDemoController from './controllers/aiDemo.controller.js';

const app = express();
app.disable('x-powered-by');
app.use(observe);
app.get('/metrics', metrics);
app.use(compression({ level: 1 }));
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:3000' }));
app.get('/', (_req, res) => res.send('Viet AI Hub AI API is online!'));
function configuration() {
    const missing = [];
    if ((process.env.HUB_SERVICE_TOKEN || '').length < 32) missing.push('HUB_SERVICE_TOKEN');
    const providers = { chat: provider('CHAT'), tts: provider('TTS'), stt: provider('STT'), image: provider('IMAGE') };
    const keys = { openai: 'OPENAI_TOKEN', gemini: 'GEMINI_KEY', anthropic: 'ANTHROPIC_API_KEY', gwai: 'GWAI_API_KEY' };
    const fallback = process.env.CHAT_FALLBACK_PROVIDER;
    if (fallback && !Object.hasOwn(keys, fallback)) missing.push('CHAT_FALLBACK_PROVIDER');
    else if (fallback) providers.fallback = fallback;
    for (const name of new Set(Object.values(providers))) {
        if (!process.env[keys[name]]?.trim()) missing.push(keys[name]);
    }
    return { providers, missing };
}
let draining = false;
app.get('/ready', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!validServiceToken(req)) return res.status(401).json({ ready: false });
    try {
        if (!draining && !configuration().missing.length && await stateReady()) return res.json({ ready: true });
    } catch { /* Readiness never includes provider or database details. */ }
    return res.status(503).json({ ready: false });
});
app.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!validServiceToken(req)) return res.json({ status: 'ok', service: 'backend' });
    const { providers, missing } = configuration();
    res.json({
        providers,
        image_seed: process.env.IMAGE_SUPPORTS_SEED === '1',
        status: 'ok',
        service: 'backend',
        configured: missing.length === 0,
        missing,
        capabilities: [
            'chat',
            'generate-image',
            'generate-image-variation',
            'audio',
            'speech-to-text',
            'lang-chain-chat',
            'generate-jd',
            'sketch-to-image',
            'replace-object',
        ],
    });
});
// Bound the number and combined advertised size of JSON bodies being processed.
const maxInflight = Number(process.env.AI_MAX_INFLIGHT || 128);
if (!Number.isSafeInteger(maxInflight) || maxInflight < 1) throw Error('Invalid AI_MAX_INFLIGHT');
let active = 0;
let reserved = 0;
app.use('/ai-demos', requireAccess, (req, res, next) => {
    const size = Number(req.get('Content-Length') || 0);
    if (req.get('Transfer-Encoding') || !Number.isSafeInteger(size) || size < 0) {
        return res.status(411).json({ error: 'Content length required' });
    }
    if (size > 20 * 1024 * 1024) return res.status(413).json({ error: 'Payload too large' });
    if (draining || active >= maxInflight || reserved + size > 64 * 1024 * 1024) {
        return res.set('Retry-After', '2').status(503).json({ error: 'At capacity', code: 'SERVICE_BUSY' });
    }
    active++;
    reserved += size;
    res.once('close', () => { active--; reserved -= size; });
    if (['/generate-image', '/generate-image-variation', '/sketch-to-image', '/replace-object'].includes(req.path)) {
        res.set('X-AI-Provider',provider('IMAGE'));
    } else {
        const feature = { '/audio': 'TTS', '/speech-to-text': 'STT' }[req.path] || 'CHAT';
        res.set('X-AI-Provider', provider(feature));
    }
    next();
}, express.json({ limit: '20mb', inflate: false }), aiDemoController);
app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: 'Request failed' }));

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
    const port = Number(process.env.PORT || 5001);
    const server = app.listen(port, process.env.HOST || '127.0.0.1', () =>
        console.log(JSON.stringify({ event: 'listening', service: 'backend', port })));
    const shutdown = () => {
        if (draining) return;
        draining = true;
        server.close(() => closeState().catch(() => { process.exitCode = 1; }));
        setTimeout(() => server.closeAllConnections(), 225000).unref();
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
}

export default app;
