import assert from 'node:assert/strict';
import test from 'node:test';
import app from '../app.js';
import { claudeText } from '../anthropic.js';
import { chatCompletion, provider } from '../providers.js';
import { createGenerateJdHandler } from '../controllers/aiDemo/generateJdForAiDemo.js';
import { createLangChainChatHandler } from '../controllers/aiDemo/postLangChainChatForAiDemo.js';

Object.assign(process.env, {
    ANTHROPIC_API_KEY: 'claude-test-only', CHAT_PROVIDER: 'anthropic', HUB_STATE_MONGODB_URI: '',
    IMAGE_PROVIDER: 'openai', STT_PROVIDER: 'gemini', TTS_PROVIDER: 'gemini',
    GEMINI_KEY: 'fixture', OPENAI_TOKEN: 'fixture', HUB_SERVICE_TOKEN: 'X'.repeat(36),
});
const turn = text => ({ role: 'user', content: text });
const reply = text => Response.json({
    stop_reason: 'end_turn',
    content: [{ type: 'thinking', thinking: 'internal' }, { type: 'text', text }],
});
const output = () => ({ status(code) { this.code = code; return this; }, json(body) { this.data = body; } });

test('Claude sends system instructions separately and returns only text', async () => {
    const input = [{ role: 'system', content: 'code' }, { role: 'assistant', content: 'welcome' }, turn('first')];
    let sent;
    const answer = await chatCompletion(input, async (url, options) => {
        sent = { url, ...options };
        return reply('example');
    });
    assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
    assert.equal(sent.redirect, 'error');
    assert.equal(sent.headers['x-api-key'], 'claude-test-only');
    assert.ok(!sent.body.includes('claude-test-only'));
    const payload = JSON.parse(sent.body);
    assert.equal(payload.system, 'code');
    assert.deepEqual(payload.messages, [turn('first')]);
    assert.deepEqual(answer, { role: 'assistant', content: 'example' });
});

test('UniversalAI pins its destination, model and credentials for chat and Smart HR', async (t) => {
    const before = { ...process.env };
    t.after(() => {
        for (const key of ['CHAT_PROVIDER', 'GWAI_MODEL', 'GWAI_API_KEY', 'ANTHROPIC_WORKSPACE_ID']) {
            if (before[key] == null) delete process.env[key];
            else process.env[key] = before[key];
        }
    });
    Object.assign(process.env, { CHAT_PROVIDER: 'gwai', GWAI_API_KEY: 'gateway-test-only',
        GWAI_MODEL: 'claude-opus-4-7', ANTHROPIC_WORKSPACE_ID: 'workspace-private' });
    const fetcher = async (url, options) => {
        assert.equal(url, 'https://1gw.gwai.cloud/v1/messages');
        assert.equal(options.redirect, 'error');
        assert.equal(options.headers.authorization, 'Bearer gateway-test-only');
        assert.equal(options.headers['user-agent'], 'curl/8.7.1');
        assert.equal(options.headers['anthropic-version'], '2023-06-01');
        assert.ok(!('x-api-key' in options.headers) && !('anthropic-workspace-id' in options.headers));
        const data = JSON.parse(options.body);
        assert.equal(data.model, 'claude-opus-4-7');
        return reply(data.output_config ? JSON.stringify({ formal: 'A', friendly: 'B' }) : 'ok');
    };
    assert.equal((await chatCompletion([turn('q')], fetcher)).content, 'ok');
    const result = output();
    await createGenerateJdHandler(fetcher)({ body: { title: 'QA' } }, result);
    assert.equal(result.data.generated_sequences.length, 2);
    await assert.rejects(chatCompletion([turn('q')], async () => Response.json({
        error: { code: 'cost_limit_exceeded', type: 'rate_limit_exceeded' },
    }, { status: 429 })), { code: 'GWAI_COST_LIMIT' });
    delete process.env.GWAI_API_KEY;
    await assert.rejects(chatCompletion([turn('q')], fetcher), { status: 503 });
    process.env.GWAI_API_KEY = 'Bearer test-only';
    await assert.rejects(chatCompletion([turn('q')], fetcher), { code: 'INVALID_KEY_FORMAT' });
});

test('Claude session preserves history and the reset clears it', async () => {
    const messages = [];
    const handle = createLangChainChatHandler(async (_url, { body }) => {
        messages.push(JSON.parse(body).messages);
        return reply('response');
    });
    const send = body => handle({ hubUser: 'qa', body: { sessionId: 'qa', ...body } }, output());
    await send({ message: turn('first') });
    await send({ message: turn('next') });
    await send({ reset: true });
    await send({ message: turn('new') });
    assert.deepEqual(messages[1], [turn('first'), { role: 'assistant', content: 'response' }, turn('next')]);
    assert.deepEqual(messages[2], [turn('new')]);
});

test('Claude job descriptions require two structured variants', async () => {
    for (const valid of [true, false]) {
        let format;
        const handler = createGenerateJdHandler(async (_url, { body }) => {
            format = JSON.parse(body).output_config.format;
            return reply(JSON.stringify({ formal: 'A', friendly: valid ? 'B' : 'A' }));
        });
        const res = output();
        await handler({ body: { title: 'QA' } }, res);
        assert.equal(format.type, 'json_schema');
        assert.equal(format.schema.additionalProperties, false);
        assert.deepEqual(format.schema.required, ['formal', 'friendly']);
        if (valid) assert.deepEqual(res.data.generated_sequences.map(s => s.content), ['A', 'B']);
        else assert.equal(res.code, 502);
    }
});

test('Claude refuses incomplete responses and redacts provider errors', async () => {
    for (const [status, code] of [[401, 'PROVIDER_ACCESS'], [402, 'ANTHROPIC_BILLING'], [404, 'PROVIDER_MODEL'],
        [429, 'PROVIDER_RATE_LIMIT'], [529, 'PROVIDER_BUSY']]) {
        const fetcher = async () => Response.json({ error: { message: 'do not expose' } }, { status });
        await assert.rejects(claudeText([turn('q')], { fetcher }), e => e.code === code && !e.message.includes('do not expose'));
    }
    for (const reason of ['max_tokens', 'refusal', 'end_turn']) {
        const fetcher = async () => Response.json({ stop_reason: reason, content: [] });
        await assert.rejects(claudeText([turn('q')], { fetcher }), { status: reason === 'refusal' ? 422 : 502 });
    }
});

test('missing Claude key does not leak credentials or silently select another provider', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const server = app.listen(0, '127.0.0.1');
    try {
        await new Promise(resolve => server.once('listening', resolve));
        const res = await fetch(`http://127.0.0.1:${server.address().port}/health`,
            {headers: {'X-Hub-Service': process.env.HUB_SERVICE_TOKEN}});
        const health = await res.json();
        assert.equal(health.providers.chat, 'anthropic');
        assert.deepEqual(health.missing, ['ANTHROPIC_API_KEY']);
        assert.ok(!JSON.stringify(health).includes('fixture'));
        let calls = 0;
        await assert.rejects(chatCompletion([turn('test')], () => { calls++; }), { status: 503 });
        assert.equal(calls, 0);
        process.env.TTS_PROVIDER = 'anthropic';
        assert.throws(() => provider('TTS'), { status: 503 });
    } finally { server.close(); }
});
