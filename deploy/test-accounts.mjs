// Runs only against the two disposable users from test-docker.mjs.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const { TEST_BASE_URL: base, TEST_USER: user, TEST_PASSWORD: password,
  TEST_ADMIN: admin, TEST_ADMIN_PASSWORD: adminPassword } = process.env;
assert.match(base, /^https:\/\/localhost:\d+$/);
assert.match(user, /^qa-[a-f0-9]{12}$/);
const id = 'credentials:' + user;
const cookies = res => res.headers.getSetCookie().map(row => row.split(';')[0]).join('; ');
async function login(username, pass, expected=true) {
  const csrf = await fetch(base+'/api/auth/csrf');
  const res = await fetch(base+'/api/auth/callback/credentials', {
    method:'POST', redirect:'manual', headers:{cookie:cookies(csrf)},
    body: new URLSearchParams({username, password:pass, csrfToken:(await csrf.json()).csrfToken, json:'true'}),
  });
  assert.equal(cookies(res).includes('session-token'),expected,'login state');
  return cookies(res);
}
async function read(path, cookie, status=200) {
  const res=await fetch(base+path,{headers:{cookie}});
  assert.equal(res.status,status,path);
  return res.json();
}
async function update(cookie, action, fields={}, status=200, origin=base) {
  const res=await fetch(base+'/api/account',{method:'POST',headers:{cookie,origin,'Content-Type':'application/json'},
    body:JSON.stringify({id,action,...fields})});
  assert.equal(res.status,status,action);
}
if(process.argv[2]==='before') {
  for(let i=0;i<5;i++) await login(user,randomUUID(),false);
} else {
  await login(user,password,false); // Restart did not reset the five failed attempts.
  const owner=await login(admin,adminPassword);
  const list=await read('/api/account',owner);
  assert.equal(list.admin,true);
  assert.ok(list.accounts.some(a=>a.id===id && !a.admin));
  assert.doesNotMatch(JSON.stringify(list),/hash|password|salt/i);
  await update(owner,'unlock',{},403,'https://invalid.example');
  await update(owner,'unlock');
  const client=await login(user,password);
  assert.deepEqual((await read('/api/account',client)).accounts,[]);
  await update(client,'lock',{},403);
  await read('/api/account/metrics',client,403);
  assert.ok((await read('/api/account/metrics',owner)).backend['/health']);
  for (const service of ['backend','rag']) {
    const path='/api/'+service+'/health?details=1';
    assert.deepEqual(await read(path,''),{status:'ok',service});
    const limited=await read(path,client);
    assert.deepEqual(Object.keys(limited).sort(),['configured','features','service','status']);
    assert.equal(limited.configured,true);
    assert.deepEqual(limited.features, service === 'backend'
      ? { chat: true, image: true, tts: true, stt: true, seed: false }
      : { search: true, video: true, segment: true, narration: true, seed: false });
    assert.deepEqual((await read(path,owner)).missing,[]);
  }
  await update(owner,'lock');
  await read('/api/account',client,403);
  assert.equal((await read('/api/auth/session',client)).user,undefined);
  await login(user,password,false);
  await update(owner,'unlock');
  await read('/api/account',client,403);
  const next=await login(user,password);
  await update(owner,'revoke');
  assert.equal((await fetch(base+'/api/backend/ai-demos/chat',{method:'POST',
    headers:{cookie:next,'Content-Type':'application/json'},body:'{}'})).status,401);
  const change=await login(user,password);
  const changed=randomUUID();
  await update(change,'change',{current:'invalid',password:changed},403);
  await update(change,'change',{current:password,password:changed});
  await read('/api/account',change,403);
  await login(user,password,false);
  const reset=await login(user,changed);
  await update(owner,'reset',{password});
  await read('/api/account',reset,403);
  await login(user,changed,false);
  await login(user,password);
  console.log('PASS persistent lockout, roles, origin, health, metrics, revocation and passwords');
}
