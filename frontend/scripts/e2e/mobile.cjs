const { browse, mods } = require('./browser.cjs');
const assert = require('node:assert/strict');
browse(
	async (page) => {
		for (const path of ['/', '/ai/dashboard', ...mods.map((id) => '/ai/chat/' + id)]) {
			await page.goto(path);
			await page.locator('main').first().waitFor();
			await page.getByRole('button', { name: 'Đăng xuất', exact: true }).first().waitFor();
			await page.waitForTimeout(400);
			assert.equal(
				await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
				true,
				path,
			);
			if (path.endsWith('speech-recognition')) {
				const start = page.getByRole('button', { name: 'Bắt đầu ghi âm' });
				await start.click();
				await page
					.getByText(/Không thể truy cập micro/)
					.first()
					.waitFor();
				await start.waitFor();
				console.log('PASS microphone denied');
			}
			console.log('PASS mobile', path);
		}
	},
	{ permissions: [], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
).catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
