import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

process.env.AI_MAX_INFLIGHT = '1';
process.env.HUB_STATE_MONGODB_URI = '';
process.env.HUB_SERVICE_TOKEN = 's'.repeat(48);
process.env.CHAT_PROVIDER = 'openai';
process.env.OPENAI_TOKEN = 'test-only';
const { default: app } = await import('../app.js');

test('overload refuses duplicate work, returns retry delay and recovers when the provider finishes', async (t) => {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const local = globalThis.fetch;
    const headers = { 'X-Hub-Service':process.env.HUB_SERVICE_TOKEN, 'X-Hub-User':'d'.repeat(64),
        'Content-Type':'application/json' };
    const post = () => local(base + '/ai-demos/chat', { method:'POST', headers,
        body:JSON.stringify({questions:[{role:'user',content:'hello'}]}) });
    const started = Promise.withResolvers();
    const permit = Promise.withResolvers();
    let calls = 0;
    t.mock.method(globalThis, 'fetch', async () => {
        calls++;
        started.resolve();
        await permit.promise;
        return Response.json({choices:[{message:{content:'reply'}}]});
    });
    try {
        assert.equal((await local(base + '/ready')).status, 401);
        assert.equal((await local(base + '/ready',{headers})).status, 503);
        const first = post();
        await Promise.race([started.promise,first.then(()=>{throw Error('First request ended early');})]);
        const excess = await post();
        assert.equal(excess.status,503);
        assert.equal((await excess.json()).code,'SERVICE_BUSY');
        assert.ok(Number(excess.headers.get('retry-after')) > 0);
        assert.equal(calls,1);
        permit.resolve();
        assert.equal((await first).status,200);
        assert.equal((await post()).status,200);
        assert.equal(calls,2);
    } finally {
        permit.resolve();
        server.close();
        server.closeAllConnections();
    }
});
