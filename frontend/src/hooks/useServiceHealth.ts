'use client';

import { useCallback, useEffect, useState } from 'react';

type Providers = Record<
	'chat' | 'tts' | 'stt' | 'image',
	'openai' | 'gemini' | 'anthropic' | 'gwai'
>;

export interface IServiceState {
	search_missing?: string[];
	video_missing?: string[];
	video_provider?: 'storyboard' | 'gemini';
	provider?: string;
	providers?: Providers;
	online: boolean;
	configured: boolean;
	missing: string[];
	capabilities?: string[];
	initialized?: boolean;
}

export interface IHealthSnapshot {
	backend: IServiceState;
	rag: IServiceState;
	updatedAt: number;
}

const DEFAULT_STATE: IServiceState = {
	online: false,
	configured: false,
	missing: [],
};

const CACHE_TTL_MS = 30000;
let cachedSnapshot: IHealthSnapshot | null = null;
let inflightPromise: Promise<IHealthSnapshot> | null = null;

async function fetchOne(url: string): Promise<IServiceState> {
	try {
		const res = await fetch(url, { cache: 'no-store' });
		if (!res.ok) return { ...DEFAULT_STATE };
		const data = (await res.json()) as {
			providers?: Providers;
			search_missing?: string[];
			video_missing?: string[];
			video_provider?: IServiceState['video_provider'];
			provider?: string;
			configured?: boolean;
			missing?: string[];
			capabilities?: string[];
			initialized?: boolean;
		};
		return {
			online: true,
			providers: data.providers,
			search_missing: data.search_missing,
			video_missing: data.video_missing,
			video_provider: data.video_provider,
			provider: data.provider,
			configured: Boolean(data.configured),
			missing: Array.isArray(data.missing) ? data.missing : [],
			capabilities: Array.isArray(data.capabilities) ? data.capabilities : undefined,
			initialized: data.initialized,
		};
	} catch {
		return { ...DEFAULT_STATE };
	}
}

async function fetchHealth(force = false): Promise<IHealthSnapshot> {
	if (!force && cachedSnapshot && Date.now() - cachedSnapshot.updatedAt < CACHE_TTL_MS) {
		return cachedSnapshot;
	}
	if (!force && inflightPromise) return inflightPromise;

	inflightPromise = Promise.all([
		fetchOne('/api/backend/health'),
		fetchOne('/api/rag/health'),
	]).then(([backend, rag]) => {
		const snapshot: IHealthSnapshot = { backend, rag, updatedAt: Date.now() };
		cachedSnapshot = snapshot;
		inflightPromise = null;
		return snapshot;
	});
	return inflightPromise;
}

export default function useServiceHealth() {
	const [snapshot, setSnapshot] = useState<IHealthSnapshot>(
		() => cachedSnapshot || { backend: DEFAULT_STATE, rag: DEFAULT_STATE, updatedAt: 0 },
	);
	const [loading, setLoading] = useState<boolean>(!cachedSnapshot);

	const refresh = useCallback(async (force = true) => {
		setLoading(true);
		const next = await fetchHealth(force);
		setSnapshot(next);
		setLoading(false);
	}, []);

	useEffect(() => {
		let mounted = true;
		fetchHealth(false)
			.then((next) => {
				if (mounted) {
					setSnapshot(next);
					setLoading(false);
				}
			})
			.catch(() => {
				if (mounted) setLoading(false);
			});
		return () => {
			mounted = false;
		};
	}, []);

	return {
		backend: snapshot.backend,
		rag: snapshot.rag,
		loading,
		refresh,
	};
}

export function moduleHealth(id: string, service: IServiceState) {
	const requirements: Record<string, string[]> = {
		'segment-inpaint': ['HUB_SERVICE_TOKEN'],
		video: ['HUB_SERVICE_TOKEN', ...(service.video_missing ?? ['GEMINI_KEY'])],
		'rag-chat-bot': ['HUB_SERVICE_TOKEN', ...(service.search_missing ?? service.missing)],
	};
	if (service.providers) {
		const features: Record<string, keyof Providers> = {
			'text-to-speech': 'tts',
			'speech-recognition': 'stt',
			photo: 'image',
			'sketch-to-image': 'image',
			'replace-object': 'image',
		};
		const provider = service.providers[features[id] || 'chat'];
		const keys = {
			gemini: 'GEMINI_KEY',
			openai: 'OPENAI_TOKEN',
			anthropic: 'ANTHROPIC_API_KEY',
			gwai: 'GWAI_API_KEY',
		};
		requirements[id] = ['HUB_SERVICE_TOKEN', keys[provider]];
	}
	const required = requirements[id];
	if (!required) return service;
	return {
		...service,
		missing: service.missing.filter((key) => required.includes(key)),
		configured: service.online && required.every((key) => !service.missing.includes(key)),
	};
}
