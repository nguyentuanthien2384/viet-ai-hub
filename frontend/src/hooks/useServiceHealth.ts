'use client';

import { useCallback, useEffect, useState } from 'react';

export interface IServiceState {
	online: boolean;
	configured?: boolean;
	features?: Record<string, boolean>;
}

export interface IHealthSnapshot {
	backend: IServiceState;
	rag: IServiceState;
	updatedAt: number;
}

const DEFAULT_STATE: IServiceState = {
	online: false,
	configured: false,
};

const CACHE_TTL_MS = 30000;
let cachedSnapshot: IHealthSnapshot | null = null;
let inflightPromise: Promise<IHealthSnapshot> | null = null;

async function fetchOne(url: string): Promise<IServiceState> {
	try {
		const res = await fetch(url, { cache: 'no-store' });
		if (!res.ok) return { ...DEFAULT_STATE };
		const data = (await res.json()) as IServiceState;
		return { online: true, configured: data.configured, features: data.features };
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
	const features: Record<string, string> = {
		'segment-inpaint': 'segment',
		video: 'video',
		'rag-chat-bot': 'search',
		'text-to-speech': 'tts',
		'speech-recognition': 'stt',
		photo: 'image',
		'sketch-to-image': 'image',
		'replace-object': 'image',
	};
	return {
		...service,
		configured: service.features?.[features[id] || 'chat'] ?? service.configured,
	};
}
