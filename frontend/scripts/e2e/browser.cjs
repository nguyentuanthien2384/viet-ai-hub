const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const baseURL = process.env.TEST_BASE_URL;
assert.equal(new URL(baseURL).hostname, '127.0.0.1');
const mods = [
	'chat-bot',
	'rag-chat-bot',
	'code',
	'lang-chain-chat',
	'smart-hr',
	'photo',
	'sketch-to-image',
	'replace-object',
	'text-to-speech',
	'speech-recognition',
	'segment-inpaint',
	'video',
];
async function browse(run, opts = {}) {
	const browser = await chromium.launch({
		executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
		headless: true,
		args: ['--use-fake-device-for-media-stream', '--no-proxy-server'],
	});
	try {
		const ctx = await browser.newContext({
			baseURL,
			locale: 'vi-VN',
			viewport: { width: 1366, height: 850 },
			permissions: ['microphone'],
			...opts,
		});
		await ctx.route('**/*', (route) => {
			const url = new URL(route.request().url());
			return url.origin === baseURL || ['blob:', 'data:'].includes(url.protocol)
				? route.continue()
				: route.abort();
		});
		ctx.setDefaultTimeout(20000);
		ctx.setDefaultNavigationTimeout(45000);
		const page = await ctx.newPage();
		const errors = [];
		page.on('pageerror', (err) => errors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error' && !msg.text().includes('Failed to load resource'))
				errors.push(msg.text().slice(0, 250));
		});
		if (process.env.TEST_USER) {
			await page.goto('/login');
			await page.locator('input[name=username]').waitFor();
			await page.waitForTimeout(400);
			await page.locator('input[name=username]').fill(process.env.TEST_USER);
			await page.locator('input[name=password]').fill(process.env.TEST_PASSWORD);
			await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
			await page.waitForURL(baseURL + '/', { timeout: 25000 });
			await page.getByRole('button', { name: 'Đăng xuất', exact: true }).first().waitFor();
		}
		await run(page, ctx);
		assert.deepEqual(errors, []);
	} finally {
		await browser.close();
	}
}
module.exports = { browse, mods, baseURL };
