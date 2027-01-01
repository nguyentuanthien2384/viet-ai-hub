import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';

function settings(file) {
  const raw = existsSync(file) ? parseEnv(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) : {};
  return { ...raw, ...process.env };
}

function hasAccounts(ui) {
  const dir = ui.HUB_USERS_DIR || join(homedir(), '.viet-ai-hub', 'users');
  try {
    return readdirSync(dir).some((f) => {
      if (!/^user-[a-z0-9][a-z0-9._-]{2,63}\.json$/.test(f)) return false;
      try {
        const entry = JSON.parse(readFileSync(join(dir, f), 'utf8'));
        return /^[0-9a-f]{32}$/.test(entry.salt) && /^[0-9a-f]{128}$/.test(entry.hash);
      } catch { return false; }
    });
  } catch { return false; }
}

export function configurationIssues(ui, api, rag, users) {
  const errors = new Set();
  const required = (obj, ...keys) => {
    for (const key of keys) if (!obj[key]?.trim()) errors.add(key);
  };
  const secret = ui.HUB_SERVICE_TOKEN;
  if (!secret || secret.length < 32 || secret !== api.HUB_SERVICE_TOKEN || secret !== rag.HUB_SERVICE_TOKEN)
    errors.add('HUB_SERVICE_TOKEN (all three services)');
  if (!ui.NEXTAUTH_SECRET || ui.NEXTAUTH_SECRET.length < 32 || ui.NEXTAUTH_SECRET === secret)
    errors.add('NEXTAUTH_SECRET');
  try {
    const origin = new URL(ui.NEXTAUTH_URL);
    if (origin.protocol !== 'https:' || /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(origin.hostname) ||
        origin.origin !== ui.NEXTAUTH_URL.replace(/\/$/, '')) errors.add('NEXTAUTH_URL (public HTTPS origin)');
    if ([api, rag].some((c) => c.CORS_ORIGIN !== origin.origin)) errors.add('CORS_ORIGIN (match NEXTAUTH_URL)');
  } catch { errors.add('NEXTAUTH_URL'); }
  if (!users && !(ui.GITHUB_ID && ui.GITHUB_SECRET) && !(ui.GOOGLE_CLIENT_ID && ui.GOOGLE_CLIENT_SECRET))
    errors.add('HUB_USERS_DIR (create a user) or configured OAuth');
  if (Object.keys(ui).some((key) => key.startsWith('NEXT_PUBLIC_') &&
      /API_KEY|SECRET|TOKEN|MONGODB_URI|PASSWORD/.test(key) && ui[key])) errors.add('private value in NEXT_PUBLIC_*');
  if (!api.HUB_STATE_MONGODB_URI || api.HUB_STATE_MONGODB_URI !== rag.HUB_STATE_MONGODB_URI)
    errors.add('HUB_STATE_MONGODB_URI (shared database)');
  required(rag, 'MONGODB_URI', 'DB_NAME', 'DB_COLLECTION', 'GEMINI_KEY');
  if (rag.DB_NAME === 'viet_ai_hub_demo' || rag.DB_NAME?.startsWith('viet_ai_load_'))
    errors.add('DB_NAME (replace test data)');
  const keys = { gwai: 'GWAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY', gemini: 'GEMINI_KEY', openai: 'OPENAI_TOKEN' };
  for (const [which, allowed] of Object.entries({
    CHAT: ['gwai','anthropic','gemini','openai'], IMAGE: ['gwai','openai'],
    TTS: ['gemini','openai'], STT: ['gemini','openai'],
  })) {
    const provider = api[which+'_PROVIDER'] || 'openai';
    if (!allowed.includes(provider)) errors.add(which+'_PROVIDER');
    else required(api, keys[provider]);
  }
  if (!['gemini', 'anthropic', 'gwai'].includes(rag.RAG_PROVIDER || 'gemini')) errors.add('RAG_PROVIDER');
  else required(rag, keys[rag.RAG_PROVIDER || 'gemini']);
  if (rag.VIDEO_PROVIDER === 'storyboard') required(rag, 'GWAI_API_KEY');
  else if ((rag.VIDEO_PROVIDER || 'gemini') !== 'gemini') errors.add('VIDEO_PROVIDER');
  if (!['openai','local'].includes(rag.RAG_ROUTER || 'openai')) errors.add('RAG_ROUTER');
  if (rag.RAG_ROUTER !== 'local') required(rag, 'OPEN_AI_KEY');
  if (!['atlas','local'].includes(rag.VECTOR_SEARCH_MODE || 'atlas')) errors.add('VECTOR_SEARCH_MODE');
  for (const c of [api,rag]) {
    if (!/^[1-9]\d*$/.test(c.AI_REQUESTS_PER_MINUTE || '30')) errors.add('AI_REQUESTS_PER_MINUTE');
  }
  if (!/^[1-9]\d*$/.test(api.AI_MAX_INFLIGHT || '128')) errors.add('AI_MAX_INFLIGHT');
  if (!/^(?:[2-9]|[1-5][0-9]|6[0-4])$/.test(rag.RAG_THREADS || '12')) errors.add('RAG_THREADS');
  return [...errors];
}

export function productionCheck() {
  const ui = settings('frontend/.env.local');
  const api = settings('backend/.env');
  const rag = settings('rag-service/.env');
  const issues = configurationIssues(ui, api, rag, hasAccounts(ui));
  const python = resolve('rag-service/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  if (!existsSync('frontend/.next/standalone/server.js') ||
      !existsSync('frontend/.next/standalone/.next/static')) issues.push('frontend standalone build');
  const probe = spawnSync(python, ['-c',
    'import server, serve, storyboard, sys; sys.exit(bool(storyboard.missing() or serve.missing_for_search()))'],
    { cwd: 'rag-service', env: rag, stdio: 'ignore', timeout: 30000, windowsHide: true });
  if (probe.status !== 0) issues.push('Python dependencies, RAG or video configuration');
  for (const field of issues) console.error('BLOCKED production', field);
  if (!issues.length) console.log('PASS production configuration. Verify /api/ready after startup.');
  return !issues.length;
}
