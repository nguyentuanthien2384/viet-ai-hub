// Only the ephemeral services started by run.mjs can be selected. No remote targets.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';

const { MongoClient } = createRequire(new URL('../../../backend/package.json', import.meta.url))(
	'mongodb',
);
const user = { role: 'user', content: 'QA' };
const api = '/api/backend/ai-demos/';
const cookie = (res) =>
	res.headers
		.getSetCookie()
		.map((v) => v.split(';')[0])
		.join('; ');
const stats = (items) => {
	const times = items.map((s) => s.ms).sort((a, b) => a - b);
	const pct = (n) => Math.round(times[Math.ceil(n * times.length) - 1]);
	return {
		count: items.length,
		ok: items.filter((s) => s.ok).length,
		p50: pct(0.5),
		p95: pct(0.95),
		p99: pct(0.99),
		max: pct(1),
		errors: items
			.filter((s) => !s.ok)
			.reduce((o, s) => {
				o[s.status] = (o[s.status] || 0) + 1;
				return o;
			}, {}),
	};
};

async function batch(total, concurrency, task) {
	let next = 0;
	await Promise.all(
		Array.from({ length: concurrency }, async () => {
			while (next < total) await task(next++);
		}),
	);
}

async function login(env, name) {
	const base = env.TEST_BASE_URL;
	const csrf = await fetch(base + '/api/auth/csrf', {
		redirect: 'error',
		signal: AbortSignal.timeout(15000),
	});
	const { csrfToken } = await csrf.json();
	const auth = await fetch(base + '/api/auth/callback/credentials', {
		method: 'POST',
		redirect: 'manual',
		signal: AbortSignal.timeout(30000),
		headers: { cookie: cookie(csrf) },
		body: new URLSearchParams({
			csrfToken,
			username: name,
			password: env.TEST_PASSWORD,
			json: 'true',
			callbackUrl: base,
		}),
	});
	const session = cookie(auth);
	await auth.arrayBuffer();
	if (!session.includes('session-token=')) throw Error('Local fixture login failed');
	return session;
}

function cases(image) {
	const data = Buffer.alloc(16004, 1);
	data.write('RIFF');
	data.writeUInt32LE(data.length - 8, 4);
	data.write('WAVEfmt ', 8);
	const audio = { buffer: { type: 'base64', data: data.toString('base64') } };
	return [
		['chat', 'chat', { questions: [user] }, (d) => d.content === 'QA chat response'],
		[
			'code',
			'chat',
			{ questions: [{ role: 'system', content: 'JavaScript' }, user] },
			(d) => d.content?.includes('+'),
		],
		[
			'session',
			'lang-chain-chat',
			(n) => ({ sessionId: 'qa-' + n, message: user }),
			(d) => d.content?.includes('history size 2'),
		],
		['hr', 'generate-jd', { title: 'Engineer' }, (d) => d.generated_sequences?.length === 2],
		['photo', 'generate-image', { prompt: 'red ball' }, (d) => d.b64_json?.startsWith('iVBOR')],
		[
			'sketch',
			'sketch-to-image',
			{ base64: image, prompt: 'blue ball' },
			(d) => d.image?.startsWith('iVBOR'),
		],
		[
			'replace',
			'replace-object',
			{ base64Original: image, base64Masked: image, prompt: 'red' },
			(d) => d.image?.startsWith('iVBOR'),
		],
		[
			'tts',
			'audio',
			{ question: 'Hello', encoding: 'base64' },
			(d) =>
				d.audio?.type === 'base64' && Buffer.from(d.audio.data, 'base64').length === 96044,
		],
		['stt', 'speech-to-text', audio, (d) => d.text === 'QA transcript'],
		[
			'rag',
			'/api/rag/search',
			[{ role: 'user', parts: [{ text: 'Điện thoại QA Phone 0' }] }],
			(d) => d.parts?.[0].text.includes('4990000'),
		],
		[
			'sam',
			'/api/rag/segment-data',
			{ image, x: 0.5, y: 0.5 },
			(d) => d.mask?.startsWith('iVBOR'),
		],
		[
			'video',
			'/api/rag/video',
			{ prompt: 'test film' },
			(d) =>
				d.provider === 'storyboard' &&
				Buffer.from(d.video, 'base64').toString('ascii', 4, 8) === 'ftyp',
		],
	];
}

export async function runLoad(env, name, python, pids) {
	assert.match(env.TEST_BASE_URL, /^http:\/\/127\.0\.0\.1:\d+$/);
	assert.match(name, /^viet_ai_load_[0-9a-f]{16}$/);
	const db = new MongoClient('mongodb://127.0.0.1:27017', { serverSelectionTimeoutMS: 4000 });
	const small = process.argv.includes('--smoke');
	const stages = small
		? [[12, 4]]
		: [
				[16, 24],
				[64, 96],
				[120, 240],
			];
	if (process.argv.includes('--soak')) stages.splice(0, stages.length, [120, 1200]);
	const sessions = [],
		users = [],
		all = [];
	const image = execFileSync(
		python,
		[
			'-c',
			"import base64,io;from PIL import Image;b=io.BytesIO();Image.new('RGB',(320,240),'red').save(b,'PNG');print(base64.b64encode(b.getvalue()).decode())",
		],
		{ encoding: 'utf8' },
	).trim();
	const tools = cases(image);
	const report = { simulatedProviders: true, mongo: 'local', stages: [], tools: {}, checks: {} };
	const send = async (index, n, override) => {
		const [tool, endpoint, data, valid] = tools[index];
		let path = endpoint.startsWith('/') ? endpoint : api + endpoint;
		let body = override || (typeof data === 'function' ? data(n) : data);
		if (tool === 'photo' && n % 2) {
			path = api + 'generate-image-variation';
			body = { base64: image };
		}
		const start = performance.now();
		let ok = false,
			status = 'network',
			code,
			retry;
		try {
			const r = await fetch(env.TEST_BASE_URL + path, {
				method: 'POST',
				body: JSON.stringify(body),
				redirect: 'error',
				signal: AbortSignal.timeout(30000),
				headers: {
					'content-type': 'application/json',
					cookie: sessions[n % sessions.length],
				},
			});
			status = r.status;
			retry = Number(r.headers.get('retry-after'));
			const result = await r.json();
			code = result.code;
			ok = r.status === 200 && Boolean(valid(result));
			if (status === 200 && !ok) status = 'invalid-output';
		} catch (error) {
			status = error.name;
		}
		return { tool, ok, status, code, retry, ms: performance.now() - start };
	};
	let monitor;
	try {
		await db.connect();
		assert.equal(await db.db(name).collection('products').countDocuments(), 12);
		const ready = await fetch(env.TEST_BASE_URL + '/api/ready', { redirect: 'error' });
		assert.equal(ready.status, 200, 'Service readiness failed');
		assert.deepEqual(await ready.json(), { ready: true });
		const count = stages.at(-1)[0];
		for (let i = 0; i < count; i++) {
			const username = env.TEST_USER + '-' + i;
			copyFileSync(
				join(env.HUB_USERS_DIR, 'user-' + env.TEST_USER + '.json'),
				join(env.HUB_USERS_DIR, 'user-' + username + '.json'),
			);
			users.push(username);
		}
		await batch(count, 3, async (n) => {
			sessions[n] = await login(env, users[n]);
		});
		report.accounts = sessions.length;
		console.log('PASS isolated NextAuth logins', sessions.length);
		monitor = spawn(python, [join(import.meta.dirname, 'load-stats.py'), ...pids.map(String)], {
			stdio: ['pipe', 'pipe', 'inherit'],
			windowsHide: true,
		});
		let measurements = '';
		monitor.stdout.on('data', (chunk) => {
			measurements += chunk;
		});
		for (const [concurrency, perTool] of stages) {
			const start = performance.now(),
				results = [];
			// The video encoder is single-flight. Competing video calls are measured separately.
			await Promise.all([
				batch(11 * perTool, concurrency - 1, async (i) => {
					const t = i % 11;
					results.push(await send(t, Math.floor(i / 11) + t * 7 + all.length));
				}),
				batch(perTool, 1, async (n) => {
					results.push(await send(11, n));
				}),
			]);
			const seconds = (performance.now() - start) / 1000;
			const row = {
				concurrency,
				...stats(results),
				seconds: +seconds.toFixed(2),
				rps: +(results.length / seconds).toFixed(1),
			};
			report.stages.push(row);
			all.push(...results);
			console.log('LOAD', JSON.stringify(row));
		}
		for (const [tool] of tools)
			report.tools[tool] = stats(all.filter((item) => item.tool === tool));
		const burst = await Promise.all(
			Array.from({ length: 24 }, (_, n) => send(11, n, { prompt: 'burst' })),
		);
		report.checks.videoBurst = {
			accepted: burst.filter((r) => r.ok).length,
			busy: burst.filter((r) => r.status === 409 && r.code === 'VIDEO_BUSY' && r.retry > 0)
				.length,
		};
		const conflict = await Promise.all(
			Array.from({ length: 12 }, () => send(2, 0, { sessionId: 'one-owner', message: user })),
		);
		report.checks.sameSession = {
			accepted: conflict.filter((r) => r.ok).length,
			conflicts: conflict.filter((r) => r.status === 409).length,
		};
		// Fill the current bucket for one test account only, then verify isolation and retry headers.
		const { createHash } = await import('node:crypto');
		const owner = createHash('sha256')
			.update('credentials:' + users[0])
			.digest('hex');
		const limits = db.db(name).collection('backend_limits');
		if (Date.now() % 60000 > 57500) await delay(2600);
		const minute = Math.floor(Date.now() / 60000);
		const bucket = { _id: owner + ':' + minute };
		await limits.updateOne(bucket, { $set: { count: 120 } }, { upsert: true });
		const throttled = await send(0, 0);
		report.checks.quota =
			throttled.status === 429 && throttled.retry > 0 && (await send(0, 1)).ok;
		await limits.deleteOne(bucket);
		await delay(150);
		const recovery = await Promise.all(tools.map((_, i) => send(i, 50000 + i)));
		report.checks.recovered = recovery.filter((s) => s.ok).length;
		report.total = stats(all);
		const stopped = once(monitor, 'exit');
		monitor.stdin.end();
		await stopped;
		if (measurements.trim()) report.resources = JSON.parse(measurements);
		console.log('RESULT', JSON.stringify(report));
		if (process.env.HUB_LOAD_REPORT)
			writeFileSync(process.env.HUB_LOAD_REPORT, JSON.stringify(report, null, 2) + '\n', {
				flag: 'wx',
			});
		assert.equal(report.total.ok, all.length, 'Unexpected mixed-load results');
		assert.equal(report.checks.recovered, tools.length);
		assert.ok(report.checks.quota, 'Quota did not isolate accounts');
		assert.deepEqual(report.checks.videoBurst, { accepted: 1, busy: 23 });
		assert.deepEqual(report.checks.sameSession, { accepted: 1, conflicts: 11 });
	} finally {
		monitor?.stdin.end();
		for (const username of users)
			rmSync(join(env.HUB_USERS_DIR, 'user-' + username + '.json'), { force: true });
		// This name was generated for this run only and never comes from a URL or environment variable.
		try {
			await db.db(name).dropDatabase();
		} finally {
			await db.close();
		}
	}
}
