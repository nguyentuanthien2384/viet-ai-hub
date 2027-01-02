import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { composeFiles, dockerEnv, plan, runPlan } from '../deploy/release.mjs';
import { current, versionTag } from '../deploy/version.mjs';
import { migrations } from '../deploy/migrations.mjs';

test('Docker CLI can discover Compose without inheriting app credentials or overrides', () => {
    assert.deepEqual(dockerEnv({ ProgramFiles: 'windows', Path: 'bin', COMPOSE_FILE: 'other',
        HUB_RELEASE: 'prod', GEMINI_KEY: 'private', HUB_SERVICE_TOKEN: 'private' }),
        { ProgramFiles: 'windows', Path: 'bin' });
});

test('staging setup isolates its file, ports and service secrets and refuses overwrites', t => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-stage-'));
    const scripts = ['prepare.mjs', 'version.mjs'];
    t.after(() => {
        for (const file of [...scripts, '.env', '.env.staging']) {
            const path = join(dir, file);
            if (existsSync(path)) unlinkSync(path);
        }
        rmdirSync(dir);
    });
    for (const file of scripts) copyFileSync(join('deploy', file), join(dir, file));
    const env = { ...process.env, GEMINI_KEY: randomBytes(16).toString('hex'), GWAI_API_KEY: randomBytes(16).toString('hex') };
    const run = (...args) => execFileSync(process.execPath, ['prepare.mjs', ...args],
        { cwd: dir, env, stdio: 'pipe', windowsHide: true });
    run('stage.localhost', '--staging');
    assert.ok(!existsSync(join(dir, '.env')));
    const stage = parseEnv(readFileSync(join(dir, '.env.staging'), 'utf8'));
    assert.equal(stage.HUB_RELEASE, current);
    assert.equal(plan('apply', 'staging', current, stage).project, 'viet-ai-hub-staging');
    assert.throws(() => run('stage.localhost', '--staging'));
    assert.throws(() => run('stage.localhost'));
    run('hub.example.org');
    const production = parseEnv(readFileSync(join(dir, '.env'), 'utf8'));
    for (const key of ['MONGO_APP_PASSWORD','HUB_SERVICE_TOKEN','NEXTAUTH_SECRET'])
        assert.notEqual(stage[key], production[key]);
});

test('release plans keep staging private, reject malformed tags and never rebuild on rollback', () => {
    const staging = { COMPOSE_PROJECT_NAME: 'viet-ai-hub-staging', HUB_BIND: '127.0.0.1',
        HUB_HTTPS_PORT: '8443', HUB_HTTP_PORT: '8080' };
    const stage = plan('apply', 'staging', current, staging);
    assert.equal(stage.project, 'viet-ai-hub-staging');
    assert.deepEqual(stage.commands.map(c => c[0]), ['config', 'exec', 'up']);
    assert.throws(() => plan('apply', 'staging', current, {}));
    assert.doesNotThrow(() => plan('apply', 'staging', current, { ...staging, HUB_HTTP_PORT: '18080' }));
    for (const port of ['0', '443', '8443', '65536', '80:8080', '08080', '']) {
        assert.throws(() => plan('apply', 'staging', current, { ...staging, HUB_HTTP_PORT: port }));
    }
    assert.throws(() => plan('apply', 'staging', current, { ...staging, HUB_BIND: '0.0.0.0' }));
    assert.throws(() => plan('apply', 'staging', current, { ...staging, COMPOSE_PROJECT_NAME: 'viet-ai-hub' }));
    assert.throws(() => plan('apply', 'prod', current, {}));
    assert.throws(() => plan('apply', 'production', 'v0.0.0', {}));
    for (const tag of ['latest', 'v1', 'v1.00.2', 'v1.0.0\ncommand', '1.0.0']) {
        assert.equal(versionTag.test(tag), false);
        assert.throws(() => plan('rollback', 'production', tag, {}));
    }
    const { commands } = plan('rollback', 'production', 'v1.0.0', {});
    assert.deepEqual(commands.map(c => c[0]), ['config', 'up']);
    assert.ok(commands[1].includes('--no-build') && commands[1].includes('--wait'));
});

test('GPU release and rollback select the CUDA overlay only for the RAG image', () => {
    for (const [action, tag] of [['apply', current], ['rollback', 'v1.1.0']]) {
        const cpu = plan(action, 'production', tag, {});
        const cuda = plan(action, 'production', tag, { RAG_DEVICE: 'cuda' });
        assert.deepEqual(cpu.images, ['viet-hub-api:' + tag, 'viet-hub-rag:' + tag, 'viet-hub-ui:' + tag]);
        assert.deepEqual(cuda.images, [cpu.images[0], cpu.images[1] + '-gpu', cpu.images[2]]);
        assert.equal(composeFiles(cpu.gpu).length, 2);
        assert.ok(composeFiles(cuda.gpu).at(-1).endsWith('compose.gpu.yaml'));
    }
    assert.deepEqual(plan('migrate', 'production', undefined, { RAG_DEVICE: 'cuda' }).images, []);
    assert.throws(() => plan('apply', 'production', current, { RAG_DEVICE: 'gpu' }), /RAG_DEVICE/);
});

test('migrations have unique versions and avoid orphaning GridFS chunks with a TTL', () => {
    assert.equal(new Set(migrations.map(m => m.version)).size, migrations.length);
    for (const { indexes } of migrations) {
        for (const [name, , options] of indexes) {
            if (name === 'media.files') assert.equal(options?.expireAfterSeconds, undefined);
        }
    }
});

test('a failed health check restores previous images without rerunning migrations', () => {
    const { commands } = plan('apply', 'production', current, {});
    const calls = [];
    const previous = 'v1.1.0';
    assert.throws(() => runPlan(commands, current, previous, ([action], tag) => {
        calls.push([action, tag]);
        return action !== 'up' || tag === previous;
    }), /Restored previous images/);
    assert.deepEqual(calls, [['config', current], ['exec', current], ['up', current], ['up', previous]]);
    assert.throws(() => runPlan(commands, current, previous, ([action]) => action !== 'exec'), /failed at exec/);
    assert.throws(() => runPlan(commands, current, previous, ([action]) => action !== 'up'), /both failed/);
});
