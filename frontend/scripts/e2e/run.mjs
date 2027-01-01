import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, existsSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const node = process.execPath;
const python = resolve(
	'rag-service/.venv',
	process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
);
if (!existsSync(python) || !existsSync('frontend/.next/standalone/server.js')) {
	throw Error('Set up rag-service/.venv and run npm --prefix frontend run build first.');
}

const host = '127.0.0.1';
const tests = import.meta.dirname;
const live = process.argv.includes('--live');
const local = process.argv.includes('--local');
const real = live || local;
const load = process.argv.includes('--load');
if (load && real) throw Error('The load suite is isolated from all paid endpoints.');
const gatewayMock = !real && (load || process.argv.includes('--mock-gwai'));
const claudeMock = gatewayMock || (!real && process.argv.includes('--mock-claude'));
const random = () => randomBytes(32).toString('hex');
const users = mkdtempSync(join(tmpdir(), 'viet-ai-e2e-'));
const stateName = 'viet_ai_load_' + random().slice(0, 16);
const env = {
	...process.env,
	HUB_USERS_DIR: users,
	E2E_GATEWAY_MOCK: gatewayMock ? '1' : '0',
	...(real
		? {}
		: {
				HUB_STATE_MONGODB_URI: '',
				OPENAI_TTS_MODEL: 'tts-1',
				CHAT_PROVIDER: 'openai',
				TTS_PROVIDER: 'openai',
				STT_PROVIDER: 'openai',
				RAG_ROUTER: 'openai',
				GEMINI_KEY: '',
			}),
	HUB_SERVICE_TOKEN: random(),
	NEXTAUTH_SECRET: random(),
	TEST_USER: 'e2e-' + random().slice(0, 16),
	TEST_PASSWORD: random(),
	NEXT_TELEMETRY_DISABLED: '1',
	PYTHONUTF8: '1',
	AI_REQUESTS_PER_MINUTE: '30',
	HOSTNAME: host,
	HOST: host,
	OMP_NUM_THREADS: '4',
	GITHUB_ID: '',
	GOOGLE_CLIENT_ID: '',
};
const serverKeys = {};
for (const name of [
	'GWAI_API_KEY',
	'ANTHROPIC_API_KEY',
	'OPENAI_TOKEN',
	'OPEN_AI_KEY',
	'GEMINI_KEY',
	'MONGODB_URI',
	'HUB_STATE_MONGODB_URI',
]) {
	if (real && name in env) serverKeys[name] = env[name];
	delete env[name];
}
if (!real) {
	Object.assign(serverKeys, {
		HUB_STATE_MONGODB_URI: '',
		GEMINI_KEY: '',
		ANTHROPIC_API_KEY: '',
		GWAI_API_KEY: '',
		RAG_PROVIDER: 'gemini',
		VIDEO_PROVIDER: 'gemini',
		IMAGE_PROVIDER: 'openai',
	});
}
const children = new Set();
const portNumbers = new Set();
async function port() {
	const server = createServer().listen(0, host);
	await once(server, 'listening');
	const value = server.address().port;
	await new Promise((resolve) => server.close(resolve));
	if (portNumbers.has(value)) return port();
	portNumbers.add(value);
	return value;
}
function start(command, args, cwd, port) {
	const child = spawn(command, args, {
		cwd,
		env: { ...env, ...(cwd !== 'frontend' && serverKeys), PORT: String(port) },
		stdio: ['pipe', 'inherit', 'inherit'],
		windowsHide: true,
	});
	children.add(child);
	return child;
}
async function ready(url) {
	for (let i = 0; i < (real || load ? 900 : 100); i++) {
		if ([...children].some((c) => c.exitCode !== null))
			throw Error('A local test service stopped');
		try {
			const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(3000) });
			if (r.ok && (real || (await r.json()).configured === (env.E2E_MODE === 'mock'))) return;
		} catch {}
		await delay(200);
	}
	throw Error(`Timed out waiting for ${url}`);
}
function stop() {
	for (const child of children) {
		child.stdin.end();
		if (child.exitCode === null) child.kill();
	}
	children.clear();
}
process.once('exit', () => {
	stop();
	rmSync(join(users, `user-${env.TEST_USER}.json`), { force: true });
	rmdirSync(users);
});
process.once('SIGINT', () => process.exit(130));
process.once('SIGTERM', () => process.exit(143));
execFileSync(node, ['scripts/add-user.mjs', env.TEST_USER], {
	env: { ...env, HUB_NEW_PASSWORD: env.TEST_PASSWORD },
});
if (claudeMock)
	Object.assign(serverKeys, {
		CHAT_PROVIDER: gatewayMock ? 'gwai' : 'anthropic',
		IMAGE_PROVIDER: gatewayMock ? 'gwai' : 'openai',
		RAG_PROVIDER: gatewayMock ? 'gwai' : 'anthropic',
		RAG_ROUTER: 'local',
		ANTHROPIC_API_KEY: gatewayMock ? '' : 'test-only',
		GWAI_API_KEY: gatewayMock ? 'test-only' : '',
		GEMINI_KEY: 'test-only',
	});
if (load) {
	Object.assign(serverKeys, {
		HUB_STATE_MONGODB_URI: 'mongodb://127.0.0.1:27017/' + stateName,
		MONGODB_URI: 'mongodb://127.0.0.1:27017',
		DB_NAME: stateName,
		DB_COLLECTION: 'products',
		VECTOR_SEARCH_MODE: 'local',
		VIDEO_PROVIDER: 'storyboard',
		TTS_PROVIDER: 'gemini',
		STT_PROVIDER: 'gemini',
		AI_REQUESTS_PER_MINUTE: '120',
		HUB_LOAD_FIXTURES: '1',
		HF_HUB_OFFLINE: '1',
	});
}
for (const mode of real ? [live ? 'live' : 'local'] : claudeMock ? ['mock'] : ['missing', 'mock']) {
	console.log(`Testing local services (${mode})`);
	const ui = await port(),
		api = await port(),
		rag = await port();
	const url = (p) => `http://${host}:${p}`;
	Object.assign(env, {
		TEST_BASE_URL: url(ui),
		NEXTAUTH_URL: url(ui),
		BACKEND_URL: url(api),
		RAG_URL: url(rag),
		E2E_MODE: mode,
	});
	start(node, real ? ['app.js'] : [join(tests, 'mock-api.mjs')], 'backend', api);
	const ragScript = real ? 'real-rag.py' : 'mock-rag.py';
	start(python, [join(tests, load ? 'load-rag.py' : ragScript)], 'rag-service', rag);
	start(node, ['scripts/start.mjs'], 'frontend', ui);
	try {
		await Promise.all(
			['backend', 'rag'].map((service) => ready(`${url(ui)}/api/${service}/health`)),
		);
		if (process.argv.includes('--verify')) {
			const response = await fetch(url(ui) + '/api/ready', {
				signal: AbortSignal.timeout(10000),
			});
			if (!response.ok || !(await response.json()).ready) throw Error('Readiness failed');
			console.log('PASS standalone frontend, Express, Waitress and MongoDB readiness');
		}
		if (load) {
			const { runLoad } = await import('./load.mjs');
			await runLoad(
				env,
				stateName,
				python,
				[...children].map((child) => child.pid),
			);
			continue;
		}
		if (mode === 'mock' || real)
			execFileSync(node, ['--test', 'scripts/test-integration.mjs'], {
				env,
				stdio: 'inherit',
			});
		if (real) {
			// Use the same database as Flask when the URI comes from a vault.
			// The browser process must not inherit any database credentials.
			const vectors = spawnSync(python, ['check_vectors.py'], {
				cwd: 'rag-service',
				stdio: ['ignore', 'pipe', 'ignore'],
				encoding: 'utf8',
				timeout: 260000,
				env: {
					...env,
					...('MONGODB_URI' in serverKeys && { MONGODB_URI: serverKeys.MONGODB_URI }),
				},
			});
			for (const line of (vectors.stdout || '').split('\n'))
				if (/^(PASS|BLOCKED|FAIL) /.test(line)) console.log(line.trimEnd());
			if (vectors.status === 0) console.log('PASS MongoDB and real embedding');
			else {
				console.error('FAIL MongoDB and real embedding');
				process.exitCode = 1;
			}
			const report = spawnSync(node, [join(tests, 'live.cjs')], {
				env,
				stdio: 'inherit',
				timeout: 1800000,
			});
			if (report.error) throw report.error;
			if (report.status !== 0) process.exitCode = report.status || 1;
			continue;
		}
		for (const script of mode === 'mock'
			? ['auth-ui', 'flows', 'behavior', 'mobile']
			: ['flows']) {
			execFileSync(node, [join(tests, script + '.cjs')], {
				env,
				stdio: 'inherit',
				timeout: 180000,
			});
		}
	} finally {
		stop();
	}
}
