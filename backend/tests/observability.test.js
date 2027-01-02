import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import app from '../app.js';

test('request logs correlate trusted requests and omit raw headers, paths and payloads', async t => {
    const secret = randomUUID();
    process.env.HUB_SERVICE_TOKEN = secret;
    process.env.HUB_STATE_MONGODB_URI = '';
    process.env.AI_REQUESTS_PER_MINUTE = '1';
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const log = t.mock.method(console, 'log', () => {});
    const id = randomUUID();
    const headers = { 'X-Hub-Service':secret, 'X-Request-ID':id, 'X-Hub-User':'e'.repeat(64),
        'Content-Type':'application/json', Authorization:'Bearer private' };
    const res = await fetch(base+'/private?key=private',{headers:{'X-Request-ID':'private'}});
    assert.notEqual(res.headers.get('x-request-id'),'private');
    for (const status of [400, 429]) {
        const response = await fetch(base+'/ai-demos/chat?key=private',
            {method:'POST',headers,body:JSON.stringify({text:'private'})});
        assert.equal(response.status, status);
        assert.equal(response.headers.get('x-request-id'), id);
    }
    const data = await (await fetch(base+'/metrics',{headers})).json();
    const logs = log.mock.calls.map(call => JSON.parse(call.arguments[0]));
    assert.equal(logs[0].route,'unmatched');
    assert.equal(logs[1].requestId, id);
    assert.equal(logs[2].outcome,'quota');
    assert.equal(Object.values(data).reduce((n,r) => n+r.quota,0),1);
    for (const value of ['private',secret,headers['X-Hub-User']])
        assert.equal(JSON.stringify(logs).includes(value), false);
});
