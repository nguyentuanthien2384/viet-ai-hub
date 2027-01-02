import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { del, get, keys, set } from 'idb-keyval';
import type { Answer, Tool } from '@/apiCalls/ai-demos/conversation';
import { readMedia, publish, legacyItems, copyLegacyItem } from './serverMedia';

export type Turn = Answer & {
	question: string;
	feedback?: { rating: string; note: string };
	stats?: string;
};
export type Item = {
	_id: string;
	title: string;
	pinned: boolean;
	version: number;
	updated: string;
};
export type Thread = Item & { assets?: string[]; turns: Turn[]; tool: string; unsaved?: boolean };
export type Template = {
	_id: string;
	title: string;
	shared: boolean;
	content: string;
	kind: 'jd' | 'prompt';
};
type Page = { items: Item[]; owner: string; managed: boolean; admin: boolean };
export async function request<T>(params: object) {
	const { data } = await axios.post<T>('/api/library', params);
	return data;
}

// Native dialogs require an explicit response before a deletion or a report.
const confirmAction = (message: string) => {
	// eslint-disable-next-line no-alert
	return window.confirm(message);
};
const readInput = (message: string, value?: string) => {
	// eslint-disable-next-line no-alert
	return window.prompt(message, value);
};

export default function useLibrary(tool: Tool | 'lang-chain-chat', en: boolean, slot = '') {
	const media = tool === 'photo' || tool === 'text-to-speech';
	const [active, select] = useState<Thread | null>(null);
	const [page, setPage] = useState<Page>();
	const [busy, setBusy] = useState(true);
	const [legacy, setLegacy] = useState<string[]>([]);
	const [importing, setImporting] = useState(false);
	const [issue, fail] = useState('');
	const [templates, setTemplates] = useState<Template[]>([]);
	const [q, search] = useState('');
	const [offset, more] = useState(0);
	const current = useRef(0);
	const prefix = `hub.${tool}.${slot}.`;
	const key = prefix + (page?.owner || '');
	const warning = en
		? 'Could not save changes. Export your work before reloading.'
		: 'Không lưu được thay đổi. Hãy xuất nội dung trước khi tải lại.';
	const loadError = en ? 'Could not load history.' : 'Không thể tải lịch sử.';
	const refresh = useCallback(
		async (query: string, start: number) => {
			const data = await request<Page>({ action: 'list', tool, q: query, offset: start });
			if (media && !data.managed) {
				const base = `${prefix + data.owner}/`;
				const names = (await keys<string>()).filter(
					(k) => typeof k === 'string' && k.startsWith(`${base}meta/`),
				);
				const list = await Promise.all(names.map((k) => get<Item>(k)));
				data.items = list
					.filter(
						(item): item is Item =>
							!!item && item.title.toLowerCase().includes(query.toLowerCase()),
					)
					.sort(
						(a, b) =>
							Number(b.pinned) - Number(a.pinned) ||
							b.updated.localeCompare(a.updated),
					)
					.slice(start, start + 50);
			}
			return data;
		},
		[tool, media, prefix],
	);
	const fetchThread = useCallback(
		async (id: string, owner: string, managed: boolean) => {
			const item =
				media && !managed
					? await get<Thread>(`${prefix + owner}/${id}`)
					: await request<Thread>({ action: 'open', id });
			if (!item || item.tool !== tool) throw Error('Invalid thread');
			return media && managed ? readMedia(item) : item;
		},
		[media, prefix, tool],
	);
	useEffect(() => {
		let live = true;
		const generation = current.current;
		refresh('', 0)
			.then(async (data) => {
				if (!live) return;
				setPage(data);
				if (media && data.managed)
					legacyItems(prefix + data.owner)
						.then((items) => {
							if (live) setLegacy(items);
						})
						.catch(() => undefined);
				const id = sessionStorage.getItem(prefix + data.owner);
				if (
					id &&
					!media &&
					data.managed &&
					!(tool === 'chat-bot' && sessionStorage.getItem('hub.quickPrompt'))
				) {
					const item = await fetchThread(id, data.owner, data.managed);
					if (live && generation === current.current) select(item);
				}
			})
			.catch(() => {
				if (live) fail(loadError);
			})
			.finally(() => {
				if (live) setBusy(false);
			});
		return () => {
			live = false;
		};
	}, [refresh, prefix, tool, media, fetchThread, loadError]);
	const reset = () => {
		current.current += 1;
		sessionStorage.removeItem(key);
		select(null);
		fail('');
	};
	const reload = async (query = q, start = offset) => {
		try {
			setPage(await refresh(query, start));
			search(query);
			more(start);
		} catch {
			fail(loadError);
		}
	};
	const importLegacy = async () => {
		if (!media || !page?.managed || busy || !legacy.length) return;
		setBusy(true);
		setImporting(true);
		fail('');
		const skipped: string[] = [];
		for (let i = 0; i < legacy.length; i += 1) {
			try {
				// eslint-disable-next-line no-await-in-loop
				await copyLegacyItem(key, legacy[i], page.owner, tool);
			} catch {
				skipped.push(legacy[i]);
			}
			setLegacy([...skipped, ...legacy.slice(i + 1)]);
		}
		if (skipped.length) {
			fail(
				en
					? 'Some items could not be copied. Local files are intact. You can retry.'
					: 'Một số tệp chưa sao chép được. Bản trên máy vẫn còn, bạn có thể thử lại.',
			);
		}
		await reload('', 0);
		setBusy(false);
		setImporting(false);
	};
	const open = async (id: string) => {
		if (!page) return;
		const generation = current.current;
		setBusy(true);
		try {
			const item = await fetchThread(id, page.owner, page.managed);
			if (generation !== current.current) return;
			sessionStorage.setItem(key, id);
			select(item);
			fail('');
		} catch {
			fail(loadError);
		} finally {
			setBusy(false);
		}
	};
	const append = async (turn: Turn) => {
		const generation = current.current;
		const next: Thread = {
			_id: active?._id || '',
			title: active?.title || turn.question.slice(0, 100),
			updated: new Date().toISOString(),
			tool,
			pinned: active?.pinned || false,
			version: (active?.version || 0) + 1,
			turns: [...(active?.turns || []), turn],
		};
		try {
			if (media) {
				if (!page) throw Error('Library unavailable');
				next._id = '';
				next.title = turn.question.slice(0, 100);
				next.turns = [turn];
				next.version = 1;
				next.pinned = false;
				if (page.managed) {
					next._id = await publish(next, page.owner);
				} else {
					next._id = crypto.randomUUID();
					await set(`${key}/${next._id}`, next);
					await set(`${key}/meta/${next._id}`, { ...next, turns: undefined });
				}
			} else if (page?.managed) {
				if (active?.unsaved) throw Error('Reload required');
				const result = await request<{ id: string }>({
					action: 'append',
					tool,
					turn,
					id: active?._id || undefined,
					version: active?.version || 0,
				});
				next._id = result.id;
			}
			if (generation !== current.current) return;
			if (next._id) sessionStorage.setItem(key, next._id);
			if (next._id) await reload('', 0);
		} catch {
			next.unsaved = true;
			if (generation === current.current) fail(warning);
		}
		if (generation === current.current) select(next);
	};
	const change = async (item: Item, action: 'delete' | 'rename' | 'pin') => {
		const id = item._id;
		const fields: Partial<Item> = {};
		const deletion = media
			? ['Xóa mục này khỏi thư viện?', 'Delete this item from your library?']
			: ['Xóa cuộc trò chuyện này?', 'Delete this conversation?'];
		if (action === 'delete' && !confirmAction(deletion[Number(en)])) return;
		if (action === 'rename') {
			const title = readInput(en ? 'New name' : 'Tên mới', item.title)?.trim();
			if (!title) return;
			fields.title = title;
		}
		if (action === 'pin') fields.pinned = !item.pinned;
		try {
			if (media && !page?.managed) {
				if (action === 'delete') {
					await del(`${key}/${id}`);
					await del(`${key}/meta/${id}`);
				} else {
					await set(`${key}/${id}`, {
						...(await fetchThread(id, page?.owner || '', false)),
						...fields,
					});
					await set(`${key}/meta/${id}`, { ...item, ...fields });
				}
			} else await request({ action, id, ...fields });
			if (id === active?._id) {
				if (action === 'delete') reset();
				else select({ ...active, ...fields });
			}
			await reload();
		} catch {
			fail(warning);
		}
	};
	const rate = async (index: number, rating: string) => {
		if (!active?._id || active.unsaved) return;
		const note =
			rating === 'report'
				? readInput(en ? 'What went wrong?' : 'Mô tả lỗi trong câu trả lời')
				: '';
		if (note === null) return;
		try {
			await request({ action: 'rate', id: active._id, index, rating, note });
			select((prev) =>
				prev?._id === active._id
					? {
							...prev,
							turns: prev.turns.map((t, i) =>
								i === index ? { ...t, feedback: { rating, note } } : t,
							),
						}
					: prev,
			);
		} catch {
			fail(warning);
		}
	};
	const prompts = async () => {
		try {
			setTemplates(
				(await request<{ items: Template[] }>({ action: 'templates', tool })).items,
			);
		} catch {
			fail(loadError);
		}
	};
	const save = async (content: string, kind = 'prompt', shared = false) => {
		const title = readInput(en ? 'Template name' : 'Tên mẫu')?.trim();
		if (!title) return;
		try {
			await request({ action: 'save', tool, title, content, kind, shared });
			await prompts();
		} catch {
			fail(warning);
		}
	};
	const remove = async (id: string) => {
		if (!confirmAction(en ? 'Delete this template?' : 'Xóa mẫu này?')) return;
		try {
			await request({ action: 'remove', id });
			await prompts();
		} catch {
			fail(warning);
		}
	};
	return {
		active,
		page,
		busy,
		issue,
		reset,
		open,
		append,
		change,
		rate,
		templates,
		save,
		prompts,
		remove,
		media,
		legacyCount: legacy.length,
		importing,
		importLegacy,
		q,
		offset,
		reload,
		en,
	};
}
export type Library = ReturnType<typeof useLibrary>;
