import { NextRequest, NextResponse } from 'next/server';
import { Readable } from 'node:stream';
import { ObjectId } from 'mongodb';
import { database } from '@/server/accounts';
import { currentUser, observe } from '@/server/requests';
import { bucket, mediaType, ownedAsset, stage } from '@/server/media';

const fail = (status: number) => NextResponse.json({ error: 'Media unavailable' }, { status });

export function POST(req: NextRequest) {
	return observe('/api/media', async () => {
		const origin = process.env.NEXTAUTH_URL;
		if (!origin || req.headers.get('origin') !== new URL(origin).origin) return fail(403);
		const user = await currentUser(req);
		if (!user) return fail(401);
		// Prevent an old tab from importing local data after the active account changed.
		if (req.headers.get('X-Library-Owner') !== user.id) return fail(403);
		const length = Number(req.headers.get('content-length'));
		if (!Number.isSafeInteger(length) || length < 1 || length > 18000000) return fail(413);
		const store = await database();
		if (!store) return fail(503);
		const data = Buffer.from(await req.arrayBuffer());
		const mime = mediaType(data);
		if (!mime || data.length !== length || req.headers.get('content-type') !== mime)
			return fail(415);
		const id = await stage(store.db, user.id, mime, data);
		return NextResponse.json({ id }, { status: 201 });
	});
}

export function GET(req: NextRequest) {
	return observe('/api/media', async () => {
		const user = await currentUser(req);
		if (!user) return fail(401);
		const key = req.nextUrl.searchParams.get('id');
		if (!key || !/^[a-f0-9]{24}$/.test(key)) return fail(404);
		const store = await database();
		if (!store) return fail(503);
		const id = new ObjectId(key);
		const file = await ownedAsset(store.db, user.id, id);
		if (!file) return fail(404);
		const stream = bucket(store.db).openDownloadStream(id);
		return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
			headers: {
				'Content-Type': file.metadata.mime,
				'Content-Length': String(file.length),
				'X-Content-Type-Options': 'nosniff',
				'Cross-Origin-Resource-Policy': 'same-origin',
				'Content-Disposition': 'attachment',
			},
		});
	});
}
