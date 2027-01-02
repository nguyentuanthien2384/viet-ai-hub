const assert = require('node:assert/strict');
const { request } = require('playwright-core');
const { ObjectId } = require('mongodb');
const { baseURL } = require('./browser.cjs');

async function loginMember() {
	const member = await request.newContext({ baseURL });
	const csrf = await (await member.get('/api/auth/csrf')).json();
	await member.post('/api/auth/callback/credentials', {
		form: {
			username: process.env.P1_MEMBER,
			password: process.env.P1_PASSWORD,
			csrfToken: csrf.csrfToken,
			json: 'true',
			callbackUrl: baseURL + '/',
		},
	});
	const profile = await (await member.get('/api/account')).json();
	assert.equal(profile.id, 'credentials:' + process.env.P1_MEMBER);
	assert.equal(profile.admin, false);
	assert.deepEqual(profile.accounts, []);
	return member;
}

async function accessTest(p, ctx, member) {
	const endpoint = '/api/rag/knowledge';
	const profile = await (await ctx.request.get(baseURL + '/api/account')).json();
	const reader = profile.accounts.find((a) => a.id === 'credentials:' + process.env.P1_MEMBER);
	assert.match(reader.memberId, /^[a-f0-9]{64}$/);
	const admin = (data) =>
		ctx.request.post(baseURL + endpoint, { data, headers: { Origin: baseURL } });
	const asReader = (url, data) =>
		member.post(url, {
			data,
			headers: {
				Origin: baseURL,
				'X-Hub-Admin': '1',
				'X-Hub-User': 'a'.repeat(64),
			},
		});
	const list = async () => (await asReader(endpoint, { action: 'list' })).json();
	const library = (body) => asReader('/api/library', body);
	const search = () =>
		asReader('/api/rag/search', {
			collection: 'QA',
			history: [{ role: 'user', parts: [{ text: 'What is the price?' }] }],
		});
	assert.deepEqual(await list(), { groups: [] });
	assert.equal((await search()).status(), 403);
	const grant = {
		action: 'save-team',
		kind: 'project',
		name: 'Web',
		members: [reader.memberId],
		groups: ['QA'],
		version: 0,
	};
	assert.equal((await asReader(endpoint, grant)).status(), 403);
	await p.goto('/ai/chat/rag-chat-bot');
	await p.getByText('Quản lý nguồn tri thức', { exact: true }).first().click();
	await p
		.getByText(/Phân quyền phòng ban và dự án/)
		.first()
		.click();
	await p.getByLabel('Tên nhóm', { exact: true }).first().fill('Sales');
	await p.getByRole('checkbox', { name: 'QA', exact: true }).first().check();
	await p.getByRole('checkbox', { name: reader.id }).first().check();
	await p.getByRole('button', { name: 'Lưu phân quyền' }).first().click();
	await p.getByText('Đã cập nhật quyền', { exact: true }).first().waitFor();
	const { teams } = await (await admin({ action: 'list' })).json();
	assert.equal(teams[0].kind, 'department');
	assert.deepEqual(teams[0].members, [reader.memberId]);
	assert.deepEqual(await list(), { groups: ['QA'] });
	const answer = await (await search()).json();
	assert.match(answer.citations[0], /qa.csv/);
	const tool = 'rag-chat-bot';
	const turn = {
		question: 'price?',
		content: '1234',
		collection: 'QA',
		citations: answer.citations,
	};
	const { id } = await (await library({ action: 'append', tool, version: 0, turn })).json();
	assert.ok(id);
	const project = await (await admin(grant)).json();
	assert.ok(project.id);
	assert.equal((await admin(grant)).status(), 409);
	const remove = (key) => admin({ action: 'delete-team', id: key, version: 1 });
	assert.equal((await remove(teams[0]._id)).status(), 200);
	assert.equal((await library({ action: 'open', id })).status(), 200);
	assert.deepEqual(await list(), { groups: ['QA'] });
	const edit = { ...grant, id: project.id, version: 1, members: [] };
	assert.equal((await admin(edit)).status(), 200);
	assert.equal((await remove(project.id)).status(), 409);
	assert.deepEqual(await list(), { groups: [] });
	assert.equal((await search()).status(), 403);
	assert.deepEqual((await (await library({ action: 'list', tool })).json()).items, []);
	assert.equal((await library({ action: 'open', id })).status(), 404);
	assert.equal((await library({ action: 'pin', id, pinned: true })).status(), 404);
	assert.equal((await library({ action: 'rate', id, index: 0, rating: 'up' })).status(), 404);
	assert.equal((await library({ action: 'append', tool, id, version: 1, turn })).status(), 403);
	const shared = await (await admin({ ...grant, kind: 'shared', members: [] })).json();
	assert.deepEqual(await list(), { groups: ['QA'] });
	assert.equal((await library({ action: 'open', id })).status(), 200);
	assert.equal((await remove(shared.id)).status(), 200);
	assert.deepEqual(await list(), { groups: [] });
	console.log(
		'PASS admin UI, department + project grants, shared knowledge, revocation and RAG history',
	);
}

async function mediaTest(p, ctx, member, db, audio) {
	const owner = 'credentials:' + process.env.TEST_USER;
	const reader = 'credentials:' + process.env.P1_MEMBER;
	const fresh = await request.newContext({
		baseURL,
		storageState: { cookies: await ctx.cookies(), origins: [] },
	});
	const post = (api, data) => api.post('/api/library', { data, headers: { Origin: baseURL } });
	const asset = (id) => '/api/media?id=' + id;
	const upload = (api, user, data, origin = baseURL) =>
		api.post('/api/media', {
			data,
			headers: { Origin: origin, 'X-Library-Owner': user, 'Content-Type': 'image/png' },
		});
	let png;
	try {
		for (const tool of ['photo', 'text-to-speech']) {
			const list = { action: 'list', tool };
			const { items } = await (await post(fresh, list)).json();
			assert.equal(items.length, 1, tool);
			assert.deepEqual((await (await post(member, list)).json()).items, []);
			const id = items[0]._id;
			const { assets } = await (await post(fresh, { action: 'open', id })).json();
			assert.equal(assets.length, tool === 'photo' ? 2 : 1);
			for (const key of assets) {
				const raw = await fresh.get(asset(key));
				assert.equal(raw.status(), 200);
				assert.match(raw.headers()['cache-control'], /no-store/);
				if (tool === 'photo') {
					png = await raw.body();
					assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
				} else assert.deepEqual(await raw.body(), audio);
				assert.equal((await member.get(asset(key))).status(), 404);
			}
			for (const action of ['open', 'rename', 'delete']) {
				assert.equal((await post(member, { action, id, title: 'Other' })).status(), 404);
			}
			assert.equal((await post(fresh, { action: 'delete', id })).status(), 200);
			assert.equal((await fresh.get(asset(assets[0]))).status(), 404);
			const ids = assets.map((key) => new ObjectId(key));
			assert.equal(
				await db.collection('media.files').countDocuments({ _id: { $in: ids } }),
				0,
			);
			assert.equal(
				await db.collection('media.chunks').countDocuments({ files_id: { $in: ids } }),
				0,
			);
		}
		assert.equal((await upload(fresh, owner, Buffer.alloc(100))).status(), 415);
		assert.equal((await upload(fresh, owner, png, 'https://unrelated.example')).status(), 403);
		assert.equal((await upload(member, owner, png)).status(), 403);
		const { id: stale } = await (await upload(member, reader, png)).json();
		await db
			.collection('media.files')
			.updateOne({ _id: new ObjectId(stale) }, { $set: { 'metadata.expires': new Date(0) } });
		// Exercise uploads and downloads spanning multiple GridFS chunks.
		assert.equal(
			(await upload(member, reader, Buffer.concat([png, Buffer.alloc(1)]))).status(),
			415,
		);
		const { PNG } = require('pngjs');
		const sample = new PNG({ width: 500, height: 500 });
		require('node:crypto').randomFillSync(sample.data);
		const large = PNG.sync.write(sample);
		const { id: file } = await (await upload(member, reader, large)).json();
		assert.equal(
			await db.collection('media.files').countDocuments({ _id: new ObjectId(stale) }),
			0,
		);
		assert.equal(
			await db.collection('media.chunks').countDocuments({ files_id: new ObjectId(stale) }),
			0,
		);
		assert.ok(
			(await db.collection('media.chunks').countDocuments({ files_id: new ObjectId(file) })) >
				1,
		);
		assert.ok(file);
		assert.equal((await member.get(asset(file))).status(), 404);
		const publish = {
			action: 'publish',
			tool: 'photo',
			assets: [file],
			title: 'Example',
			question: 'QA',
			pinned: false,
		};
		assert.equal((await post(fresh, publish)).status(), 404);
		assert.equal((await post(member, publish)).status(), 200);
		assert.equal((await post(member, publish)).status(), 404);
		assert.equal((await fresh.get(asset(file))).status(), 404);
		assert.deepEqual(await (await member.get(asset(file))).body(), large);
		await p.goto('/ai/chat/photo');
		await p.getByText('Thư viện cá nhân', { exact: true }).first().waitFor();
		await p.evaluate(
			({ image, ownerId }) =>
				new Promise((resolve, reject) => {
					const open = indexedDB.open('keyval-store');
					open.onerror = () => reject(open.error);
					open.onupgradeneeded = () => open.result.createObjectStore('keyval');
					open.onsuccess = () => {
						const database = open.result;
						const tx = database.transaction('keyval', 'readwrite');
						for (const account of [ownerId, 'credentials:other']) {
							const key = 'hub.photo..' + account;
							const meta = {
								_id: crypto.randomUUID(),
								tool: 'photo',
								title: 'Legacy',
								updated: new Date().toISOString(),
								pinned: true,
								version: 1,
							};
							tx.objectStore('keyval').put(meta, key + '/meta/' + meta._id);
							tx.objectStore('keyval').put(
								{ ...meta, turns: [{ question: 'Legacy', image }] },
								key + '/' + meta._id,
							);
						}
						tx.oncomplete = () => {
							database.close();
							resolve();
						};
						tx.onerror = () => reject(tx.error);
					};
				}),
			{ ownerId: owner, image: png.toString('base64') },
		);
		await p.reload();
		await p
			.getByRole('button', { name: /Chép tệp trên máy vào tài khoản \(1\)/ })
			.first()
			.click();
		await p
			.getByRole('button', { name: /Đang sao chép|Chép tệp trên máy/ })
			.first()
			.waitFor({ state: 'hidden' });
		const list = { action: 'list', tool: 'photo' };
		const { items } = await (await post(fresh, list)).json();
		assert.equal(items.length, 1);
		assert.equal(items[0].title, 'Legacy');
		assert.equal(items[0].pinned, true);
		const imported = await (await post(fresh, { action: 'open', id: items[0]._id })).json();
		assert.ok(imported.importId);
		const { id: retry } = await (await upload(fresh, owner, png)).json();
		const duplicate = await (
			await post(fresh, { ...publish, assets: [retry], importId: imported.importId })
		).json();
		assert.equal(duplicate.id, imported._id);
		assert.equal(
			await db.collection('media.files').countDocuments({ 'metadata.owner': owner }),
			1,
		);
		console.log(
			'PASS private GridFS images and audio, fresh session, deletion, opt-in device import + retry',
		);
	} finally {
		await fresh.dispose();
	}
}

module.exports = { loginMember, accessTest, mediaTest };
