import test from 'node:test';
import assert from 'node:assert/strict';
import { configurationIssues } from './production.mjs';

const ui = { NEXTAUTH_URL:'https://hub.example.org', NEXTAUTH_SECRET:'a'.repeat(40), HUB_SERVICE_TOKEN:'s'.repeat(40) };
const api = { CORS_ORIGIN: ui.NEXTAUTH_URL, HUB_SERVICE_TOKEN:ui.HUB_SERVICE_TOKEN, HUB_STATE_MONGODB_URI:'mongodb://localhost/state',
  GWAI_API_KEY:'sample', GEMINI_KEY:'sample', CHAT_PROVIDER:'gwai', IMAGE_PROVIDER:'gwai', TTS_PROVIDER:'gemini', STT_PROVIDER:'gemini' };
const rag = { ...api, MONGODB_URI:'mongodb://localhost', DB_NAME:'catalog', DB_COLLECTION:'products', RAG_PROVIDER:'gwai',
  RAG_ROUTER:'local', VIDEO_PROVIDER:'storyboard' };

test('single-host configuration requires distinct roles and shared keys', () => {
  assert.deepEqual(configurationIssues(ui,api,rag,true),[]);
  const issues = configurationIssues({...ui,NEXTAUTH_SECRET:ui.HUB_SERVICE_TOKEN},api,{...rag,HUB_SERVICE_TOKEN:'bad'},true);
  assert.ok(issues.some(s=>s.startsWith('HUB_SERVICE_TOKEN')));
  assert.ok(issues.includes('NEXTAUTH_SECRET'));
});
test('blocks demo deployment, missing login and public secret without logging values', () => {
  const issues = configurationIssues({...ui,NEXTAUTH_URL:'http://localhost:3000',NEXT_PUBLIC_API_KEY:'private'},
    api,{...rag,DB_NAME:'viet_ai_hub_demo',GWAI_API_KEY:''},false);
  for (const key of ['NEXTAUTH_URL','DB_NAME','HUB_USERS_DIR','GWAI_API_KEY','private value'])
    assert.ok(issues.some(s=>s.startsWith(key)));
  assert.ok(!issues.join(' ').includes(ui.NEXTAUTH_SECRET));
});
