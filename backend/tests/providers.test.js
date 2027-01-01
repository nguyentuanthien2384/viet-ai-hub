import test from 'node:test';
import { createGenerateJdHandler } from '../controllers/aiDemo/generateJdForAiDemo.js';
import { generateAudioForAiDemo } from '../controllers/aiDemo/generateAudioForAiDemo.js';
import { decodeRecording } from '../controllers/aiDemo/postSpeechToTextForAiDemo.js';
import assert from 'node:assert/strict';
import { chatCompletion, geminiContent, provider } from '../providers.js';
import { openaiRequest } from '../openai-client.js';

process.env.GEMINI_KEY = 'local-test-only';
process.env.OPENAI_TOKEN = 'local-test-only';
process.env.CHAT_PROVIDER = 'gemini';

test('Gemini chat maps system and conversation roles, omits thoughts and keeps keys out of URLs', async () => {
    const history = [
        { role: 'system', content: 'coding assistant' },
        { role: 'assistant', content: 'welcome' },
        { role: 'user', content: 'first' },
        { role: 'assistant', content: 'answer' },
        { role: 'user', content: 'second' },
    ];
    let sent;
    const reply = await chatCompletion(history, async (url, options) => {
        sent = { url, ...options };
        return Response.json({ candidates: [{ content: { parts: [
            { thought: true, text: 'internal' }, { text: 'result' },
        ] } }] });
    });
    const data = JSON.parse(sent.body);
    assert.equal(sent.headers['x-goog-api-key'], 'local-test-only');
    assert.ok(!sent.url.includes('local-test-only'));
    assert.deepEqual(data.contents.map(m => m.role), ['user', 'model', 'user']);
    assert.equal(data.systemInstruction.parts[0].text, 'coding assistant');
    assert.deepEqual(reply, { role: 'assistant', content: 'result' });
});

test('quota errors identify the provider without relaying private error bodies', async () => {
    const reject = error => async () => Response.json({ error }, { status: 429 });
    await assert.rejects(openaiRequest('images/generations', {}, {
        fetcher: reject({ code: 'credit_balance_exhausted', message: 'private' }),
    }), { status: 429, code: 'OPENAI_CREDIT_EXHAUSTED', message: 'OpenAI API credit unavailable' });
    await assert.rejects(geminiContent('gemini-test', {}, reject({ message: 'limit: 0, private' })),
        { status: 429, code: 'GEMINI_QUOTA_UNAVAILABLE', message: 'Gemini model quota unavailable' });
    await assert.rejects(geminiContent('gemini-test', {}, reject({ message: 'limit: 40' })),
        { status: 429, code: 'PROVIDER_RATE_LIMIT' });
});

test('Gemini jobs use two required schema fields and reject incomplete results', async () => {
    for (const valid of [true, false]) {
        const handler = createGenerateJdHandler(async (_url, { body }) => {
            const config = JSON.parse(body).generationConfig;
            assert.deepEqual(config.responseJsonSchema.required, ['formal', 'friendly']);
            const text = JSON.stringify({ formal: '# Job 1', friendly: valid ? '# Job 2' : '' });
            return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
        });
        const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
        await handler({ body: { title: 'QA' } }, res);
        assert.equal(res.code, valid ? 200 : 502);
        if (valid) assert.deepEqual(res.data.generated_sequences.map(p => p.content), ['# Job 1', '# Job 2']);
    }
});

test('Gemini TTS receives only the spoken text with no extra directions', async (t) => {
    const previous = process.env.TTS_PROVIDER;
    process.env.TTS_PROVIDER = 'gemini';
    t.after(() => {
        if (previous === undefined) delete process.env.TTS_PROVIDER;
        else process.env.TTS_PROVIDER = previous;
    });
    let sent;
    t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
        sent = JSON.parse(body);
        const inlineData = { mimeType: 'audio/L16;rate=24000', data: 'AAABAA==' };
        return Response.json({ candidates: [{ content: { parts: [{ inlineData }] } }] });
    });
    const question = 'Giọt cà phê đầu ngày.';
    const res = { json(data) { this.data = data; } };
    await generateAudioForAiDemo({ body: { question } }, res);
    assert.deepEqual(sent.contents, [{ role: 'user', parts: [{ text: question }] }]);
    assert.equal(res.data.mime, 'audio/wav');
    const original = res.data.audio;
    await generateAudioForAiDemo({ body: { question, encoding: 'base64' } }, res);
    assert.equal(res.data.audio.type, 'base64');
    assert.deepEqual(decodeRecording(res.data.audio), original);
    assert.deepEqual(decodeRecording(original.toJSON()), original);
});

test('malformed recording payloads are rejected before transcription', () => {
    for (const data of [null, '', 'dGVzdA==!','not audio',[], 'AA==\n']) {
        assert.throws(() => decodeRecording({type:'base64', data}), {status:400});
    }
});

test('no silent cross-provider retries for missing keys or invalid models', async () => {
    let calls = 0;
    const send = () => { calls++; };
    await assert.rejects(geminiContent('../invalid', {}, send), { status: 503 });
    delete process.env.GEMINI_KEY;
    await assert.rejects(chatCompletion([{ role: 'user', content: 'test' }], send), { status: 503 });
    process.env.CHAT_PROVIDER = 'invalid';
    assert.throws(() => provider('CHAT'), { status: 503 });
    assert.equal(calls, 0);
});
