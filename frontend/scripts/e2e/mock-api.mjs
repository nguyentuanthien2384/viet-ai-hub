import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
const load = process.env.HUB_LOAD_FIXTURES === '1';
const speech = load ? Buffer.alloc(96000, 1).toString('base64') : null;
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
process.env.OPENAI_TOKEN = process.env.E2E_MODE === 'mock' ? 'test-only' : '';
globalThis.fetch = async (url, opts) => {
	const endpoint = String(url).replace(
		/^https:\/\/(?:api\.openai\.com|1gw\.gwai\.cloud)\/v1\//,
		'',
	);
	const multipart = opts.body instanceof FormData;
	const payload = multipart ? Object.fromEntries(opts.body.entries()) : JSON.parse(opts.body);
	if (load) {
		await delay(35);
		if (String(url).startsWith('https://generativelanguage.googleapis.com/')) {
			assert.equal(opts.headers['x-goog-api-key'], 'test-only');
			const part = payload.generationConfig?.responseModalities?.includes('AUDIO')
				? { inlineData: { mimeType: 'audio/L16;rate=24000', data: speech } }
				: { text: 'QA transcript' };
			return Response.json({ candidates: [{ content: { parts: [part] } }] });
		}
	}
	assert.ok(payload.model);
	if (
		url === 'https://api.anthropic.com/v1/messages' ||
		url === 'https://1gw.gwai.cloud/v1/messages'
	) {
		if (process.env.CHAT_PROVIDER === 'gwai') {
			assert.equal(url, 'https://1gw.gwai.cloud/v1/messages');
			assert.equal(opts.headers.authorization, 'Bearer test-only');
			assert.equal(opts.headers['x-api-key'], undefined);
		} else {
			assert.equal(url, 'https://api.anthropic.com/v1/messages');
			assert.equal(opts.headers['x-api-key'], 'test-only');
		}
		assert.equal(payload.messages[0].role, 'user');
		let text = 'QA chat response';
		if (load && payload.system?.includes('JavaScript')) text = 'const sum = (a,b) => a + b;';
		if (payload.output_config) {
			assert.equal(payload.output_config.format.type, 'json_schema');
			text = JSON.stringify({ formal: '# QA test A', friendly: '# QA test B' });
		} else if (payload.system?.includes('từng phiên')) {
			text = 'QA history size ' + (payload.messages.length + 1);
		} else if (payload.messages.at(-1).content === 'QA slow') {
			await new Promise((r) => setTimeout(r, 1550));
			text = 'QA late response';
		}
		return Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });
	}
	switch (endpoint) {
		case 'chat/completions': {
			let content = 'QA chat response';
			const messages = payload.messages;
			if (process.env.P1_FIXTURES === '1' && payload.stream) {
				const jd = messages[0].content.includes('---JD_SPLIT---');
				const code = messages[0].content.includes('Markdown');
				const first = jd ? '# JD one' : code ? 'const ' : 'Xin chào ';
				const history = messages[0].content.includes('từng phiên');
				const last = history
					? 'turns ' + messages.length
					: jd
						? '\n---JD_SPLIT---\n# JD two'
						: code
							? 'n = 42;'
							: 'P1';
				const frame = (value) => 'data: ' + JSON.stringify(value) + '\n\n';
				const enc = new TextEncoder();
				const body = new ReadableStream({
					async start(controller) {
						controller.enqueue(
							enc.encode(frame({ choices: [{ delta: { content: first } }] })),
						);
						await delay(messages.at(-1).content === 'Câu hỏi P1' ? 900 : 350);
						controller.enqueue(
							enc.encode(
								frame({
									choices: [{ delta: { content: last }, finish_reason: 'stop' }],
								}) +
									frame({ usage: { prompt_tokens: 10, completion_tokens: 4 } }) +
									'data: [DONE]\n\n',
							),
						);
						controller.close();
					},
				});
				return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
			}
			if (messages[0].content.includes('---JD_SPLIT---'))
				content = '# QA test A\n---JD_SPLIT---\n# QA test B';
			if (messages[0].content.includes('từng phiên'))
				content = 'QA history size ' + messages.length;
			if (messages.at(-1).content === 'QA slow') {
				await new Promise((r) => setTimeout(r, 1550));
				content = 'QA late response';
			}
			return Response.json({ choices: [{ message: { role: 'assistant', content } }] });
		}
		case 'images/generations':
		case 'images/edits':
			if (process.env.IMAGE_PROVIDER === 'gwai') {
				assert.equal(url, 'https://1gw.gwai.cloud/v1/' + endpoint);
				assert.equal(opts.headers.Authorization, 'Bearer test-only');
				assert.equal(payload.response_format, 'b64_json');
				assert.equal(opts.redirect, 'error');
			} else {
				assert.equal(url, 'https://api.openai.com/v1/' + endpoint);
			}
			if (endpoint === 'images/edits') {
				assert.ok(multipart && payload.image.size > 5);
				if (payload.mask) assert.equal(payload.mask.type, 'image/png');
			}
			assert.ok(payload.prompt);
			return Response.json({
				data: Array.from({ length: payload.n || 1 }, () => ({ b64_json: png })),
			});
		case 'audio/transcriptions':
			assert.ok(multipart && payload.file.size > 50);
			if (payload.response_format === 'diarized_json')
				return Response.json({
					segments: [{ start: 0, end: 1, speaker: 'A', text: 'QA speech' }],
				});
			return Response.json({ text: 'QA transcript' });
		case 'audio/speech':
			assert.ok(payload.input);
			return new Response(
				fs.readFileSync('../frontend/public/example-sound-short.mp3').subarray(0, 55000),
			);
		default:
			throw new Error('Unexpected request');
	}
};
const { default: app } = await import(pathToFileURL(path.resolve('app.js')).href);
app.listen(Number(process.env.PORT), '127.0.0.1');
