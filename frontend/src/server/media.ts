import { Db, GridFSBucket, ObjectId } from 'mongodb';
import { finished } from 'node:stream/promises';

const bucketName = 'media';
export const bucket = (db: Db) => new GridFSBucket(db, { bucketName });
export type MediaType = 'photo' | 'text-to-speech';
type FileInfo = {
	length: number;
	metadata: { owner: string; tool: MediaType; mime: string; expires?: Date; item?: ObjectId };
};
const files = (db: Db) => db.collection<FileInfo>('media.files');

export function mediaType(data: Buffer) {
	if (data.length < 12) return undefined;
	const signature = data.toString('hex', 0, 8);
	if (
		signature === '89504e470d0a1a0a' &&
		data.length >= 45 &&
		data.toString('latin1', 12, 16) === 'IHDR' &&
		data.subarray(-8).toString('hex') === '49454e44ae426082' &&
		[16, 20].every(
			(offset) => data.readUInt32BE(offset) > 0 && data.readUInt32BE(offset) <= 8192,
		)
	)
		return 'image/png';
	if (signature.startsWith('ffd8ff') && data.subarray(-2).toString('hex') === 'ffd9')
		return 'image/jpeg';
	if (data.toString('latin1', 0, 4) === 'RIFF' && data.readUInt32LE(4) + 8 === data.length) {
		const kind = data.toString('latin1', 8, 16);
		if (['WEBPVP8 ', 'WEBPVP8X', 'WEBPVP8L'].includes(kind)) return 'image/webp';
		if (kind === 'WAVEfmt ' && data.length > 44) return 'audio/wav';
	}
	if (
		data.length > 32 &&
		((data.toString('latin1', 0, 3) === 'ID3' && [2, 3, 4].includes(data[3])) ||
			(data[0] === 255 && [226, 227, 242, 243, 250, 251].includes(data[1])))
	)
		return 'audio/mpeg';
	return undefined;
}

export async function removeAssets(db: Db, owner: string, item: ObjectId) {
	const store = bucket(db);
	const assets = await files(db)
		.find({ 'metadata.owner': owner, 'metadata.item': item }, { projection: { _id: 1 } })
		.toArray();
	await Promise.all(assets.map((a) => store.delete(a._id)));
}

// A short-lived staging area allows each image to fit through the 20 MiB proxy.
// A TTL index on GridFS files alone would strand their binary chunks.
export async function stage(db: Db, owner: string, mime: string, data: Buffer) {
	const store = bucket(db);
	const stale = await files(db)
		.find({ 'metadata.expires': { $lt: new Date() } }, { projection: { _id: 1 } })
		.limit(8)
		.toArray();
	await Promise.all(
		stale.map(async (file) => {
			const expired = await files(db).findOneAndUpdate(
				{ _id: file._id, 'metadata.expires': { $lt: new Date() } },
				{
					$set: {
						'metadata.expires': new Date(Date.now() + 60000),
						'metadata.discard': true,
					},
				},
			);
			if (expired) await store.delete(file._id);
		}),
	);
	const tool: MediaType = mime.startsWith('image/') ? 'photo' : 'text-to-speech';
	const expires = new Date(Date.now() + 3600000);
	const stream = store.openUploadStream(tool, { metadata: { owner, mime, tool, expires } });
	const result = finished(stream);
	stream.end(data);
	try {
		await result;
		return stream.id;
	} catch (err) {
		await db.collection('media.chunks').deleteMany({ files_id: stream.id });
		throw err;
	}
}

export async function attachAssets(
	db: Db,
	owner: string,
	item: ObjectId,
	tool: MediaType,
	assets: ObjectId[],
) {
	const filter = {
		'metadata.owner': owner,
		'metadata.tool': tool,
		_id: { $in: assets },
		'metadata.expires': { $gt: new Date() },
		'metadata.discard': { $ne: true },
		'metadata.item': { $exists: false },
	};
	const result = await files(db).updateMany(filter, {
		$set: { 'metadata.item': item },
		$unset: { 'metadata.expires': '' },
	});
	if (result.modifiedCount !== assets.length) {
		await removeAssets(db, owner, item);
		return false;
	}
	return true;
}

export async function ownedAsset(db: Db, owner: string, id: ObjectId) {
	const file = await files(db).findOne({
		_id: id,
		'metadata.owner': owner,
		'metadata.item': { $exists: true },
	});
	if (!file?.metadata.item) return null;
	const published = await db
		.collection('conversations')
		.findOne({ _id: file.metadata.item, owner, assets: id }, { projection: { _id: 1 } });
	return published ? file : null;
}
