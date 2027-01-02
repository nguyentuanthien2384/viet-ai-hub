import { AxiosError, AxiosHeaders } from 'axios';
import type { Input, Output } from './client';

type Metrics = { input?: number; output?: number };
export type Progress = { text: string; tokens: number; speed: number; estimated: boolean };
type StreamPath = 'chat' | 'lang-chain-chat' | 'generate-jd';
type Result<K extends StreamPath> = Exclude<Output<K>, { ok: true }>;
function error(status: number, code?: string) {
	return new AxiosError('AI request failed', undefined, undefined, undefined, {
		status,
		statusText: 'Request failed',
		headers: {},
		config: { headers: new AxiosHeaders() },
		data: { code },
	});
}

function preview(text: string) {
	if (!text.trimStart().startsWith('{')) return text.replace('---JD_SPLIT---', '\n\n');
	return Array.from(text.matchAll(/"(?:formal|friendly)"\s*:\s*"((?:\\.|[^"\\])*)/g), (match) => {
		try {
			return JSON.parse(`"${match[1]}"`) as string;
		} catch {
			return '';
		}
	}).join('\n\n');
}

export async function complete<K extends StreamPath>(
	path: K,
	body: Input<K>,
	signal: AbortSignal,
	update: (progress: Progress) => void,
	code = false,
) {
	const res = await fetch(`/api/backend/ai-demos/${path}`, {
		method: 'POST',
		signal,
		headers: {
			'Content-Type': 'application/json',
			Accept: 'text/event-stream',
			...(code && { 'X-Module': 'code' }),
		},
		body: JSON.stringify(body),
	});
	if (!res.ok) {
		const details = (await res.json().catch(() => ({}))) as { code?: string };
		throw error(res.status, details.code);
	}
	if (res.headers.has('X-Quota-Warning')) window.dispatchEvent(new Event('hub-quota'));
	if (!res.headers.get('content-type')?.includes('text/event-stream'))
		return (await res.json()) as Result<K>;
	if (!res.body) throw error(502);
	const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
	const start = performance.now();
	let pending = '';
	let text = '';
	let last = 0;
	let done: Result<K> | undefined;
	const show = (usage?: Metrics) => {
		const tokens = usage?.output ?? Math.ceil(text.length / 4);
		update({
			text: path === 'generate-jd' ? preview(text) : text,
			tokens,
			speed: Math.round((tokens * 1000) / Math.max(100, performance.now() - start)),
			estimated: usage?.output === undefined,
		});
	};
	const consume = (frame: string) => {
		const data = JSON.parse(frame.slice(6)) as {
			delta?: string;
			error?: boolean;
			code?: string;
			done?: Result<K>;
			usage?: Metrics;
		};
		if (data.error) throw error(502, data.code);
		if (data.delta) {
			text += data.delta;
			if (performance.now() - last > 50) {
				show();
				last = performance.now();
			}
		}
		if (data.done) {
			done = data.done;
			show(data.usage);
		}
	};
	try {
		while (!signal.aborted) {
			// eslint-disable-next-line no-await-in-loop
			const part = await reader.read();
			if (part.done) break;
			pending += part.value;
			const frames = pending.split('\n\n');
			pending = frames.pop() || '';
			frames.forEach(consume);
		}
	} finally {
		reader.releaseLock();
	}
	if (!done) throw error(502, 'PROVIDER_INCOMPLETE');
	return done;
}
