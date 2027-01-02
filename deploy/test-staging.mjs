// Run the real CLI in a private copy of deploy/. Never touch a configured staging project.
import assert from 'node:assert/strict';
import { randomBytes, randomInt } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { get } from 'node:http';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { current } from './version.mjs';
import { composeFiles, dockerEnv, releaseImage } from './release.mjs';

const project = 'viet-ai-hub-staging-qa-' + randomBytes(6).toString('hex');
const services = { backend: 'api', 'rag-service': 'rag', frontend: 'ui' };
const gpu = process.argv.includes('--gpu');
const image = (key, tag) => releaseImage(key, tag, gpu);
const prior = process.env.HUB_TEST_PREVIOUS || current;
assert.match(prior, /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/);
const previous = 'v0.0.' + randomInt(1000000, 2000000);
const broken = 'v0.0.' + randomInt(2000000, 3000000);
const env = dockerEnv();
const options = { env, windowsHide: true, encoding: 'utf8' };
const docker = (args, extra) => execFileSync('docker', args, { ...options, ...extra });
const imageId = name => docker(['image', 'inspect', '--format', '{{.Id}}', name]).trim();
for (const key of Object.values(services)) {
    imageId(image(key, current));
    imageId(image(key, prior));
}
for (const args of [['ps', '-aq'], ['volume', 'ls', '-q'], ['network', 'ls', '-q']]) {
    assert.equal(docker([...args, '--filter', 'label=com.docker.compose.project=' + project]).trim(), '',
        'Existing staging resources detected. Run on an isolated Docker engine.');
}
const token = () => randomBytes(32).toString('hex');
const user = 'qa-' + token().slice(0, 12);
const password = token();
const host = 'stage.localhost';
async function ports() {
    const sockets = [createServer(), createServer()];
    try {
        await Promise.all(sockets.map(s => once(s.listen(0, '127.0.0.1'), 'listening')));
        return sockets.map(s => s.address().port);
    } finally {
        for (const s of sockets) s.close();
    }
}
const [httpPort, port] = await ports();
const dir = mkdtempSync(join(import.meta.dirname, '..', '.staging-'));
const file = join(dir, '.env.staging');
const compose = (args, extra) => docker(['compose', '-p', project, '--env-file', file,
    ...composeFiles(gpu, dir), ...args], extra);
const tags = [];
let started = false;
function release(action, tag, expectFailure = false) {
    const result = spawnSync(process.execPath, [join(dir, 'release.mjs'), action, 'staging', tag], options);
    if (expectFailure) {
        assert.equal(result.status, 1);
        assert.ok(result.stderr.includes('Restored previous images ' + current), 'Rollback failed');
    } else {
        if (result.status !== 0) console.error(result.stderr);
        assert.equal(result.status, 0, action);
    }
}

// Connect directly to loopback with the actual SNI, host and Caddy root. No system CA installation.
function call(path, cookie = '', body = '') {
    return new Promise((resolve, reject) => {
        const req = request({ hostname: '127.0.0.1', port, servername: host, path,
            ca: readFileSync(join(dir, 'root.crt')), rejectUnauthorized: true,
            signal: AbortSignal.timeout(10000), method: body ? 'POST' : 'GET',
            headers: { Host: host + ':' + port, cookie,
                ...(body && { 'Content-Type': 'application/x-www-form-urlencoded' }) },
        }, res => {
            let data = '';
            res.setEncoding('utf8');
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, data,
                cookie: (res.headers['set-cookie'] || []).map(c => c.split(';')[0]).join('; ') }));
        });
        req.on('error', reject);
        req.end(body);
    });
}
async function verify(tag) {
    assert.equal(parseEnv(readFileSync(file, 'utf8')).HUB_RELEASE, tag);
    for (const [svc, key] of Object.entries(services)) {
        const cid = compose(['ps', '-q', svc]).trim();
        const info = docker(['inspect', '--format', '{{.Config.Image}} {{.Image}} {{.State.Health.Status}}', cid]);
        assert.equal(info.trim(), [image(key, tag), imageId(image(key, tag)), 'healthy'].join(' '));
    }
    for (let i = 0; ; i++) {
        try {
            compose(['cp', 'proxy:/data/caddy/pki/authorities/local/root.crt', join(dir, 'root.crt')], { stdio: 'pipe' });
            const ready = await call('/api/ready');
            assert.ok(ready.status === 200 && JSON.parse(ready.data).ready === true);
            break;
        } catch (error) {
            if (i === 12) throw error;
            await sleep(1000);
        }
    }
    const [redirect] = await once(get({ host: '127.0.0.1', port: httpPort, path: '/api/ready?probe=1',
        headers: { Host: host + ':' + httpPort }, signal: AbortSignal.timeout(5000) }), 'response');
    redirect.resume();
    assert.equal(redirect.statusCode, 308);
    assert.equal(redirect.headers.location, 'https://' + host + ':' + port + '/api/ready?probe=1');
    const csrf = await call('/api/auth/csrf');
    assert.equal(csrf.status, 200);
    const login = await call('/api/auth/callback/credentials', csrf.cookie, new URLSearchParams({
        username: user, password, csrfToken: JSON.parse(csrf.data).csrfToken, json: 'true',
    }).toString());
    assert.ok(login.status === 200 && login.cookie.includes('session-token'));
    const session = await call('/api/auth/session', login.cookie);
    assert.ok(session.status === 200 && JSON.parse(session.data).user);
    const check = `
        db.getSiblingDB('admin').auth('hub_admin',process.env.MONGO_INITDB_ROOT_PASSWORD);
        for (const name of ['hub_state','hub_catalog','hub_auth'])
            if (db.getSiblingDB(name).schema_migrations.countDocuments() < 1) quit(1);
        if (!db.getSiblingDB('hub_state').probe.findOne({_id:'${user}'})) quit(1);`;
    compose(['exec', '-T', 'mongo', 'mongosh', '--quiet', '--eval', check]);
    console.log('PASS', tag, 'image IDs, HTTPS readiness, authenticated session, migrations and data');
}

try {
    for (const name of ['prepare.mjs', 'version.mjs', 'release.mjs', 'migrations.mjs', 'Caddyfile',
        'init-db.js', 'compose.yaml', 'compose.gpu.yaml']) copyFileSync(join(import.meta.dirname, name), join(dir, name));
    execFileSync(process.execPath, [join(dir, 'prepare.mjs'), host, '--staging'],
        { ...options, env: { ...env, GEMINI_KEY: token(), GWAI_API_KEY: token() } });
    const settings = { ...parseEnv(readFileSync(file, 'utf8')), COMPOSE_PROJECT_NAME: project, HUB_HTTP_PORT: httpPort,
        HUB_HTTPS_PORT: port, RAG_DEVICE: gpu ? 'cuda' : 'cpu', HUB_WARM_MODELS: '0', HUB_RELEASE: previous };
    writeFileSync(file, Object.entries(settings).map(([k, v]) => k + '=' + v + '\n').join(''));
    for (const key of Object.values(services)) {
        for (const tag of [previous, broken]) {
            const name = image(key, tag);
            assert.equal(docker(['image', 'ls', '-q', name]).trim(), '');
            if (tag === broken && key === 'api') {
                // Keep the process alive but fail the real /ready health check.
                docker(['build', '--network=none', '-t', name, '-'], { stdio: 'pipe',
                    input: 'FROM ' + image(key, current) + '\nCMD ["node","-e","setInterval(()=>{},1000)"]\n' });
            } else if (tag === previous && prior === current) {
                docker(['build', '--network=none', '-t', name, '-'], { stdio: 'pipe',
                    input: 'FROM ' + image(key, current) + '\nLABEL hub.test=previous\n' });
            } else {
                docker(['tag', image(key, tag === previous ? prior : current), name]);
            }
            tags.push(name);
        }
    }
    console.log('Testing staging on loopback', port, 'using prior image source', prior);
    started = true;
    compose(['up', '--no-build', '--pull', 'never', '-d', '--wait', '--wait-timeout', '140', 'mongo']);
    release('migrate', previous);
    const seed = `
        db.getSiblingDB('admin').auth('hub_admin',process.env.MONGO_INITDB_ROOT_PASSWORD);
        db.getSiblingDB('hub_state').probe.insertOne({_id:'${user}'});
        db.getSiblingDB('hub_catalog').products.insertOne({sku:'qa',title:'QA',embedding:Array(768).fill(0.01)});`;
    compose(['exec', '-T', 'mongo', 'mongosh', '--quiet', '--eval', seed]);
    compose(['run', '-T', '--rm', '--no-deps', '-e', 'HUB_NEW_PASSWORD', 'account', user],
        { env: { ...env, HUB_NEW_PASSWORD: password }, stdio: 'pipe' });
    release('rollback', previous);
    await verify(previous);
    release('apply', current);
    await verify(current);
    console.log('Testing automatic recovery after failed backend readiness');
    release('rollback', broken, true);
    await verify(current);
    console.log('Testing manual rollback');
    release('rollback', previous);
    await verify(previous);
    console.log('PASS staging upgrade, automatic recovery and manual rollback');
} finally {
    if (started) compose(['down', '--volumes', '--timeout', '8']);
    if (tags.length) docker(['image', 'rm', ...tags]);
    rmSync(dir, { recursive: true, force: true });
}
