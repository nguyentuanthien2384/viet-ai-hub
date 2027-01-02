import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { ApiError } from './openai-client.js';

const circuits = new Map();
const replies = new Map();
const transient = new Set(['PROVIDER_CONNECTION', 'PROVIDER_BUSY', 'PROVIDER_TIMEOUT', 'CIRCUIT_OPEN']);

function discard(key) {
    clearTimeout(replies.get(key)?.timer);
    replies.delete(key);
}

function setting(key, defaultValue, min, max) {
    const value = Number(process.env[key] || defaultValue);
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new ApiError(503, 'Invalid ' + key);
    return value;
}

async function attempt(engine, policy, run) {
    const state = circuits.get(engine) || { failures: 0, until: 0, probing: false };
    if (state.until > Date.now() || state.probing) {
        throw new ApiError(503, 'Provider cooling down', 'CIRCUIT_OPEN');
    }
    const probe = Boolean(state.until);
    if (probe) state.probing = true;
    circuits.set(engine, state);
    try {
        const result = await run();
        if (probe || !state.until) {
            state.until = 0;
            state.failures = 0;
        }
        return result;
    } catch (error) {
        if ((probe || !state.until) && transient.has(error.code) && ++state.failures >= policy.threshold) {
            state.until = Date.now() + policy.cooldown;
        }
        throw error;
    } finally {
        if (probe) state.probing = false;
    }
}

// Only replay text generation before the first SSE delta. Never retry billing,
// authentication, invalid requests, refusals or an incomplete streamed answer.
export async function runText(primary, input, fetcher, stream, context, generate) {
    const fallback = process.env.CHAT_FALLBACK_PROVIDER;
    if (fallback && !['anthropic', 'gwai', 'gemini', 'openai'].includes(fallback)) {
        throw new ApiError(503, 'Invalid CHAT_FALLBACK_PROVIDER');
    }
    const engines = [...new Set([primary, fallback].filter(Boolean))];
    const policy = {
        threshold: setting('CHAT_BREAKER_FAILURES', 5, 1, 1000),
        cooldown: setting('CHAT_BREAKER_MS', 30000, 100, 600000),
        timeout: setting('CHAT_TIMEOUT_MS', 105000, 100, 110000),
        retries: setting('CHAT_RETRIES', 1, 0, 3),
        ttl: setting('CHAT_CACHE_SECONDS', 0, 0, 3600) * 1000,
    };
    const key = policy.ttl && context?.owner && createHash('sha256')
        .update(JSON.stringify([context.owner, context.route, engines, input])).digest('hex');
    const cached = key && replies.get(key);
    if (cached && cached.until > Date.now()) {
        context.select(cached.engine, true);
        return structuredClone(cached.result);
    }
    if (cached) discard(key);
    const deadline = AbortSignal.timeout(112000);
    const signal = AbortSignal.any([deadline, stream?.signal, context?.signal].filter(Boolean));
    const timeout = () => new ApiError(504, 'Provider timed out', 'PROVIDER_TIMEOUT');
    let failure;
    for (const engine of engines) {
        context?.select(engine, false);
        for (let i = 0; i <= policy.retries; i++) {
            if (signal.aborted) throw timeout();
            try {
                const result = await attempt(engine, policy, async () => {
                    const timer = AbortSignal.timeout(policy.timeout);
                    const request = (url, options) => fetcher(url, {
                        ...options, signal: AbortSignal.any([signal, timer, options.signal]),
                    });
                    if (stream) stream.usage = {};
                    try {
                        return await generate(engine, request);
                    } catch (err) {
                        if (deadline.aborted) throw timeout();
                        if (signal.aborted) throw new ApiError(504, 'Request cancelled');
                        if (timer.aborted) throw timeout();
                        throw err;
                    }
                });
                if (key && JSON.stringify(result).length <= 64000) {
                    if (replies.has(key)) discard(key);
                    if (replies.size >= 128) discard(replies.keys().next().value);
                    const timer = setTimeout(() => discard(key), policy.ttl).unref();
                    replies.set(key, { result: structuredClone(result), engine, timer, until: Date.now() + policy.ttl });
                }
                return result;
            } catch (err) {
                if (signal.aborted || stream?.chars || !transient.has(err.code)) throw err;
                if (err.code !== 'CIRCUIT_OPEN' || !failure) failure = err;
                if (i === policy.retries || err.code === 'CIRCUIT_OPEN' || circuits.get(engine)?.until) break;
                await sleep(200 * 2 ** i + Math.random() * 100, undefined, { signal }).catch(() => {});
            }
        }
    }
    throw failure;
}
