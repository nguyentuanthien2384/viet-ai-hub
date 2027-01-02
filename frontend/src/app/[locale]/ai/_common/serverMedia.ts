import axios from 'axios';
import { get, keys, set } from 'idb-keyval';
import type { Thread, Turn } from './useLibrary';

export function imageMime(image: string) {
	if (image.startsWith('/9j/')) return 'image/jpeg';
	if (image.startsWith('UklGR')) return 'image/webp';
	return 'image/png';
}
function imageBlob(image: string) {
	const data = Uint8Array.from(atob(image), (ch) => ch.charCodeAt(0));
	return new Blob([data], { type: imageMime(image) });
}
async function downloadAsset(id: string) {
	const response = await axios.get<Blob>('/api/media', { params: { id }, responseType: 'blob' });
	return response.data;
}
function encode(blob: Blob) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve((reader.result as string).split(',')[1]);
		reader.onerror = () => reject(Error('Media decode failed'));
		reader.readAsDataURL(blob);
	});
}
export async function readMedia(item: Thread) {
	if (!item.assets?.length || !item.turns[0]) throw Error('Missing media');
	const turn: Turn = { ...item.turns[0] };
	if (item.tool === 'text-to-speech') turn.audio = await downloadAsset(item.assets[0]);
	else {
		const images = await Promise.all(
			item.assets.map(async (id) => encode(await downloadAsset(id))),
		);
		[turn.image] = images;
		if (images.length > 1) turn.images = images;
	}
	return { ...item, turns: [turn] };
}

export async function publish(item: Thread, owner: string, importId?: string) {
	const { tool, title, pinned, updated } = item;
	const turn = item.turns[0];
	const images = turn.images || (turn.image ? [turn.image] : []);
	const count = turn.audio ? 1 : images.length;
	if (!count || count > 4) throw Error('Invalid media');
	const assets: string[] = [];
	for (let i = 0; i < count; i += 1) {
		const blob = turn.audio || imageBlob(images[i]);
		// Bound peak memory for image batches and keep the provider's order.
		// eslint-disable-next-line no-await-in-loop
		const result = await axios.post<{ id: string }>('/api/media', blob, {
			headers: { 'Content-Type': blob.type, 'X-Library-Owner': owner },
		});
		assets.push(result.data.id);
	}
	const result = await axios.post<{ id: string }>('/api/library', {
		action: 'publish',
		tool,
		title,
		pinned,
		assets,
		question: turn.question,
		importId,
		updated,
	});
	return result.data.id;
}

export async function legacyItems(key: string) {
	const prefix = `${key}/meta/`;
	const all = await keys<string>();
	const markers = new Set(all);
	return all
		.filter((k) => typeof k === 'string' && k.startsWith(prefix))
		.map((k) => k.slice(prefix.length))
		.filter((id) => !markers.has(`${key}/imported/${id}`));
}

export async function copyLegacyItem(key: string, id: string, owner: string, tool: string) {
	const item = await get<Thread>(`${key}/${id}`);
	if (!item || item.tool !== tool || item._id !== id) throw Error('Missing local item');
	const serverId = await publish(item, owner, id);
	// Leave the user's local copy intact. A unique server key also deduplicates interrupted imports.
	await set(`${key}/imported/${id}`, serverId);
}
