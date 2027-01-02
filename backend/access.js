import { timingSafeEqual } from 'node:crypto';

import { consumeQuota, sharedStateEnabled } from './shared-state.js';

const windows = new Map();
const minute = 60_000;

export function validServiceToken(req) {
    const token = process.env.HUB_SERVICE_TOKEN;
    if (!token || token.length < 32) return false;
    const key = Buffer.from(req.get('X-Hub-Service') || '');
    const secret = Buffer.from(token);
    return key.length === secret.length && timingSafeEqual(key, secret);
}

export async function requireAccess(req, res, next) {
    const token = process.env.HUB_SERVICE_TOKEN;
    if (!token || token.length < 32) return res.status(503).json({ error: 'Service authentication is not configured' });
    const user = req.get('X-Hub-User') || '';
    if (!validServiceToken(req) || !/^[a-f0-9]{64}$/.test(user)) {
        return res.status(401).json({ error: 'Authentication required' });
    }

    const now = Date.now();
    const limit = Number(process.env.AI_REQUESTS_PER_MINUTE || 30);
    if (!Number.isSafeInteger(limit) || limit < 1) return res.status(503).json({ error: 'Invalid rate limit' });
    if (sharedStateEnabled()) {
        try {
            const retry = await consumeQuota(user, now, limit);
            if (retry) {
                res.locals.outcome = 'quota';
                return res.set('Retry-After', String(retry)).status(429).json({ error: 'Request limit reached' });
            }
            req.hubUser = user;
            return next();
        } catch {
            return res.status(503).json({ error: 'State database unavailable' });
        }
    }
    for (const [id, bucket] of windows) if (bucket.until <= now) windows.delete(id);
    const bucket = windows.get(user) || { count: 0, until: now + minute };
    if (bucket.count >= limit) {
        res.locals.outcome = 'quota';
        res.set('Retry-After', String(Math.ceil((bucket.until - now) / 1000)));
        return res.status(429).json({ error: 'Request limit reached' });
    }
    bucket.count += 1;
    windows.set(user, bucket);
    req.hubUser = user;
    return next();
}
