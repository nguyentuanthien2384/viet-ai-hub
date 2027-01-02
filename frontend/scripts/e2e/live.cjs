const { browse, baseURL } = require('./browser.cjs');
const { sam, video, sample } = require('./studio.cjs');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mode = process.env.E2E_MODE;
const plan = require('./live-selection.cjs').selection(
	mode === 'live' ? process.env.HUB_LIVE_ONLY : undefined,
);
const { wants } = plan;
let gatewayLimit = false;

async function check(name, fn, provider) {
	if (provider === 'gwai' && gatewayLimit) {
		console.error('BLOCKED', name, 'GWAI_COST_LIMIT (skipped)');
		process.exitCode = 1;
		return false;
	}
	try {
		await fn();
		console.log('PASS', name);
		return true;
	} catch (error) {
		if (error.reason === 'GWAI_COST_LIMIT') gatewayLimit = true;
		// Always omit credentials, provider bodies and database documents from reports.
		const blocked = [
			'OPENAI_CREDIT_EXHAUSTED',
			'GEMINI_QUOTA_UNAVAILABLE',
			'PROVIDER_ACCESS',
			'ANTHROPIC_BILLING',
			'GWAI_BILLING',
			'GWAI_COST_LIMIT',
			'PROVIDER_RATE_LIMIT',
			'PROVIDER_MODEL',
		].includes(error.reason);
		console.error(
			blocked ? 'BLOCKED' : 'FAIL',
			name,
			error.status || error.name,
			error.reason || '',
		);
		process.exitCode = 1;
		return false;
	}
}
async function start() {
	await browse(async (page) => {
		const api = page.context().request;
		async function post(endpoint, body) {
			const route =
				endpoint === 'search' ? '/api/rag/search' : '/api/backend/ai-demos/' + endpoint;
			const response = await api.post(baseURL + route, { data: body, timeout: 260000 });
			if (response.status() !== 200) {
				const { code } = await response.json().catch(() => ({}));
				throw Object.assign(Error('Provider request rejected'), {
					status: response.status(),
					reason: /^[A-Z_]{1,50}$/.test(code) ? code : undefined,
				});
			}
			return response.json();
		}
		const segmented =
			wants('sam') &&
			(await check('Real segmentation through NextAuth and Flask', async () => {
				await sam(page, mode);
			}));
		if (mode !== 'live') return;
		let providers, ragHealth;
		const keys = {
			gemini: 'GEMINI_KEY',
			openai: 'OPENAI_TOKEN',
			anthropic: 'ANTHROPIC_API_KEY',
			gwai: 'GWAI_API_KEY',
		};
		const required = {
			chat: plan.text,
			image: plan.images,
			tts: wants('tts'),
			stt: wants('stt'),
		};
		let missing;
		for (const service of ['backend', 'rag']) {
			const res = await api.get(baseURL + '/api/' + service + '/health?details=1');
			if (!res.ok())
				throw Object.assign(Error('Health check unavailable'), { status: res.status() });
			const health = await res.json();
			const needed = new Set(['HUB_SERVICE_TOKEN']);
			if (service === 'backend') {
				providers = health.providers;
				missing = new Set(health.missing);
				for (const kind of Object.keys(required))
					if (required[kind]) needed.add(keys[providers[kind]]);
			} else {
				ragHealth = health;
				if (wants('rag')) for (const key of health.search_missing) needed.add(key);
				if (wants('video')) for (const key of health.video_missing) needed.add(key);
			}
			const absent = health.missing.filter((key) => needed.has(key));
			if (absent.length) {
				console.error('BLOCKED missing configuration', service, absent.join(', '));
				process.exitCode = 1;
			}
		}
		const ready = (kind) => required[kind] && !missing.has(keys[providers[kind]]);
		console.log('Providers', {
			chat: providers.chat,
			rag: ragHealth.provider,
			tts: providers.tts,
			stt: providers.stt,
			image: providers.image,
			video: ragHealth.video_provider,
		});
		const claudePassed = new Set();
		async function checkText(provider, id, tool, fn) {
			if (!wants(id)) return;
			const passed = await check(provider + ' ' + tool, fn, provider);
			if (passed && ['anthropic', 'gwai'].includes(provider)) claudePassed.add(tool);
		}
		if (ready('chat')) {
			const user = (content) => ({ role: 'user', content });
			await checkText(providers.chat, 'chat', 'chat', async () => {
				const reply = await post('chat', {
					questions: [user('Reply with just the word hello.')],
				});
				assert.match(reply.content ?? '', /\bhello\b/i);
			});
			await checkText(providers.chat, 'code', 'code assistant', async () => {
				const reply = await post('chat', {
					questions: [
						{ role: 'system', content: 'Respond with one JavaScript example.' },
						user('Add two integers.'),
					],
				});
				assert.match(reply.content ?? '', /\+/);
			});
			await checkText(providers.chat, 'session', 'multi-turn session', async () => {
				const sessionId = randomUUID();
				try {
					for (const question of [
						'Remember the number 72.',
						'Reply only with the number I mentioned.',
					]) {
						const reply = await post('lang-chain-chat', {
							sessionId,
							message: user(question),
						});
						assert.ok(reply.content?.trim());
						if (question.startsWith('Reply')) assert.ok(reply.content.includes('72'));
					}
				} finally {
					await post('lang-chain-chat', { sessionId, reset: true });
				}
			});
			await checkText(providers.chat, 'hr', 'Smart HR', async () => {
				const jobs = await post('generate-jd', { title: 'QA intern', lang: 'en' });
				assert.equal(jobs.generated_sequences.length, 2);
				const texts = jobs.generated_sequences.map((entry) => entry.content?.trim());
				assert.ok(texts.every(Boolean) && texts[0] !== texts[1]);
			});
		}
		let voice;
		if (ready('tts'))
			await check(providers.tts + ' speech synthesis', async () => {
				voice = await post('audio', {
					question: 'Hello. This is a short audio test.',
					encoding: 'base64',
				});
				assert.equal(voice.audio.type, 'base64');
				assert.ok(voice.audio.data.length > 100);
				assert.ok(['audio/wav', 'audio/mpeg'].includes(voice.mime));
			});
		if (ready('stt'))
			await check(providers.stt + ' speech recognition', async () => {
				// A synthetic English test recording lets STT run even when TTS is unavailable.
				const buffer =
					voice?.audio ??
					require('node:fs')
						.readFileSync(require('node:path').join(__dirname, 'speech.wav'))
						.toJSON();
				const text = await post('speech-to-text', { buffer });
				assert.match(text.text ?? '', /hello|audio|test/i);
				if (voice) {
					const words = text.text
						.toLowerCase()
						.replace(/[^a-z]+/g, ' ')
						.trim();
					assert.equal(words, 'hello this is a short audio test');
				}
			});
		if (ready('image')) {
			const image = (await sample(page)).toString('base64');
			async function verifyImage(label, data, color) {
				assert.ok(data && data !== image);
				const decoded = await page.evaluate(async (base64) => {
					const img = new Image();
					img.src = 'data:image/png;base64,' + base64;
					await img.decode();
					const canvas = document.createElement('canvas');
					canvas.width = canvas.height = 32;
					const ctx = canvas.getContext('2d');
					ctx.drawImage(img, 0, 0, 32, 32);
					const pixels = ctx.getImageData(0, 0, 32, 32).data;
					const counts = [0, 0, 0];
					for (let i = 0; i < pixels.length; i += 4) {
						const rgb = Array.from(pixels.slice(i, i + 3));
						const max = Math.max(...rgb);
						if (max - Math.min(...rgb) > 50) counts[rgb.indexOf(max)]++;
					}
					return { width: img.naturalWidth, height: img.naturalHeight, counts };
				}, data);
				console.log('Decoded', label, decoded);
				assert.ok(decoded.width > 100 && decoded.height > 100);
				if (label === 'generate-image')
					assert.deepEqual([decoded.width, decoded.height], [1024, 1024]);
				// Only save synthetic image results when the tester requests a local review.
				if (process.env.HUB_LIVE_IMAGE_DIR) {
					const bytes = Buffer.from(data, 'base64');
					const type = { '89504e47': 'png', 52494646: 'webp' };
					const ext = type[bytes.subarray(0, 4).toString('hex')] || 'jpg';
					const file = label.toLowerCase().replaceAll(' ', '-') + '.' + ext;
					const path = require('node:path').join(process.env.HUB_LIVE_IMAGE_DIR, file);
					require('node:fs').writeFileSync(path, bytes, { flag: 'wx' });
				}
				if (color) assert.ok(decoded.counts[['red', 'green', 'blue'].indexOf(color)] > 25);
			}
			if (segmented)
				await check(
					providers.image + ' SlimSAM edit',
					async () => {
						await page
							.locator('main input[name=prompt]')
							.fill(
								'Replace the entire red circle with a bright green ball. Keep the white background.',
							);
						const [edit] = await Promise.all([
							page.waitForResponse(
								(r) =>
									r.url().endsWith('/replace-object') &&
									r.request().method() === 'POST',
								{ timeout: 260000 },
							),
							page.getByRole('button', { name: 'Sửa vùng đã chọn' }).click(),
						]);
						if (!edit.ok()) {
							const { code } = await edit.json().catch(() => ({}));
							throw Object.assign(Error('Edit failed'), {
								status: edit.status(),
								reason: /^[A-Z_]{1,50}$/.test(code) ? code : undefined,
							});
						}
						const href = await page
							.locator('main a[download="edit.png"]')
							.getAttribute('href');
						await verifyImage('SlimSAM edit', href?.split(',')[1], 'green');
					},
					providers.image,
				);
			const mask = await page.evaluate(() => {
				const c = document.createElement('canvas');
				c.width = 320;
				c.height = 240;
				const ctx = c.getContext('2d');
				ctx.fillRect(0, 0, 320, 240);
				ctx.clearRect(70, 30, 180, 180);
				return c.toDataURL().split(',')[1];
			});
			for (const [id, endpoint, data, color] of [
				[
					'generate',
					'generate-image',
					{ prompt: 'One red circle on white. No text.' },
					'red',
				],
				['variation', 'generate-image-variation', { base64: image }],
				[
					'sketch',
					'sketch-to-image',
					{ base64: image, prompt: 'Make the circle a red ball.' },
					'red',
				],
				[
					'replace',
					'replace-object',
					{
						base64Original: image,
						base64Masked: mask,
						prompt: 'Replace with a blue ball.',
					},
					'blue',
				],
			]) {
				if (!wants(id)) continue;
				await check(
					providers.image + ' ' + endpoint,
					async () => {
						const result = await post(endpoint, data);
						await verifyImage(endpoint, result.b64_json, color);
					},
					providers.image,
				);
			}
		}
		if (ragHealth.search_missing.length === 0) {
			await checkText(ragHealth.provider, 'rag', 'RAG with MongoDB (2 turns)', async () => {
				const history = [];
				for (const text of [
					'Tôi muốn mua điện thoại Demo A 128GB, giá bao nhiêu?',
					'Điện thoại đó có khuyến mãi gì?',
				]) {
					history.push({ role: 'user', parts: [{ text }] });
					const reply = await post('search', history);
					const answer = reply.parts?.[0]?.text;
					assert.ok(answer?.trim() && !answer.includes('chưa tìm thấy sản phẩm'));
					if (process.env.VERIFY_DEMO === '1') {
						if (history.length === 1)
							assert.ok(answer.replace(/\D/g, '').includes('4990000'));
						else assert.match(answer, /không|chưa/i);
					}
					history.push(reply);
				}
			});
		}
		if (plan.claudeCount)
			console.log('Claude live tools passed', claudePassed.size + '/' + plan.claudeCount);
		if (process.env.VERIFY_CLAUDE === '1' && claudePassed.size !== plan.claudeCount) {
			console.error(
				'BLOCKED Claude verification. Check setup:gwai or setup:claude and the provider results above.',
			);
			process.exitCode = 1;
		}
		if (wants('video') && ragHealth.video_missing.length === 0) {
			const storyboard = ragHealth.video_provider === 'storyboard';
			await check(
				storyboard ? 'Claude + GPT Image + Gemini TTS + FFmpeg' : 'Gemini video',
				() => video(page, mode, storyboard),
				storyboard ? 'gwai' : 'gemini',
			);
		}
	});
}
start().catch((error) => {
	console.error(
		'FAIL live test',
		error.name,
		error.status || '',
		error.stack
			?.split('\n')
			.find((l) => l.includes('live.cjs:'))
			?.trim(),
	);
	process.exitCode = 1;
});
