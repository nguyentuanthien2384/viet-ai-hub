import test from 'node:test';
import assert from 'node:assert/strict';
import { requestImage } from '../images.js';
import { openaiRequest } from '../openai-client.js';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const success = () => Response.json({ data: [{ b64_json: png }] });

test.beforeEach(() => {
    Object.assign(process.env, {
        IMAGE_PROVIDER: 'gwai', GWAI_API_KEY: 'gateway-only', GWAI_IMAGE_MODEL: 'gpt-image-2.6-flare',
        OPENAI_TOKEN: 'direct-only', OPENAI_IMAGE_MODEL: 'direct-image', ANTHROPIC_API_KEY: 'text-only',
    });
});

test('generation selects a single isolated provider and requests base64 on the gateway', async () => {
    for (const engine of ['gwai', 'openai']) {
        process.env.IMAGE_PROVIDER = engine;
        const gateway = engine === 'gwai';
        const result = await requestImage({ prompt: 'a red circle' }, async (url, options) => {
            const host = gateway ? '1gw.gwai.cloud' : 'api.openai.com';
            assert.equal(url, 'https://' + host + '/v1/images/generations');
            assert.equal(options.headers.Authorization, gateway ? 'Bearer gateway-only' : 'Bearer direct-only');
            assert.equal(options.redirect, 'error');
            const body = JSON.parse(options.body);
            assert.equal(body.model, gateway ? 'gpt-image-2.6-flare' : 'direct-image');
            assert.equal(body.response_format, gateway ? 'b64_json' : undefined);
            assert.equal(body.size, '1024x1024');
            assert.equal(body.n, 1);
            return success();
        });
        assert.deepEqual(result, { b64_json: png });
    }
});

test('edits send the original and optional transparent mask as separate multipart files', async () => {
    for (const mask of [undefined, png]) {
        const result = await requestImage({ source: 'data:image/png;base64,' + png, mask, prompt: 'blue' },
            async (url, options) => {
                assert.equal(url, 'https://1gw.gwai.cloud/v1/images/edits');
                assert.equal(options.headers.Authorization, 'Bearer gateway-only');
                assert.equal(options.headers['Content-Type'], undefined);
                assert.ok(options.body instanceof FormData);
                assert.equal(options.body.get('response_format'), 'b64_json');
                assert.equal(options.body.get('image').type, 'image/png');
                assert.equal(options.body.has('mask'), Boolean(mask));
                if (mask) assert.equal(options.body.get('mask').type, 'image/png');
                return success();
            });
        assert.equal(result.b64_json, png);
    }
});

test('invalid edits, missing credentials and out-of-scope routes make no API requests', async () => {
    let calls = 0;
    const fetcher = () => { calls++; return success(); };
    for (const img of [{ source: '' }, { source: undefined }, { source: 'aGk=' }, { source: png, mask: 'aGk=' }]) {
        await assert.rejects(requestImage({ prompt: 'test', ...img }, fetcher), { status: 400 });
    }
    await assert.rejects(openaiRequest('videos', {}, { gateway: true, fetcher }), { status: 503 });
    delete process.env.GWAI_API_KEY;
    await assert.rejects(requestImage({ prompt: 'image' }, fetcher), { status: 503 });
    assert.equal(calls, 0);
});

test('gateway errors are redacted and never retried on another account', async () => {
    for (const [status, code] of [[402, 'GWAI_BILLING'], [403, 'PROVIDER_ACCESS'], [429, 'PROVIDER_RATE_LIMIT']]) {
        let calls = 0;
        await assert.rejects(requestImage({ prompt: 'image' }, async () => {
            calls++;
            return Response.json({ error: 'private details' }, { status });
        }), e => e.code === code && !e.message.includes('private'));
        assert.equal(calls, 1);
    }
    for (const item of [{ url: 'https://example.invalid/' }, { b64_json: 'aGk=' }]) {
        await assert.rejects(requestImage({ prompt: 'image' }, async () => Response.json({ data: [item] })),
            { code: 'PROVIDER_INCOMPLETE' });
    }
    await assert.rejects(requestImage({ prompt: 'image' }, async () => Response.json({
        error: { code: 'cost_limit_exceeded', message: 'private budget', type: 'rate_limit_exceeded' },
    }, { status: 429 })), e => e.code === 'GWAI_COST_LIMIT' && !e.message.includes('private'));
});
