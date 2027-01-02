import { NextRequest, NextResponse } from 'next/server';
import { ObjectId, MongoServerError } from 'mongodb';
import { z } from 'zod';
import { attachAssets, removeAssets } from '@/server/media';
import { readableGroups } from '@/server/knowledge';
import { database } from '@/server/accounts';
import { audit, currentUser, observe } from '@/server/requests';

const tool = z.enum([
	'chat-bot',
	'code',
	'rag-chat-bot',
	'smart-hr',
	'lang-chain-chat',
	'photo',
	'text-to-speech',
]);
const id = z.string().regex(/^[a-f0-9]{24}$/);
const title = z.string().trim().min(1).max(120);
const text = z.string().trim().min(1).max(20000);
const answer = z.string().trim().min(1).max(500000);
const turn = z
	.object({
		question: text,
		content: answer.optional(),
		jobs: z
			.array(z.object({ _id: z.string().max(10), content: answer }))
			.length(2)
			.optional(),
		citations: z.array(z.string().max(1500)).max(10).optional(),
		unanswered: z.boolean().optional(),
		collection: z.string().max(64).optional(),
		filename: z.string().max(200).optional(),
	})
	.refine((v) => Boolean(v.content || v.jobs));
const commands = z.discriminatedUnion('action', [
	z.object({
		action: z.literal('list'),
		tool,
		q: z.string().max(100).default(''),
		offset: z.number().int().min(0).default(0),
	}),
	z.object({ action: z.literal('open'), id }),
	z.object({
		action: z.literal('publish'),
		tool: z.enum(['photo', 'text-to-speech']),
		question: text,
		title,
		pinned: z.boolean(),
		assets: z.array(id).min(1).max(4),
		importId: z.string().uuid().optional(),
		updated: z.string().datetime().optional(),
	}),
	z.object({
		action: z.literal('append'),
		tool,
		id: id.optional(),
		version: z.number().int().min(0),
		turn,
	}),
	z.object({ action: z.literal('rename'), id, title }),
	z.object({ action: z.literal('pin'), id, pinned: z.boolean() }),
	z.object({ action: z.literal('delete'), id }),
	z.object({
		action: z.literal('rate'),
		id,
		index: z.number().int().min(0),
		rating: z.enum(['up', 'down', 'report']),
		note: z.string().max(1000).default(''),
	}),
	z.object({ action: z.literal('templates'), tool }),
	z.object({
		action: z.literal('save'),
		tool,
		title,
		content: text,
		shared: z.boolean(),
		kind: z.enum(['prompt', 'jd']),
	}),
	z.object({ action: z.literal('remove'), id }),
]);
type Conversation = {
	owner: string;
	tool: string;
	updated: Date;
	title: string;
	pinned: boolean;
	version: number;
	bytes: number;
	assets?: ObjectId[];
	importId?: string;
	turns: (z.infer<typeof turn> & { feedback?: { rating: string; note: string } })[];
};
const json = (value: unknown, status = 200) => NextResponse.json(value, { status });

export function POST(req: NextRequest) {
	return observe('/api/library', async (requestId) => {
		const origin = process.env.NEXTAUTH_URL;
		if (
			!origin ||
			req.headers.get('origin') !== new URL(origin).origin ||
			req.headers.get('content-type')?.split(';')[0] !== 'application/json'
		)
			return json({}, 403);
		const length = Number(req.headers.get('content-length'));
		if (!Number.isSafeInteger(length) || length < 1 || length > 2500000) return json({}, 413);
		const user = await currentUser(req);
		if (!user) return json({}, 401);
		const parsed = commands.safeParse(await req.json().catch(() => null));
		if (!parsed.success) return json({}, 400);
		const body = parsed.data;
		const store = await database();
		if (!store)
			return json(
				{ managed: false, owner: user.id, admin: user.admin, items: [] },
				body.action === 'list' || body.action === 'templates' ? 200 : 503,
			);
		const { db } = store;
		const chats = db.collection<Conversation>('conversations');
		const templates = db.collection('templates');
		const owner = user.id;
		const filter = { owner, _id: new ObjectId('id' in body ? body.id : undefined) };
		const missing = () => json({}, 404);
		const updated = new Date();
		// Hide the whole thread (including its title) if any of its sources were revoked.
		const rag = 'rag-chat-bot';
		const visible = (groups: string[]) => ({
			turns: { $not: { $elemMatch: { collection: { $exists: true, $nin: groups } } } },
		});
		// A stale tab may still have the identifiers of threads hidden after a revocation.
		// The owner can always delete their own data.
		const writable = async () => {
			if (user.admin) return filter;
			const restricted = await chats.findOne(
				{ ...filter, tool: rag },
				{ projection: { _id: 1 } },
			);
			return restricted ? { ...filter, ...visible(await readableGroups(owner)) } : filter;
		};
		switch (body.action) {
			case 'list': {
				const expr = {
					$regex: body.q.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'),
					$options: 'i',
				};
				const items = await chats
					.find(
						{
							owner,
							tool: body.tool,
							...(body.tool === rag && !user.admin
								? visible(await readableGroups(owner))
								: {}),
							...(body.q && {
								$or: [
									{ title: expr },
									{ 'turns.question': expr },
									{ 'turns.content': expr },
									{ 'turns.jobs.content': expr },
								],
							}),
						},
						{ projection: { title: 1, updated: 1, pinned: 1, version: 1 } },
					)
					.sort({ pinned: -1, updated: -1, _id: -1 })
					.skip(body.offset)
					.limit(50)
					.toArray();
				return json({ managed: true, owner, admin: user.admin, items });
			}
			case 'publish': {
				if (body.tool === 'text-to-speech' && body.assets.length !== 1)
					return json({}, 400);
				if (new Set(body.assets).size !== body.assets.length) return json({}, 400);
				const assets = body.assets.map((key) => new ObjectId(key));
				const item = new ObjectId();
				if (!(await attachAssets(db, owner, item, body.tool, assets))) return missing();
				try {
					const created = await chats.insertOne({
						_id: item,
						owner,
						tool: body.tool,
						assets,
						title: body.title,
						pinned: body.pinned,
						updated: body.importId && body.updated ? new Date(body.updated) : updated,
						turns: [{ question: body.question }],
						bytes: Buffer.byteLength(body.question),
						version: 1,
						...(body.importId && { importId: body.importId }),
					});
					return json({ id: created.insertedId, version: 1 });
				} catch (error) {
					// Retry of a completed local import: return its original server entry.
					const saved = await chats.findOne(
						{ owner, _id: item },
						{ projection: { _id: 1 } },
					);
					if (saved) return json({ id: item, version: 1 });
					await removeAssets(db, owner, item);
					if (
						body.importId &&
						error instanceof MongoServerError &&
						error.code === 11000
					) {
						const previous = await chats.findOne({
							owner,
							tool: body.tool,
							importId: body.importId,
						});
						if (previous) return json({ id: previous._id, version: 1 });
					}
					throw error;
				}
			}
			case 'open': {
				const item = await chats.findOne(filter);
				if (item?.tool === rag && !user.admin) {
					const groups = await readableGroups(owner);
					if (item.turns.some((t) => t.collection && !groups.includes(t.collection)))
						return missing();
				}
				return item ? json(item) : missing();
			}
			case 'append': {
				if (body.tool === 'photo' || body.tool === 'text-to-speech') return json({}, 400);
				const groups =
					body.tool === rag && !user.admin ? await readableGroups(owner) : undefined;
				if (groups && body.turn.collection && !groups.includes(body.turn.collection))
					return json({}, 403);
				const bytes = Buffer.byteLength(JSON.stringify(body.turn));
				if (!body.id) {
					if (body.version !== 0) return json({}, 409);
					const created = await chats.insertOne({
						owner,
						tool: body.tool,
						updated,
						title: body.turn.question.slice(0, 100),
						pinned: false,
						turns: [body.turn],
						version: 1,
						bytes,
					});
					return json({ id: created.insertedId, version: 1 });
				}
				const result = await chats.updateOne(
					{
						...filter,
						...(groups ? visible(groups) : {}),
						tool: body.tool,
						version: body.version,
						bytes: { $lte: 12000000 - bytes },
					},
					{ $push: { turns: body.turn }, $inc: { version: 1, bytes }, $set: { updated } },
				);
				return result.matchedCount
					? json({ id: body.id, version: body.version + 1 })
					: json({}, 409);
			}
			case 'rename':
			case 'pin': {
				const changes =
					body.action === 'rename' ? { title: body.title } : { pinned: body.pinned };
				return (await chats.updateOne(await writable(), { $set: changes })).matchedCount
					? json(changes)
					: missing();
			}
			case 'delete': {
				const deleted = await chats.findOneAndDelete(filter, { projection: { assets: 1 } });
				if (!deleted) return missing();
				if (deleted.assets) await removeAssets(db, owner, filter._id);
				return json({ ok: true });
			}
			case 'rate': {
				const key = `turns.${body.index}`;
				const result = await chats.updateOne(
					{ ...(await writable()), [key]: { $exists: true } },
					{ $set: { [`${key}.feedback`]: { rating: body.rating, note: body.note } } },
				);
				return result.matchedCount ? json({ ok: true }) : missing();
			}
			case 'templates':
				return json({
					items: await templates
						.find(
							{ tool: body.tool, $or: [{ owner }, { shared: true }] },
							{ projection: { owner: 0 } },
						)
						.sort({ updated: -1 })
						.limit(200)
						.toArray(),
				});
			case 'save': {
				if (body.shared && !user.admin) return json({}, 403);
				const { tool: moduleId, title: name, content, shared, kind } = body;
				const saved = await templates.insertOne({
					owner,
					tool: moduleId,
					title: name,
					content,
					shared,
					kind,
					updated,
				});
				if (shared)
					audit(requestId, owner, 'template.share', saved.insertedId.toHexString(), true);
				return json({ ok: true });
			}
			case 'remove': {
				const removed = await templates.findOneAndDelete(
					{
						_id: filter._id,
						...(user.admin ? { $or: [{ owner }, { shared: true }] } : { owner }),
					},
					{ projection: { shared: 1 } },
				);
				if (removed?.shared) audit(requestId, owner, 'template.remove', body.id, true);
				return removed ? json({ ok: true }) : missing();
			}
			default:
				return json({}, 400);
		}
	});
}
