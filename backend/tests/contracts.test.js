import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMessages, decodeBase64, requireText, openaiRequest } from '../openai-client.js';
import { postQuestionForAiDemo } from '../controllers/aiDemo/postQuestionForAiDemo.js';
import { generateImageVariationForAiDemo } from '../controllers/aiDemo/generateImageVariationForAiDemo.js';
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
  try { let res = reply(); await postQuestionForAiDemo({body:{questions:[]}},res); assert.equal(res.statusCode,400);
  res = reply(); await postQuestionForAiDemo({body:{questions:[{role:'user',content:'hello'}]}},res); assert.equal(res.statusCode,503); }
  finally { if (previous !== undefined) process.env.OPENAI_TOKEN=previous; }
});
test('provider request serializes JSON and parses result without network', async () => {
  const previous = process.env.OPENAI_TOKEN; process.env.OPENAI_TOKEN='test-only';
  try { const data=await openaiRequest('chat/completions',{messages:[]},{fetcher:async (url,opts)=>{
    assert.equal(url,'https://api.openai.com/v1/chat/completions'); assert.deepEqual(JSON.parse(opts.body),{messages:[]});
    return new Response(JSON.stringify({ok:true}),{status:200}); }}); assert.deepEqual(data,{ok:true}); }
  finally { if (previous === undefined) delete process.env.OPENAI_TOKEN; else process.env.OPENAI_TOKEN=previous; }
});
test('image variations reject missing image', async () => { const res=reply(); await generateImageVariationForAiDemo({body:{}},res); assert.equal(res.statusCode,400); });
