import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { selection } from '../frontend/scripts/e2e/live-selection.cjs';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'viet-ai-setup-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const files = ['frontend/.env.local', 'backend/.env', 'rag-service/.env'];
  for (const name of ['frontend', 'backend', 'rag-service']) {
    mkdirSync(join(cwd, name));
    copyFileSync(`${name}/.env.example`, join(cwd, name, '.env.example'));
  }
  const file = (name) => join(cwd, name);
  const run = (script = 'setup-auth', ...args) =>
    spawnSync(process.execPath, [resolve(`scripts/${script}.mjs`), ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, HUB_USERS_DIR: cwd, HUB_NEW_PASSWORD: 'test-setup-only' },
    });
  return { files, file, run, read: () => files.map((name) => readFileSync(file(name), 'utf8')) };
}

test('Windows imports a single Word credential only after validation', { skip: process.platform !== 'win32' }, (t) => {
  const { file } = fixture(t);
  mkdirSync(file('scripts'));
  for (const name of ['launch.mjs', 'claude-vault.ps1', 'configure-ai.py']) {
    copyFileSync(resolve('scripts', name), file('scripts/' + name));
  }
  // The isolated helper accepts only this synthetic value. It has no network client.
  writeFileSync(file('scripts/check-claude.mjs'), `
    if (process.argv[2] !== 'gwai' || process.env.GWAI_API_KEY !== 'sk-ant-' + 'x'.repeat(48)) process.exit(1);
  `);
  const importKey = (suffix, extra = '') => {
    const create = spawnSync('python', ['-c', `
import sys, zipfile
with zipfile.ZipFile('test key.docx', 'w') as z:
    z.writestr('word/document.xml', '<w:document xmlns:w="urn:word"><w:body><w:p><w:r><w:t>sk-ant-</w:t></w:r>'
               '<w:r><w:t>' + sys.argv[1] + '</w:t></w:r></w:p>' + sys.argv[2] + '</w:body></w:document>')
`, suffix, extra], { cwd: file('.') });
    assert.equal(create.status, 0);
    const result = spawnSync(process.execPath, [
      'scripts/launch.mjs', 'setup', 'gwai', '--from-docx', 'test key.docx',
    ], { cwd: file('.'), encoding: 'utf8', env: {
      ...process.env, LOCALAPPDATA: file('.'), GWAI_API_KEY: 'do-not-use', NODE_OPTIONS: '',
    } });
    assert.ok(!result.stdout.includes(suffix) && !result.stderr.includes(suffix));
    return result.status;
  };
  const saved = file('VietAIHub/gwai.dpapi');
  assert.notEqual(importKey('x'.repeat(48), '<w:p><w:r><w:t>Ignore this</w:t></w:r></w:p>'), 0);
  assert.ok(!existsSync(saved));
  assert.equal(importKey('x'.repeat(48)), 0);
  const ciphertext = readFileSync(saved, 'utf8');
  assert.ok(ciphertext.length > 0 && !ciphertext.includes('x'.repeat(48)));
  assert.notEqual(importKey('y'.repeat(48)), 0);
  assert.equal(readFileSync(saved, 'utf8'), ciphertext);
});

test('setup initializes matching keys once and preserves existing configuration', (t) => {
  const { files, file, run, read } = fixture(t);
  writeFileSync(file(files[1]), 'PORT=7411\nHUB_SERVICE_TOKEN=\n');
  assert.equal(run().status, 0);
  const initial = read();
  const configs = initial.map((text) => parseEnv(text));
  assert.ok(configs[0].NEXTAUTH_SECRET.length >= 32);
  assert.equal(configs[1].PORT, '7411');
  assert.ok(
    configs.every(
      (c) => c.HUB_SERVICE_TOKEN.length >= 32 && c.HUB_SERVICE_TOKEN === configs[0].HUB_SERVICE_TOKEN,
    ),
  );
  for (const text of initial) assert.equal(text.match(/^HUB_SERVICE_TOKEN=/gm).length, 1);
  assert.equal(run().status, 0);
  assert.deepEqual(read(), initial);
});

test('setup refuses conflicting service keys without changing any files', (t) => {
  const { files, file, run, read } = fixture(t);
  files.forEach((name, index) =>
    writeFileSync(file(name), `HUB_SERVICE_TOKEN=${String(index).repeat(64)}\n`),
  );
  const before = read();
  assert.notEqual(run().status, 0);
  assert.deepEqual(read(), before);
});

test('user creation stores a hash and refuses duplicate accounts', (t) => {
  const { file, run } = fixture(t);
  const result = run('add-user', 'Example');
  assert.equal(result.status, 0);
  const stored = readFileSync(file('user-example.json'), 'utf8');
  assert.ok(!stored.includes('test-setup-only') && !result.stdout.includes('test-setup-only'));
  assert.match(JSON.parse(stored).hash, /^[0-9a-f]{128}$/);
  assert.notEqual(run('add-user', 'example').status, 0);
  assert.equal(readFileSync(file('user-example.json'), 'utf8'), stored);
});

test('live selection rejects typos and stops sending gateway jobs at the spending limit', (t) => {
  assert.throws(() => selection('variaton'));
  assert.equal(selection().claudeCount, 5);
  const { file } = fixture(t);
  for (const name of ['live.cjs', 'live-selection.cjs'])
    copyFileSync('frontend/scripts/e2e/' + name, file(name));
  writeFileSync(file('browser.cjs'), `
    const request = {
      get: async () => ({ ok: () => true, json: async () => ({
        missing: [], search_missing: [], video_missing: [], provider: 'gwai',
        providers: { chat: 'gwai', image: 'gwai', tts: 'gemini', stt: 'gemini' }
      }) }),
      post: async (url) => {
        console.log('POST', url);
        return { status: () => 429, json: async () => ({code: 'GWAI_COST_LIMIT'}) };
      },
    };
    exports.baseURL = 'http://example.invalid';
    exports.browse = fn => fn({ context: () => ({ request }), evaluate: async () => 'mask' });
  `);
  writeFileSync(file('studio.cjs'), `
    exports.sample = async () => Buffer.from('test');
    exports.sam = () => { throw Error('not selected'); };
    exports.video = async () => {};
  `);
  const result = spawnSync(process.execPath, ['live.cjs'], {
    cwd: file('.'), encoding: 'utf8',
    env: { ...process.env, E2E_MODE: 'live', HUB_LIVE_ONLY: 'variation,sketch,replace,rag,video' },
  });
  assert.equal(result.status, 1);
  assert.deepEqual(result.stdout.match(/^POST .+$/gm), ['POST http://example.invalid/api/backend/ai-demos/generate-image-variation']);
  assert.match(result.stdout, /PASS Gemini video/);
  assert.match(result.stdout, /Claude live tools passed 0\/1/);
  assert.equal(result.stderr.match(/GWAI_COST_LIMIT \(skipped\)/g).length, 3);
});

test('vault setup validates both models before changing providers and never writes the injected key', (t) => {
  const { file } = fixture(t);
  mkdirSync(file('scripts'));
  for (const path of [
    'scripts/launch.mjs', 'scripts/check-claude.mjs', 'scripts/configure-ai.py',
    'backend/stream.js', 'backend/anthropic.js', 'backend/openai-client.js', 'backend/package.json',
  ]) copyFileSync(path, file(path));
  const key = 'synthetic-credential-only';
  const backend = file('backend/.env');
  const rag = file('rag-service/.env');
  const initial = ['CHAT_PROVIDER=gemini\nANTHROPIC_MODEL=chat-model\n', 'RAG_PROVIDER=gemini\nANTHROPIC_MODEL=rag-model\n'];
  writeFileSync(backend, initial[0]);
  writeFileSync(rag, initial[1]);
  writeFileSync(file('mock.cjs'), `
    globalThis.fetch = async (url, init) => {
      if (url !== 'https://api.anthropic.com/v1/messages' ||
          init.headers['x-api-key'] !== process.env.ANTHROPIC_API_KEY) throw Error();
      if (process.env.REJECT === JSON.parse(init.body).model)
        return Response.json({error: {message: process.env.ANTHROPIC_API_KEY}}, {status: 401});
      return Response.json({stop_reason: 'end_turn', content: [{type:'text', text:'OK'}]});
    };
  `);
  const setup = (reject) => {
    const result = spawnSync(process.execPath, ['scripts/launch.mjs', 'setup'], {
      cwd: file('.'), encoding: 'utf8',
      env: { ...process.env, LOCALAPPDATA: file('.'), NODE_OPTIONS: '--require=./mock.cjs',
        ANTHROPIC_API_KEY: key, ANTHROPIC_MODEL: '', REJECT: reject },
    });
    assert.ok(![result.stdout, result.stderr, ...[backend, rag].map(p => readFileSync(p, 'utf8'))]
      .some(text => text.includes(key)));
    assert.ok(!existsSync(file('VietAIHub/anthropic.dpapi')));
    return result;
  };
  const failed = setup('rag-model');
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /PROVIDER_ACCESS 401/);
  assert.deepEqual([backend, rag].map(p => readFileSync(p, 'utf8')), initial);
  assert.equal(setup('').status, 0);
  const [api, search] = [backend, rag].map(p => parseEnv(readFileSync(p, 'utf8')));
  assert.deepEqual([api.CHAT_PROVIDER, api.STT_PROVIDER, api.TTS_PROVIDER, api.IMAGE_PROVIDER],
    ['anthropic', 'gemini', 'gemini', 'openai']);
  assert.deepEqual([search.RAG_PROVIDER, search.RAG_ROUTER, search.VIDEO_PROVIDER],
    ['anthropic', 'local', 'gemini']);
  writeFileSync(file('mock.cjs'), `
    globalThis.fetch = async (url, init) => {
      if (url !== 'https://1gw.gwai.cloud/v1/messages' ||
          init.headers.authorization !== 'Bearer ' + process.env.GWAI_API_KEY) throw Error();
      return Response.json({stop_reason: 'end_turn', content: [{type:'text', text:'OK'}]});
    };
  `);
  const activated = spawnSync(process.execPath, ['scripts/launch.mjs', 'setup', 'gwai'], {
    cwd: file('.'), encoding: 'utf8',
    env: { ...process.env, LOCALAPPDATA: file('.'), NODE_OPTIONS: '--require=./mock.cjs', GWAI_API_KEY: key },
  });
  assert.equal(activated.status, 0);
  const [gw, ragGw] = [backend, rag].map(p => parseEnv(readFileSync(p, 'utf8')));
  assert.deepEqual([gw.CHAT_PROVIDER, gw.IMAGE_PROVIDER, gw.STT_PROVIDER, gw.TTS_PROVIDER],
    ['gwai', 'gwai', 'gemini', 'gemini']);
  assert.deepEqual([ragGw.RAG_PROVIDER, ragGw.VIDEO_PROVIDER], ['gwai', 'storyboard']);
  assert.ok(![activated.stdout, activated.stderr, ...[backend, rag].map(p => readFileSync(p, 'utf8'))]
    .some(text => text.includes(key)));
});
