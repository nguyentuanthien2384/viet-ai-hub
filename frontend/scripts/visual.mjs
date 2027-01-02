import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import axe from 'axe-core';

const host = '127.0.0.1';
const socket = createServer().listen(0, host);
await once(socket, 'listening');
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const origin = 'http://' + host + ':' + port;
const server = spawn(process.execPath, ['.next/standalone/server.js'], {
	windowsHide: true,
	stdio: 'inherit',
	env: {
		...process.env,
		HOSTNAME: host,
		PORT: String(port),
		NEXTAUTH_URL: origin,
		NEXTAUTH_SECRET: randomUUID(),
		GOOGLE_CLIENT_ID: '',
		GITHUB_ID: '',
		HUB_AUTH_MONGODB_URI: '',
	},
});
let browser;
try {
	for (let i = 0; ; i++) {
		if (i > 100 || server.exitCode !== null) throw Error('Standalone server failed to start');
		if (
			await fetch(origin + '/api/auth/providers')
				.then((r) => r.ok)
				.catch(() => false)
		)
			break;
		await sleep(200);
	}
	browser = await chromium.launch({
		executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
		args: ['--font-render-hinting=none'],
	});
	const errors = [];
	let previousNonce;
	for (const [name, width, colorScheme] of [
		['desktop', 1280, 'light'],
		['mobile', 320, 'dark'],
	]) {
		const page = await browser.newPage({
			viewport: { width, height: 750 },
			colorScheme,
			reducedMotion: 'reduce',
		});
		await page.route('**/*', (route) =>
			new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
		);
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error' && /content security policy/i.test(msg.text()))
				errors.push(msg.text());
		});
		const response = await page.goto(origin + '/en/login');
		const policy = response.headers()['content-security-policy'];
		assert.match(policy, /object-src 'none'/);
		const nonce = policy.match(/'nonce-([^']+)'/)?.[1];
		assert.ok(nonce && nonce !== previousNonce);
		previousNonce = nonce;
		await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
		await page.waitForLoadState('networkidle');
		await page.evaluate(() => document.fonts.ready);
		assert.equal(
			await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
			false,
		);
		await page.evaluate(axe.source);
		const violations = await page.evaluate(async () =>
			(await window.axe.run(document.querySelector('form'))).violations
				.filter((v) => ['serious', 'critical'].includes(v.impact))
				.map((v) => [v.id, v.nodes.map((n) => n.target)]),
		);
		assert.deepEqual(violations, []);
		const actual = await page
			.locator('form')
			.screenshot({ animations: 'disabled', caret: 'hide' });
		const path = 'tests/visual/login-' + name + '.png';
		if (process.argv.includes('--update')) writeFileSync(path, actual);
		else {
			const a = PNG.sync.read(actual);
			const b = PNG.sync.read(readFileSync(path));
			const sameSize = a.width === b.width && a.height === b.height;
			const diff = new PNG({ width: a.width, height: a.height });
			const changed = sameSize
				? pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.18 })
				: Infinity;
			if (changed > a.width * a.height * 0.005) {
				writeFileSync('.next/' + name + '-actual.png', actual);
				if (sameSize) writeFileSync('.next/' + name + '-diff.png', PNG.sync.write(diff));
				throw Error(
					'Visual regression on ' + name + ' (' + changed + ' pixels). See .next/',
				);
			}
			console.log('PASS login ' + name + ', changed pixels: ' + changed);
		}
		await page.close();
	}
	assert.deepEqual(errors, []);
} finally {
	await browser?.close();
	server.kill();
}
