import { randomUUID } from 'node:crypto';
import { validServiceToken } from './access.js';

const totals = new Map();
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function observe(req, res, next) {
    const start = performance.now();
    const supplied = req.get('X-Request-ID');
    const requestId = uuid.test(supplied) && validServiceToken(req) ? supplied : randomUUID();
    res.set('X-Request-ID', requestId);
    res.once('close', () => {
        // Only framework route templates, never raw URLs, headers, bodies or error objects.
        const route = req.route?.path || 'unmatched';
        const status = res.writableFinished ? res.statusCode : 499;
        const durationMs = Math.round(performance.now() - start);
        const outcome = res.locals.outcome || (status >= 500 ? 'error' : 'http');
        const row = totals.get(route) || { requests: 0, durationMs: 0, errors: 0, providerErrors: 0, quota: 0 };
        row.requests++;
        row.durationMs += durationMs;
        if (status >= 500) row.errors++;
        if (outcome === 'provider_error') row.providerErrors++;
        if (outcome === 'quota') row.quota++;
        totals.set(route, row);
        console.log(JSON.stringify({ timestamp: new Date().toISOString(), service: 'backend',
            event: 'request', requestId, route, status, durationMs, outcome }));
    });
    next();
}

export function metrics(req, res) {
    res.set('Cache-Control', 'no-store');
    if (!validServiceToken(req)) return res.status(401).json({ error: 'Unauthorized' });
    return res.json(Object.fromEntries(totals));
}
