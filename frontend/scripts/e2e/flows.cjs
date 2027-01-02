const { browse, mods } = require('./browser.cjs');
const assert = require('node:assert/strict');
const studio = require('./studio.cjs');
const mock = process.env.E2E_MODE === 'mock';
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const endpoints = [
	'chat',
	'search',
	'chat',
	'lang-chain-chat',
	'generate-jd',
	'generate-image',
	'sketch-to-image',
	'replace-object',
	'audio',
	'speech-to-text',
];
browse(async (p) => {
	let pass = 0;
	const btn = (name) => p.getByRole('button', { name, exact: true }).first();
	const input = () => p.locator('main input:not([type=range]):visible').first();
	const submit = async (endpoint) => {
		// A library request may still be restoring the thread when the form appears.
		await input()
			.locator('xpath=ancestor::form[1]')
			.locator('button[type=submit]:enabled')
			.waitFor();
		await act(endpoint, () => input().press('Enter'));
	};
	const act = async (endpoint, fn) => {
		const suffix =
			endpoint === 'search' ? '/api/rag/search' : '/api/backend/ai-demos/' + endpoint;
		const [response] = await Promise.all([
			p.waitForResponse((r) => r.url().endsWith(suffix) && r.request().method() === 'POST', {
				timeout: 8500,
			}),
			fn(),
		]);

		assert.equal(response.status(), mock ? 200 : 503);
		if (!mock) {
			const alert = p.locator('main [role=alert]').first();
			await alert.waitFor({ state: 'visible' });
			assert.match(await alert.innerText(), /chưa được cấu hình/);
		} else {
			const data = await response.json();
			if (endpoint === 'generate-jd') {
				await p.getByText('QA test A', { exact: true }).waitFor();
				await btn('2').click();
				await p.getByText('QA test B', { exact: true }).waitFor();
			} else if (
				[
					'generate-image',
					'generate-image-variation',
					'sketch-to-image',
					'replace-object',
				].includes(endpoint)
			) {
				const img = p.locator('main img[src^="data:image"]').last();
				await img.waitFor({ state: 'visible' });
				await p.waitForFunction(() =>
					Array.from(document.querySelectorAll('main img[src^="data:image"]')).some(
						(i) => i.naturalWidth > 0,
					),
				);
			} else if (endpoint === 'audio') {
				await p
					.locator('main:visible')
					.first()
					.getByText('0:00', { exact: true })
					.first()
					.waitFor({ state: 'visible' });
				await p.waitForFunction(() =>
					/0:[0-9][1-9]/.test(document.querySelector('main').innerText),
				);
			} else {
				const txt = data.text || data.content || data.parts?.[0]?.text;
				assert.ok(txt);
				await p
					.locator('main:visible')
					.first()
					.getByText(txt, { exact: false })
					.last()
					.waitFor({ state: 'visible' });
			}
		}
	};
	async function check(name, fn) {
		try {
			await fn();
			console.log('PASS', name);
			pass++;
		} catch (e) {
			process.exitCode = 1;
			console.error(
				'FAIL',
				name,
				e.message.slice(0, 350),
				await p
					.locator('main:visible')
					.first()
					.innerText({ timeout: 1000 })
					.then(
						(v) => v.slice(-210),
						() => '',
					),
			);
		}
	}
	await p.goto('/');
	await p
		.getByText(mock ? 'Đã cấu hình' : 'Cần cấu hình', { exact: true })
		.first()
		.waitFor();
	await check('quick-prompt', async () => {
		await input().fill('QA hỏi nhanh');
		await act('chat', () => btn('Bắt đầu chat').click());
		assert.equal(new URL(p.url()).pathname, '/ai/chat/chat-bot');
		assert.equal(new URL(p.url()).search, '');
		await btn('Cuộc trò chuyện mới').click();
		assert.ok(!(await p.locator('main:visible').first().innerText()).includes('QA hỏi nhanh'));
	});
	for (const [i, id] of mods.slice(0, 10).entries()) {
		await check(id, async () => {
			await p.goto('/ai/chat/' + id);
			await p.locator('main h1').first().waitFor();
			if (process.env.E2E_GATEWAY_MOCK === '1' && i < 5) {
				await p
					.getByText(/^(AI Backend|RAG) • (Đã cấu hình|Configured)/)
					.first()
					.waitFor();
			}
			if (
				process.env.E2E_GATEWAY_MOCK === '1' &&
				['photo', 'sketch-to-image', 'replace-object'].includes(id)
			)
				await p
					.getByText(/^AI Backend • (Đã cấu hình|Configured)/)
					.first()
					.waitFor();
			await p.waitForTimeout(170);
			const endpoint = endpoints[i];
			if (['replace-object', 'sketch-to-image'].includes(id)) {
				if (id === 'replace-object') {
					await p.locator('input[type=file]').setInputFiles({
						name: 'qa.png',
						mimeType: 'image/png',
						buffer: Buffer.from(png, 'base64'),
					});
					await p.waitForTimeout(180);
				}
				const canvas = p.locator('main canvas:visible').first();
				await canvas.scrollIntoViewIfNeeded();
				const box = await canvas.boundingBox();
				await p.mouse.move(box.x + 60, box.y + 60);
				await p.mouse.down();
				await p.mouse.move(box.x + 130, box.y + 80, { steps: 8 });
				await p.mouse.up();
				await input().fill('QA thử ảnh');
				await act(endpoint, () =>
					btn(
						id === 'replace-object' ? 'Thay thế vật thể' : 'Tạo ảnh từ phác thảo',
					).click(),
				);
			} else if (id === 'speech-recognition') {
				await btn('Bắt đầu ghi âm').click();
				await btn('Dừng ghi âm & phiên âm').waitFor();
				await p.waitForTimeout(900);
				await act(endpoint, () => btn('Dừng ghi âm & phiên âm').click());
			} else {
				await input().fill(
					id === 'rag-chat-bot'
						? 'Điện thoại QA'
						: id === 'smart-hr'
							? 'Kỹ sư QA'
							: 'QA demo',
				);
				await submit(endpoint);
			}
			if (mock && id === 'photo')
				await act('generate-image-variation', () => btn('Tạo biến thể').click());
			if (mock && id === 'rag-chat-bot') {
				await input().fill('Xin chào');
				await submit('search');
			}
		});
	}
	await check('segmentation', () => studio.sam(p, process.env.E2E_MODE));
	await check('video', () => studio.video(p, process.env.E2E_MODE));
	console.log('checks passed', pass, '/13');
	assert.equal(pass, 13);
}).catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
