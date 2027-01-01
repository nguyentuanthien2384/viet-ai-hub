const assert = require('node:assert/strict');

async function sample(page) {
	const data = await page.evaluate(() => {
		const canvas = document.createElement('canvas');
		canvas.width = 320;
		canvas.height = 240;
		const ctx = canvas.getContext('2d');
		ctx.fillStyle = 'white';
		ctx.fillRect(0, 0, 320, 240);
		ctx.fillStyle = 'red';
		ctx.beginPath();
		ctx.arc(160, 120, 80, 0, Math.PI * 2);
		ctx.fill();
		return canvas.toDataURL('image/png').split(',')[1];
	});
	return Buffer.from(data, 'base64');
}

async function sam(page, mode) {
	await page.goto('/ai/chat/segment-inpaint');
	if (process.env.E2E_GATEWAY_MOCK === '1')
		await page
			.getByText(/SlimSAM · UniversalAI • (Đã cấu hình|Configured)/)
			.first()
			.waitFor();
	await page
		.locator('main input[type=file]')
		.setInputFiles({ name: 'circle.png', mimeType: 'image/png', buffer: await sample(page) });
	const [response] = await Promise.all([
		page.waitForResponse(
			(r) => r.url().endsWith('/api/rag/segment-data') && r.request().method() === 'POST',
			{ timeout: 125000 },
		),
		page.getByRole('button', { name: 'Chọn vật thể' }).click(),
	]);
	assert.equal(response.status(), 200);
	const mask = page.getByRole('link', { name: 'Tải mặt nạ PNG' });
	await mask.waitFor();
	if (mode === 'mock') {
		await page.locator('main input[name=prompt]').fill('QA');
		await page.getByRole('button', { name: 'Sửa vùng đã chọn' }).click();
		await page.locator('main a[download="edit.png"]').waitFor();
	}
	if (mode === 'live' || mode === 'local') {
		const alphas = await mask.evaluate(async (anchor) => {
			const img = new Image();
			img.src = anchor.href;
			await img.decode();
			const canvas = document.createElement('canvas');
			canvas.width = img.width;
			canvas.height = img.height;
			const ctx = canvas.getContext('2d');
			ctx.drawImage(img, 0, 0);
			return [
				img.width,
				img.height,
				ctx.getImageData(160, 120, 1, 1).data[3],
				ctx.getImageData(0, 0, 1, 1).data[3],
			];
		});
		assert.deepEqual(alphas, [320, 240, 0, 255]);
	}
	console.log('PASS SAM', mode);
}

async function video(page, mode, storyboard = false) {
	await page.goto('/ai/chat/video');
	const prompt = storyboard
		? 'Một sáng chậm ở Hội An. Mở đầu bằng phố tường vàng và giàn hoa giấy bên sông trong nắng sớm. Cận cảnh một giọt cà phê từ phin nhôm rơi vào ly thủy tinh có lớp sữa đặc trên bàn gỗ. Kết bằng ly cà phê sữa đá trên bàn nhìn ra thuyền gỗ bên sông Hoài. Phim du ký, ảnh chân thực, ánh sáng vàng dịu, bóng xanh ngọc, không chữ, không người. Lời bình tiếng Việt mộc mạc, giàu âm thanh và hương vị.'
		: 'A small red paper boat drifting on still water in daylight, static camera. Silent, no audio, no text.';
	await page.locator('main textarea').fill(prompt);
	const [res] = await Promise.all([
		page.waitForResponse(
			(r) => r.url().endsWith('/api/rag/video') && r.request().method() === 'POST',
			{ timeout: 300000 },
		),
		page.getByRole('button', { name: 'Tạo video', exact: true }).click(),
	]);
	if (mode === 'live' && !res.ok()) {
		const { code } = await res.json().catch(() => ({}));
		throw Object.assign(Error('Video failed'), {
			status: res.status(),
			reason: /^[A-Z_]{1,50}$/.test(code) ? code : undefined,
		});
	}
	assert.equal(res.status(), mode === 'missing' ? 503 : 200);
	if (mode === 'missing') await page.locator('main [role=alert]').first().waitFor();
	else {
		if (storyboard) {
			const result = await res.json();
			assert.equal(result.provider, 'storyboard');
			assert.equal(result.narration.split('\n').length, 3);
			assert.equal(result.captions.match(/ --> /g)?.length, 3);
			const bytes = Buffer.from(result.video, 'base64');
			assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
			assert.ok(bytes.includes('avc1') && bytes.includes('mp4a'));
			if (mode === 'live' && process.env.HUB_LIVE_VIDEO_DIR) {
				const { writeFileSync } = require('node:fs');
				const { join } = require('node:path');
				for (const [ext, data] of [
					['mp4', bytes],
					['vtt', result.captions],
				]) {
					writeFileSync(join(process.env.HUB_LIVE_VIDEO_DIR, 'hoi-an.' + ext), data, {
						flag: 'wx',
					});
				}
			}
		}
		await page.locator('main a[download="viet-ai.mp4"]').waitFor();
		await page.waitForFunction(() => document.querySelector('main video')?.videoWidth > 0);
		if (storyboard) {
			const info = await page.locator('main video').evaluate(async (el) => {
				const track = el.textTracks[0];
				track.mode = 'showing';
				return [el.videoWidth, el.videoHeight, el.duration, el.muted];
			});
			assert.deepEqual(info.slice(0, 2), [1280, 720]);
			assert.ok(info[2] >= 4 && info[2] < 37 && !info[3]);
			await page.waitForFunction(
				() => document.querySelector('main video').textTracks[0].cues?.length === 3,
			);
			await page.locator('main video').evaluate((el) => el.play());
			await page.waitForFunction(
				() => document.querySelector('main video').currentTime > 0.3,
			);
			console.log('Decoded video', info[0], info[1], info[2], 'seconds, 3 captions');
		}
	}
	console.log('PASS video', mode);
}
module.exports = { sample, sam, video };
