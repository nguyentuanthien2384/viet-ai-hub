import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { requestImage } from '../images.js';
import { openaiRequest } from '../openai-client.js';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const success = () => Response.json({ data: [{ b64_json: png }] });
const respond = (...images) => Response.json({ data: images.map(b64_json => ({ b64_json })) });

async function sample(width, height, format = 'png', background = 'red') {
    const bytes = await sharp({ create: { width, height, channels: 4, background } })
        .toFormat(format).toBuffer();
    return bytes.toString('base64');
}

async function dimensions(encoded) {
    const { info } = await sharp(Buffer.from(encoded, 'base64')).raw().toBuffer({ resolveWithObject: true });
    return [info.width, info.height];
}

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
        assert.deepEqual(await dimensions(result.b64_json), [1024, 1024]);
        assert.equal(result.images, undefined);
    }
});

test('Photo Studio normalizes all three sizes without another provider request', async () => {
    const source = await sample(1254, 1254);
    for (const [width, height] of [[1024, 1024], [1536, 1024], [1024, 1536]]) {
        const size = width + 'x' + height;
        let calls = 0;
        const result = await requestImage({ prompt: 'test', size }, async (_, options) => {
            calls++;
            assert.equal(JSON.parse(options.body).size, size);
            return respond(source);
        });
        assert.equal(calls, 1);
        assert.deepEqual(await dimensions(result.b64_json), [width, height]);
    }
});

test('normalizes every batch member and preserves an already correct image byte for byte', async () => {
    const matching = await sample(1536, 1024, 'jpeg');
    const small = await sample(64, 64, 'webp');
    const result = await requestImage({ prompt: 'test', size: '1536x1024', count: 3 },
        async () => respond(png, matching, small));
    assert.equal(result.images.length, 3);
    assert.equal(result.b64_json, result.images[0]);
    assert.equal(result.images[1], matching);
    for (const encoded of result.images) {
        assert.deepEqual(await dimensions(encoded), [1536, 1024]);
    }
});

test('an explicit variation size crops centrally without stretching or losing transparency', async () => {
    const source = await sharp({ create: { width: 600, height: 400, channels: 4, background: 'transparent' } })
        .composite([{ input: { create: { width: 200, height: 200, channels: 4, background: 'red' } } }])
        .png().toBuffer();
    const result = await requestImage({ source: png, prompt: 'remove', transparent: true, size: '1024x1024' },
        async () => respond(source.toString('base64')));
    const image = sharp(Buffer.from(result.b64_json, 'base64'));
    assert.deepEqual(await dimensions(result.b64_json), [1024, 1024]);
    const { info } = await image.trim({ threshold: 20 }).toBuffer({ resolveWithObject: true });
    assert.equal(info.channels, 4);
    assert.ok(Math.abs(info.width - 512) <= 4 && Math.abs(info.height - 512) <= 4);
    assert.ok(Math.abs(info.trimOffsetLeft + 256) <= 2 && Math.abs(info.trimOffsetTop + 256) <= 2);
});

test('rejects corrupt provider data and unsupported sizes without a second call', async () => {
    await assert.rejects(requestImage({ prompt: 'x', size: '500x500' }, assert.fail), { status: 400 });
    let calls = 0;
    await assert.rejects(requestImage({ prompt: 'x' }, async () => {
        calls++;
        return respond(png.slice(0, 24));
    }), { status: 502, code: 'PROVIDER_INCOMPLETE' });
    assert.equal(calls, 1);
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
