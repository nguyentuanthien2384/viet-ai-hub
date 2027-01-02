import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../app.js';
import { validateMessages, decodeBase64, requireText, openaiRequest } from '../openai-client.js';
import { postQuestionForAiDemo } from '../controllers/aiDemo/postQuestionForAiDemo.js';
import { generateImageVariationForAiDemo } from '../controllers/aiDemo/generateImageVariationForAiDemo.js';
import {
  clearSessionStore,
  createLangChainChatHandler,
} from '../controllers/aiDemo/postLangChainChatForAiDemo.js';
import { createGenerateJdHandler } from '../controllers/aiDemo/generateJdForAiDemo.js';

process.env.HUB_STATE_MONGODB_URI = '';
process.env.IMAGE_PROVIDER = 'openai';
for (const kind of ['CHAT', 'TTS', 'STT']) process.env[`${kind}_PROVIDER`] = 'openai';

const reply = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.data = data; return this; } });

test('chat contract accepts user history and rejects malformed history', () => {
  assert.equal(validateMessages([{role:'user',content:'Xin chào'}]), true);
  assert.equal(validateMessages([]), false);
  assert.equal(validateMessages([{role:'tool',content:'x'}]), false);
  assert.throws(() => requireText(' '));
  assert.equal(decodeBase64('aGk=').toString(), 'hi');
});

test('chat route maps invalid body to 400 and missing configuration to 503', async () => {
  const previous = process.env.OPENAI_TOKEN; delete process.env.OPENAI_TOKEN;
  try {
    let res = reply(); await postQuestionForAiDemo({body:{questions:[]}},res); assert.equal(res.statusCode,400);
    res = reply(); await postQuestionForAiDemo({body:{questions:[{role:'user',content:'hello'}]}},res); assert.equal(res.statusCode,503);
  }
  finally { if (previous !== undefined) process.env.OPENAI_TOKEN=previous; }
});

test('provider request serializes JSON and parses result without network', async () => {
  const previous = process.env.OPENAI_TOKEN; process.env.OPENAI_TOKEN='test-only';
  try {
    const data=await openaiRequest('chat/completions',{messages:[]},{fetcher:async (url,opts)=>{
      assert.equal(url,'https://api.openai.com/v1/chat/completions'); assert.deepEqual(JSON.parse(opts.body),{messages:[]});
      return new Response(JSON.stringify({ok:true}),{status:200});
    }});
    assert.deepEqual(data,{ok:true});
  }
  finally { if (previous === undefined) delete process.env.OPENAI_TOKEN; else process.env.OPENAI_TOKEN=previous; }
});

test('image variations reject missing image', async () => {
  const res=reply(); await generateImageVariationForAiDemo({body:{}},res); assert.equal(res.statusCode,400);
});

test('lang-chain-chat maintains isolated session memory and resets cleanly', async () => {
  const previous = process.env.OPENAI_TOKEN;
  process.env.OPENAI_TOKEN = 'test-only';
  clearSessionStore();
  const seenPayloads = [];
  const handlerFn = createLangChainChatHandler(async (_url, opts) => {
    const body = JSON.parse(opts.body);
    seenPayloads.push(body.messages);
    return new Response(
      JSON.stringify({ choices: [{ message: { role: 'assistant', content: `reply-${seenPayloads.length}` } }] }),
      { status: 200 },
    );
  });

  try {
    let res = reply();
    await handlerFn({ hubUser: 'owner', body: { sessionId: 's1', message: { role: 'user', content: 'Turn 1 A' } } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.data, { role: 'assistant', content: 'reply-1' });

    res = reply();
    await handlerFn({ hubUser: 'owner', body: { sessionId: 's2', message: { role: 'user', content: 'Turn 1 B' } } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(seenPayloads[1].length, 2); // system + user B only (isolated from s1)

    res = reply();
    await handlerFn({ hubUser: 'owner', body: { sessionId: 's1', message: { role: 'user', content: 'Turn 2 A' } } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(seenPayloads[2].length, 4); // system + user A1 + assistant 1 + user A2

    res = reply();
    await handlerFn({ hubUser: 'owner', body: { sessionId: 's1', reset: true } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.data, { ok: true, sessionId: 's1' });

    res = reply();
    await handlerFn({ hubUser: 'owner', body: { sessionId: 's1', message: { role: 'user', content: 'After reset' } } }, res);
    assert.equal(seenPayloads[3].length, 2); // reset cleared history
  } finally {
    clearSessionStore();
    if (previous === undefined) delete process.env.OPENAI_TOKEN;
    else process.env.OPENAI_TOKEN = previous;
  }
});

test('generate-jd splits response into generated_sequences', async () => {
  const previous = process.env.OPENAI_TOKEN;
  process.env.OPENAI_TOKEN = 'test-only';
  const handlerFn = createGenerateJdHandler(async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { role: 'assistant', content: '# JD Option 1\n---\n---JD_SPLIT---\n# JD Option 2' } }],
      }),
      { status: 200 },
    ),
  );
  try {
    const res = reply();
    await handlerFn({ body: { title: 'Kỹ sư AI', lang: 'vi' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.data.generated_sequences.length, 2);
    assert.equal(res.data.generated_sequences[0]._id, '1');
    assert.equal(res.data.generated_sequences[1]._id, '2');
  } finally {
    if (previous === undefined) delete process.env.OPENAI_TOKEN;
    else process.env.OPENAI_TOKEN = previous;
  }
});

test('HTTP endpoints enforce contracts, enriched health status, and unknown routes', async () => {
  const previous = process.env.OPENAI_TOKEN;
  delete process.env.OPENAI_TOKEN;
  const savedToken = process.env.HUB_SERVICE_TOKEN;
  const savedLimit = process.env.AI_REQUESTS_PER_MINUTE;
  process.env.HUB_SERVICE_TOKEN = 't'.repeat(40);
  process.env.AI_REQUESTS_PER_MINUTE = '30';
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const postJson = (pathname, body) =>
    fetch(`${baseUrl}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-User': 'a'.repeat(64), 'X-Hub-Service': process.env.HUB_SERVICE_TOKEN },
      body: JSON.stringify(body),
    });

  try {
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    assert.equal(await rootRes.text(), 'Viet AI Hub AI API is online!');

    const publicHealth = await fetch(`${baseUrl}/health`, {headers: {'X-Hub-Service':'wrong'}});
    assert.deepEqual(await publicHealth.json(), {status:'ok',service:'backend'});
    assert.equal(publicHealth.headers.get('cache-control'), 'no-store');
    assert.equal((await fetch(`${baseUrl}/metrics`)).status, 401);
    const healthRes = await fetch(`${baseUrl}/health`, {headers: {'X-Hub-Service':process.env.HUB_SERVICE_TOKEN}});
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.service, 'backend');
    assert.equal(health.configured, false);
    assert.deepEqual(health.missing, ['OPENAI_TOKEN']);
    assert.equal(health.capabilities.length, 9);

    assert.equal((await postJson('/ai-demos/chat', { questions: [] })).status, 400);
    assert.equal((await postJson('/ai-demos/chat', { questions: [{ role: 'user', content: 'Xin chào' }] })).status, 503);

    assert.equal((await postJson('/ai-demos/generate-image', { prompt: ' ' })).status, 400);
    assert.equal((await postJson('/ai-demos/generate-image', { prompt: 'A cat' })).status, 503);

    assert.equal((await postJson('/ai-demos/audio', { question: '' })).status, 400);
    assert.equal((await postJson('/ai-demos/audio', { question: 'Xin chào' })).status, 503);

    assert.equal((await postJson('/ai-demos/speech-to-text', { buffer: [] })).status, 400);
    assert.equal((await postJson('/ai-demos/speech-to-text', { buffer: { type: 'Buffer', data: [1, 2, 3] } })).status, 400);
    assert.equal((await postJson('/ai-demos/chat', { messages: [{ role: 'user', content: 'hi', extra: 1 }] })).status, 400);

    assert.equal((await postJson('/ai-demos/lang-chain-chat', { sessionId: 's1' })).status, 400);
    assert.equal((await postJson('/ai-demos/lang-chain-chat', { sessionId: 's1', message: { role: 'user', content: 'Hi' } })).status, 503);

    assert.equal((await postJson('/ai-demos/generate-jd', { title: '' })).status, 400);
    assert.equal((await postJson('/ai-demos/generate-jd', { title: 'Frontend Developer' })).status, 503);

    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    assert.equal((await postJson('/ai-demos/sketch-to-image', { base64: '' })).status, 400);
    assert.equal((await postJson('/ai-demos/sketch-to-image', { base64: 'aGk=' })).status, 400);
    assert.equal((await postJson('/ai-demos/sketch-to-image', { base64: png })).status, 503);

    assert.equal((await postJson('/ai-demos/replace-object', { base64Original: png })).status, 400);
    assert.equal((await postJson('/ai-demos/replace-object', { base64Original: 'aGk=', prompt: 'Replace cup' })).status, 400);
    assert.equal((await postJson('/ai-demos/replace-object', { base64Original: png, prompt: 'Replace cup' })).status, 503);

    assert.equal((await postJson('/ai-demos/unknown', {})).status, 404);
    assert.equal((await fetch(`${baseUrl}/ai-demos/chat`, {method:'POST'})).status, 401);
    process.env.AI_REQUESTS_PER_MINUTE = '1';
    const limited = await postJson('/ai-demos/chat', {});
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    delete process.env.HUB_SERVICE_TOKEN;
    assert.equal((await fetch(`${baseUrl}/ai-demos/chat`, {method:'POST'})).status, 503);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (savedToken === undefined) delete process.env.HUB_SERVICE_TOKEN;
    else process.env.HUB_SERVICE_TOKEN = savedToken;
    if (savedLimit === undefined) delete process.env.AI_REQUESTS_PER_MINUTE;
    else process.env.AI_REQUESTS_PER_MINUTE = savedLimit;
    if (previous !== undefined) process.env.OPENAI_TOKEN = previous;
  }
});

test('identical panel IDs are isolated by owner and late completions cannot undo reset', async () => {
  const previous = process.env.OPENAI_TOKEN;
  process.env.OPENAI_TOKEN = 'test-only';
  clearSessionStore();
  let finish;
  const delayed = new Promise(resolve => { finish = resolve; });
  const payloads = [];
  const run = createLangChainChatHandler(async (_url, {body}) => {
    const {messages} = JSON.parse(body);
    payloads.push(messages);
    const content = messages.at(-1).content;
    if (content === 'slow') await delayed;
    return Response.json({choices: [{message: {role:'assistant', content}}]});
  });
  const tell = async (hubUser, content) => {
    const res = reply();
    const body = { sessionId:'panel', ...(content ? {message:{role:'user',content}} : {reset:true}) };
    await run({hubUser, body}, res);
    return res.statusCode;
  };
  try {
    assert.equal(await tell(undefined,'hello'),401);
    assert.equal(await tell('first','private'),200);
    assert.equal(await tell('second','hello'),200);
    assert.equal(payloads[1].length,2);
    const old=tell('first','slow');
    assert.equal(await tell('first','concurrent'),409);
    await tell('first');
    await tell('first','new');
    finish();
    await old;
    await tell('first','next');
    assert.deepEqual(payloads.at(-1).slice(1).map(m=>m.content),['new','new','next']);
    await tell('second','again');
    assert.equal(payloads.at(-1).length,4);
  } finally {
    clearSessionStore();
    if (previous === undefined) delete process.env.OPENAI_TOKEN;
    else process.env.OPENAI_TOKEN=previous;
  }
});
