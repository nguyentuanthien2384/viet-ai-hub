const { browse } = require('./browser.cjs');
async function panel(label, slot = 0) {
	await browse(async (p) => {
		await p.goto('/ai/chat/lang-chain-chat');
		const field = p.locator('main input:visible').nth(slot);
		await field.waitFor();
		await p.waitForTimeout(260);
		const [res] = await Promise.all([
			p.waitForResponse(
				(r) => r.url().endsWith('/lang-chain-chat') && r.request().method() === 'POST',
			),
			field.fill('QA ' + label).then(() => field.press('Enter')),
		]);
		const result = (await res.json()).content;
		console.log('FRESH BROWSER', label, result);
		if (result !== 'QA history size 2') throw Error('History reused');
	});
}
(async () => {
	await panel('1 panel A');
	await panel('2 panel A');
	await panel('3 panel B', 1);
	await browse(async (p) => {
		const button = (name) => p.getByRole('button', { name, exact: true }).first();
		const field = p.locator('main input:visible').first();
		const send = async (text) => {
			await field.fill(text);
			await field.press('Enter');
		};
		await p.goto('/ai/chat/chat-bot');
		await field.waitFor();
		await p.waitForTimeout(260);
		await send('QA slow');
		await button('Dừng tạo').waitFor();
		await button('Cuộc trò chuyện mới').click();
		await send('QA next');
		await p.getByText('QA chat response', { exact: true }).first().waitFor();
		await p.waitForTimeout(2000);
		console.log(
			'LATE REPLY AFTER RESET',
			(await p.locator('main').first().innerText()).includes('QA late response'),
		);
		if ((await p.locator('main').first().innerText()).includes('QA late response'))
			throw Error('stale response');
		await p.goto('/ai/chat/speech-recognition');
		await button('Bắt đầu ghi âm').click();
		await button('Dừng ghi âm & phiên âm').waitFor();
		await p.waitForTimeout(950);
		let stt = 0;
		p.on('request', (r) => {
			if (r.method() !== 'POST') return;
			if (r.url().endsWith('/speech-to-text')) stt++;
		});
		await button('Phiên mới').click();
		await p.waitForTimeout(1200);
		console.log(
			'TRANSCRIPTION REQUEST AFTER RESET',
			stt,
			'OLD RESULT SHOWN',
			(await p.locator('main').first().innerText()).includes('QA transcript'),
		);
		if (stt !== 0 || (await p.locator('main').first().innerText()).includes('QA transcript'))
			throw Error('recording leaked');
		await p.goto('/ai/chat/rag-chat-bot');
		await field.waitFor();
		await p.waitForTimeout(280);
		await send('Điện thoại trống');
		await p.getByText('Tôi chưa tìm thấy sản phẩm phù hợp', { exact: false }).first().waitFor();
		console.log('RAG NO MATCH FALLBACK PASS');
	});
})().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
