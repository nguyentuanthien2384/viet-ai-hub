import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { reportFailure } from '../frontend/src/server/tracking.mjs';
import { oauthPolicy, verifiedEmail, oauthSessionAllowed } from '../frontend/src/server/oauth.mjs';

const env = {
  OAUTH_ALLOWED_EMAILS: ' a@example.com,PERSON+Team@gmail.com ',
  OAUTH_ALLOWED_DOMAINS: ' Work.Example.Org ',
  GITHUB_ID: 'test', GITHUB_SECRET: 'example',
};

test('allowlist is strict, exact, case insensitive and closed by default', () => {
  assert.equal(oauthPolicy({}).allows('a@example.com'), false);
  for (const domain of ['*', '*.example.com', 'example.com,invalid', '@test.com'])
    assert.equal(oauthPolicy({...env, OAUTH_ALLOWED_DOMAINS:domain}).valid, false);
  for (const s of ['a@example.com','Person+team@gmail.com','user@WORK.example.org'])
    assert.equal(oauthPolicy(env).allows(s), true);
  for (const s of ['b@example.com', 'user@sub.work.example.org', 'a@work.example.org.evil.net',
    'a@fake.net@work.example.org', '@work.example.org', undefined])
    assert.equal(oauthPolicy(env).allows(s), false);
});

test('Google requires verified Gmail or matching Workspace domain', async () => {
  const google = {provider:'google'};
  const profile = {email:'user@work.example.org', hd:'work.example.org', email_verified:true};
  assert.equal(await verifiedEmail(google, profile), profile.email);
  assert.equal(await verifiedEmail(google, {email:'A@gmail.com',email_verified:true}), 'a@gmail.com');
  for (const changes of [{hd:undefined},{hd:'fake.org'},{email_verified:'true'}, {email_verified:false}])
    assert.equal(await verifiedEmail(google, {...profile, ...changes}), '');
  assert.equal(await verifiedEmail({provider:'other'},profile), '');
});

test('GitHub needs a verified primary address from the authenticated emails API', async () => {
  const github = {provider:'github',access_token:'fixture'};
  const row = {primary:true,verified:true,email:'a@example.com'};
  const lookup = async (url,opts) => {
    assert.equal(url,'https://api.github.com/user/emails');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers.Authorization,'Bearer fixture');
    return Response.json([row]);
  };
  assert.equal(await verifiedEmail(github, {}, lookup), row.email);
  for (const fetcher of [async()=>Response.json([{...row,verified:false},{...row,primary:false}]),
    async()=>Response.json([row],{status:403}), async()=>Response.json({}), async()=>{throw Error();}])
    assert.equal(await verifiedEmail(github, row, fetcher), '');
});

test('OAuth sessions must be verified and remain authorized', () => {
  const token = {hubUser:'github:42',email:'a@example.com',hubVerified:true};
  assert.ok(oauthSessionAllowed(token,env));
  assert.equal(oauthSessionAllowed({...token,hubVerified:undefined},env),false);
  assert.equal(oauthSessionAllowed(token,{...env,GITHUB_ID:''}),false);
  assert.equal(oauthSessionAllowed(token,{...env,OAUTH_ALLOWED_EMAILS:''}),false);
});

test('tracking is opt-in, sends fixed fields and limits repeated reports', async () => {
  const calls=[];
  const send=async(url,options)=>{calls.push({url,options});return Response.json({});};
  const id=randomUUID();
  const dsn='https://exampleKey@errors.example.org/12';
  const route='/api/rag/search';
  await reportFailure(route,502,id,'',send);
  await reportFailure(route,200,id,dsn,send);
  await reportFailure(route,502,id,dsn,send);
  await reportFailure(route,502,id,dsn,send);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://errors.example.org/api/12/envelope/');
  const event=JSON.parse(calls[0].options.body.split('\n')[2]);
  assert.deepEqual(event.extra,{requestId:id});
  assert.deepEqual(event.tags,{route,status:'502'});
  assert.ok(!calls[0].options.body.includes('exampleKey'));
});
