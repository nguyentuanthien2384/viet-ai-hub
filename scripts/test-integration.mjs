// Run against all three local services. Only invalid inputs go to billable endpoints.
import assert from 'node:assert/strict';
import test from 'node:test';

const base = process.env.TEST_BASE_URL || 'http://localhost:3000';
const modules = [
  'chat-bot',
  'rag-chat-bot',
  'lang-chain-chat',
  'code',
  'smart-hr',
  'photo',
  'sketch-to-image',
  'replace-object',
  'segment-inpaint',
  'text-to-speech',
  'speech-recognition',
  'video',
];
const invalidRequests = {
  chat: { questions: [] },
  'lang-chain-chat': { sessionId: 'qa' },
  'generate-jd': { title: '' },
  'generate-image': { prompt: ' ' },
  'generate-image-variation': { base64: '' },
  'sketch-to-image': { base64: '' },
  'replace-object': { base64Original: '' },
  audio: { question: '' },
  'speech-to-text': { buffer: [] },
};

async function request(path, status, body, cookie) {
  const response = await fetch(new URL(path, base), {
    redirect: 'manual',
    signal: AbortSignal.timeout(60000),
    ...(body !== undefined && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    }),
  });
  assert.equal(response.status, status, `${path} returned ${response.status} (expected ${status})`);
  return response;
}

for (const service of ['backend', 'rag']) {
  test(`Next.js proxies the ${service} health check`, async () => {
    const response = await request(`/api/${service}/health`, 200);
    const health = await response.json();
    assert.equal(health.service, service);
    assert.equal(health.status, 'ok');
    assert.ok(Array.isArray(health.missing));
    assert.equal(health.configured, health.missing.length === 0);
    if (service === 'backend') {
      for (const name of Object.keys(invalidRequests)) {
        assert.ok(health.capabilities.includes(name), `Missing capability ${name}`);
      }
    } else {
      assert.equal(typeof health.initialized, 'boolean');
    }
    if (!health.configured) console.warn(`${service} missing: ${health.missing.join(', ')}`);
  });
}

const postCases = [
  ...Object.entries(invalidRequests).map(([name, body]) => [`/api/backend/ai-demos/${name}`, body, 400]),
  ['/api/rag/search', [], 400],
  ['/api/rag/segment-data', {}, 400],
  ['/api/rag/video', { prompt: '' }, 400],
];
// Public requests stop before reaching the providers, including when input is invalid.
for (const [path, body] of postCases) {
  const status = 401;
  test(`POST ${path} returns a JSON error with status ${status}`, async () => {
    const response = await request(path, status, body);
    const data = await response.json();
    assert.equal(typeof data.error, 'string');
    assert.ok(data.error.trim());
  });
}

for (const [lang, prefix] of [
  ['vi', ''],
  ['en', '/en'],
]) {
  const links = modules.map((id) => `${prefix}/ai/chat/${id}`);
  const dashboards = [prefix || '/', `${prefix}/ai/dashboard`];
  for (const path of [...dashboards, ...links]) {
    test(`GET ${path} serves the ${lang} app without redirecting`, async () => {
      const response = await request(path, 200);
      const html = await response.text();
      assert.match(html, new RegExp(`<html[^>]* lang="${lang}"`));
      assert.ok(html.includes('data-component-name="App"'));
      // The microphone component is loaded in the browser with ssr: false.
      if (!path.endsWith('/speech-recognition')) {
        assert.ok(html.includes('data-component-name="PageWrapper"'));
      }
      if (dashboards.includes(path)) {
        for (const link of links) {
          assert.ok(html.includes(`href="${link}"`), `Missing dashboard link ${link}`);
        }
      }
    });
  }
}

// Optional: validate the same invalid payloads through a signed-in session.
if (process.env.TEST_USER && process.env.TEST_PASSWORD) {
  test('sign in and verify all authenticated validation responses', async (t) => {
    assert.ok(
      ['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname),
      'Local test server only',
    );
    const csrf = await request('/api/auth/csrf', 200);
    const cookieHeader = (res) =>
      res.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ');
    const { csrfToken } = await csrf.json();
    const login = await fetch(new URL('/api/auth/callback/credentials', base), {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
      headers: { cookie: cookieHeader(csrf) },
      body: new URLSearchParams({
        csrfToken,
        username: process.env.TEST_USER,
        password: process.env.TEST_PASSWORD,
        json: 'true',
        callbackUrl: base,
      }),
    });
    assert.equal(login.status, 200);
    const cookie = cookieHeader(login);
    assert.ok(cookie.includes('session-token'), 'Expected authenticated session');
    for (const [path, body, status] of postCases) {
      await t.test(`Authenticated POST ${path} returns JSON 400`, async () => {
        const response = await request(path, status, body, cookie);
        const { error } = await response.json();
        assert.ok(typeof error === 'string' && error.trim());
      });
    }
  });
}
