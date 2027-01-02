import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { chatCompletion } from '../providers.js';
import { recordingType } from '../controllers/aiDemo/postSpeechToTextForAiDemo.js';
import { requestImage } from '../images.js';

const ask = [{ role: 'user', content: 'private' }];
const ok = () => Response.json({ choices: [{ message: { content: 'ok' } }] });
const fail = (status) => Response.json({ error: {} }, { status });
test.beforeEach(() => Object.assign(process.env, {
    CHAT_PROVIDER: 'openai', OPENAI_TOKEN: 'fixture', GEMINI_KEY: 'alternative',
    CHAT_RETRIES: '1', CHAT_CACHE_SECONDS: '0', CHAT_FALLBACK_PROVIDER: '',
    CHAT_TIMEOUT_MS: '10000', CHAT_BREAKER_FAILURES: '5', CHAT_BREAKER_MS: '100',
}));

test('retries a temporary error, never repeats a rejected request', async () => {
    let calls = 0;
    const generate = async () => ++calls === 1 ? fail(503) : ok();
    assert.equal((await chatCompletion(ask, generate)).content, 'ok');
    assert.equal(calls, 2);
    process.env.CHAT_FALLBACK_PROVIDER = 'gemini';
    for (const status of [400, 401, 402, 403, 429]) {
        calls = 0;
        await assert.rejects(chatCompletion(ask, async () => { calls++; return fail(status); }));
        assert.equal(calls, 1);
    }
});

test('breaker cools down, lets one probe through and uses only the configured fallback key', async () => {
    Object.assign(process.env, { CHAT_BREAKER_FAILURES: '1', CHAT_FALLBACK_PROVIDER: 'gemini' });
    let calls = 0;
    const selected = [];
    const send = async (url, { headers }) => {
        if (url.includes('openai.com')) { calls++; return fail(503); }
        assert.equal(headers['x-goog-api-key'], 'alternative');
        assert.equal(headers.Authorization, undefined);
        return Response.json({ candidates: [{ content: { parts: [{ text: 'fallback' }] } }] });
    };
    for (let i = 0; i < 2; i++) {
        assert.equal((await chatCompletion(ask, send, undefined, { select: p => selected.push(p) })).content, 'fallback');
        assert.equal(selected.at(-1), 'gemini');
    }
    assert.equal(calls, 1);
    process.env.CHAT_FALLBACK_PROVIDER = '';
    await delay(125);
    const gate = Promise.withResolvers();
    const running = chatCompletion(ask, () => gate.promise);
    await assert.rejects(chatCompletion(ask, send), { code: 'CIRCUIT_OPEN' });
    gate.resolve(ok());
    await running;
    assert.equal((await chatCompletion(ask, ok)).content, 'ok');
});

test('cache isolates owners, full prompt and route', async () => {
    process.env.CHAT_CACHE_SECONDS = '10';
    let calls = 0;
    const hits = [];
    const run = (owner, route, msg = ask) => chatCompletion(msg, async () => { calls++; return ok(); },
        undefined, { owner, route, select: (_, cached) => hits.push(cached) });
    await run('a', '/chat');
    await run('a', '/chat');
    await run('b', '/chat');
    await run('a', '/lang-chain-chat');
    await run('a', '/chat', [...ask, ...ask]);
    assert.equal(calls, 4);
    assert.deepEqual(hits, [false, true, false, false, false]);
});

test('deadline aborts the transport and partial streams never restart', async () => {
    Object.assign(process.env, { CHAT_TIMEOUT_MS: '100', CHAT_RETRIES: '0' });
    await assert.rejects(chatCompletion(ask, async (_, { signal }) => {
        await delay(1000, undefined, { signal });
        return ok();
    }), { code: 'PROVIDER_TIMEOUT' });
    Object.assign(process.env, { CHAT_RETRIES: '2', CHAT_FALLBACK_PROVIDER: 'gemini' });
    let calls = 0;
    await assert.rejects(chatCompletion(ask, async () => { calls++; return fail(503); },
        { signal: new AbortController().signal, chars: 4 }), { code: 'PROVIDER_BUSY' });
    assert.equal(calls, 1);
});

test('rejects disguised and malformed uploads before any provider call', async () => {
    for (const raw of ['<script>', 'OggS', 'RIFFxxxxWEBP', 'anything']) {
        assert.throws(() => recordingType(Buffer.from(raw.padEnd(60))), { status: 400 });
    }
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    for (const source of ['data:image/jpeg;base64,' + png, png.slice(0, -4), png + '!'])
        await assert.rejects(requestImage({ source, prompt: 'test' }, assert.fail), { status: 400 });
});
