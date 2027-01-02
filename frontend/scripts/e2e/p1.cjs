const { browse, baseURL } = require('./browser.cjs');
const { loginMember, accessTest, mediaTest } = require('./p1-privacy.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { MongoClient } = require('mongodb');

browse(async (p, ctx) => {
	const btn = (name) => p.getByRole('button', { name, exact: true }).first();
	const send = async (text) => {
		const field = p.getByPlaceholder('Nhập câu hỏi của bạn...').first();
		await field.fill(text);
		await field.press('Enter');
	};
	const post = (url, data) =>
		ctx.request.post(baseURL + url, { data, headers: { Origin: baseURL } });
	const library = (data) => post('/api/library', data);
	const tool = 'chat-bot';
	const member = await loginMember();
	const client = new MongoClient(process.env.HUB_AUTH_MONGODB_URI);
	try {
		const download = async (name, magic) => {
			const [file] = await Promise.all([p.waitForEvent('download'), btn(name).click()]);
			const bytes = await fs.readFile(await file.path());
			assert.ok(bytes.length > 10);
			if (magic) assert.ok(bytes.toString().includes(magic), name);
			return bytes;
		};
		const submit = async (text) => {
			const field = p.locator('main input[name=textField]').first();
			await field.fill(text);
			await field.press('Enter');
		};
		await p.goto('/ai/chat/chat-bot');
		await btn('Lịch sử').waitFor();
		await send('Câu hỏi P1');
		await p.getByText('Xin chào', { exact: true }).first().waitFor();
		await p.getByText('Xin chào P1', { exact: true }).first().waitFor();
		await p
			.getByRole('button', { name: /Hữu ích/ })
			.first()
			.waitFor();
		const pdf = await download('PDF', '%PDF-');
		await download('Markdown', 'Xin chào P1');
		await p.reload();
		await p.getByText('Xin chào P1', { exact: true }).first().waitFor();
		await p
			.getByRole('button', { name: /Hữu ích/ })
			.first()
			.click();
		await p
			.locator('button[aria-pressed=true]')
			.filter({ hasText: 'Hữu ích' })
			.first()
			.waitFor();
		const { items } = await (await library({ action: 'list', tool, q: 'P1' })).json();
		assert.equal(items.length, 1);
		const id = items[0]._id;
		assert.equal((await library({ action: 'rename', id, title: 'Pinned' })).status(), 200);
		assert.equal((await library({ action: 'pin', id, pinned: true })).status(), 200);
		const data = await (await library({ action: 'open', id })).json();
		assert.equal(data.pinned, true);
		assert.equal(data.title, 'Pinned');
		assert.equal(data.turns[0].feedback.rating, 'up');
		const chats = client.db().collection('conversations');
		const other = await chats.insertOne({
			owner: 'credentials:someone-else',
			tool,
			title: 'other',
			turns: [],
		});
		for (const action of ['open', 'delete', 'pin']) {
			const result = await library({ action, id: String(other.insertedId), pinned: true });
			assert.equal(result.status(), 404);
		}
		assert.equal(
			(
				await library({
					action: 'append',
					tool,
					id,
					version: 0,
					turn: { question: 'stale', content: 'reply' },
				})
			).status(),
			409,
		);
		assert.equal(
			(
				await library({
					action: 'save',
					tool,
					kind: 'prompt',
					shared: true,
					title: 'Saved',
					content: 'Hello',
				})
			).status(),
			200,
		);
		assert.equal(
			(await (await library({ action: 'templates', tool })).json()).items[0].title,
			'Saved',
		);
		console.log('PASS SSE, reload, feedback, templates, owner isolation, stale writes');
		await p.goto('/ai/chat/smart-hr');
		await btn('Lịch sử').waitFor();
		await submit('QA');
		await btn('Chỉnh sửa').click();
		await p.locator('textarea[aria-label=JD]').fill('JD đã sửa');
		const docx = await download('DOCX', 'word/document.xml');
		await p.goto('/ai/chat/code');
		await btn('Lịch sử').waitFor();
		await p.locator('main input[type=file]').setInputFiles({
			name: 'test.js',
			mimeType: 'text/javascript',
			buffer: Buffer.from('const n = 9;'),
		});
		await p
			.getByText(/test.js/)
			.first()
			.waitFor();
		await submit('QA');
		await btn('Diff').click();
		await download('Tải tệp', '42');
		await p.goto('/ai/chat/photo');
		await btn('Thư viện cá nhân').waitFor();
		await p.locator('main select').first().selectOption('1536x1024');
		await p.locator('main select').last().selectOption('2');
		await submit('QA image');
		const checkGallery = async () => {
			const photos = p.locator('main img[src^="data:image"]');
			await photos.nth(1).waitFor();
			for (const photo of [photos.first(), photos.nth(1)]) {
				const size = await photo.evaluate(async (img) => {
					await img.decode();
					return [img.naturalWidth, img.naturalHeight];
				});
				assert.deepEqual(size, [1536, 1024]);
			}
		};
		await checkGallery();
		await p.reload();
		await btn('Thư viện cá nhân').click();
		await p
			.getByRole('button', { name: /QA image/ })
			.first()
			.click();
		await checkGallery();
		await p.goto('/ai/chat/text-to-speech');
		await btn('Thư viện cá nhân').waitFor();
		await p.locator('main select').last().selectOption('1.2');
		await submit('QA audio');
		const audio = await download('Tải MP3');
		await p.reload();
		await btn('Thư viện cá nhân').click();
		await p
			.getByRole('button', { name: /QA audio/ })
			.first()
			.click();
		assert.deepEqual(await download('Tải MP3'), audio);
		await mediaTest(p, ctx, member, client.db(), audio);
		await p.goto('/ai/chat/sketch-to-image');
		await p.locator('main input[name=prompt]').first().fill('QA sketch');
		await btn('Tạo ảnh từ phác thảo').click();
		await btn('Lưu vào thư viện ảnh').click();
		await p.getByText('Đã lưu · Mở studio ảnh').first().waitFor();
		const sketches = await (
			await library({ action: 'list', tool: 'photo', q: 'QA sketch' })
		).json();
		assert.equal(sketches.items.length, 1);
		console.log('PASS edited image saved to the personal library');
		await p.goto('/ai/chat/speech-recognition');
		await p.getByLabel(/Phân biệt người nói/).check();
		await p
			.locator('main input[type=file]')
			.setInputFiles(require('node:path').join(__dirname, 'speech.wav'));
		await download('Tải SRT', '00:00:01,000');
		console.log('PASS PDF, Markdown, edited DOCX, source diff, batch gallery, MP3, timed SRT');
		const knowledge = (params) => post('/api/rag/knowledge', params);
		const source = { group: 'QA', name: 'qa.csv' };
		const upload = await knowledge({
			...source,
			action: 'upload',
			data: Buffer.from('phone,price\nQA,1234').toString('base64'),
		});
		assert.equal(upload.status(), 200);
		assert.equal((await knowledge({ ...source, action: 'reindex' })).status(), 200);
		const { sources } = await (await knowledge({ action: 'list' })).json();
		assert.equal(sources[0].versions.length, 2);
		assert.equal(
			(
				await knowledge({ ...source, action: 'restore', version: sources[0].versions[0] })
			).status(),
			200,
		);
		const search = () =>
			post('/api/rag/search', {
				collection: 'QA',
				history: [{ role: 'user', parts: [{ text: 'What is the price?' }] }],
			});
		const match = await (await search()).json();
		assert.match(match.citations[0], /qa.csv/);
		await accessTest(p, ctx, member);
		assert.equal(
			(await knowledge({ ...source, action: 'toggle', enabled: false })).status(),
			200,
		);
		assert.equal((await (await search()).json()).unanswered, true);
		console.log('PASS MongoDB ingestion, new version, rollback, retrieval, source toggle');
		for (const [name, file] of [
			['chat.pdf', pdf],
			['role.docx', docx],
			['data.json', Buffer.from('{"item":1234}')],
		]) {
			const added = await knowledge({
				action: 'upload',
				group: 'Files',
				name,
				data: file.toString('base64'),
			});
			assert.equal(added.status(), 200, name);
		}
		await p.goto('/ai/chat/lang-chain-chat');
		const panel = p.locator('main section').filter({ hasText: 'Phiên hội thoại A' }).last();
		const talk = async (text) => {
			const input = panel.locator('input[name=A]');
			await input.fill(text);
			await input.press('Enter');
		};
		await panel.getByText('Lịch sử', { exact: true }).waitFor();
		await talk('Hello');
		await panel
			.getByRole('button', { name: /Hữu ích/ })
			.first()
			.waitFor();
		await p.reload();
		await panel
			.getByRole('button', { name: /Hữu ích/ })
			.first()
			.waitFor();
		await talk('Again');
		await panel.getByText('Xin chào turns 4', { exact: true }).first().waitFor();
		console.log('PASS PDF/DOCX/JSON parsing and multi-session recovery');
		const metrics = await (await ctx.request.get(baseURL + '/api/usage')).json();
		const usage = metrics.rows.find((row) => row.owner === metrics.owner);
		assert.equal(usage.modules.chat_openai.output, 4);
		assert.ok(usage.modules.chat_openai.usd > 0);
		assert.equal(metrics.quality[0]._id.rating, 'up');
		const results = await Promise.all(Array.from({ length: 6 }, search));
		assert.equal(results.filter((r) => r.status() === 429).length, 3);
		assert.ok(results.some((r) => r.headers()['x-quota-warning'] === '1'));
		const reserved = await client.db().collection('usage').findOne({ owner: metrics.owner });
		assert.equal(reserved.reservedMicros, 140000);
		assert.equal((await library({ action: 'delete', id })).status(), 200);
		assert.equal((await library({ action: 'open', id })).status(), 404);
		console.log('PASS usage, cost, quota races, warning, deletion');
	} finally {
		await member.dispose();
		await client.close();
	}
}).catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
