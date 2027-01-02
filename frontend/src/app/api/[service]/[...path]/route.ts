import { memberId } from '@/server/knowledge';
import { reserveUsage } from '@/server/usage';
import { currentUser, observe } from '@/server/requests';
import { NextRequest, NextResponse } from 'next/server';
import { AI_MODULES } from '@/config/aiCatalog.config';

type Context = { params: Promise<{ service: string; path: string[] }> };
const allowed = new Set(AI_MODULES.map((m) => m.endpoint).filter(Boolean));
const imageRoutes = new Set([
	'ai-demos/generate-image',
	'ai-demos/generate-image-variation',
	'ai-demos/sketch-to-image',
	'ai-demos/replace-object',
]);
allowed.add('/api/backend/ai-demos/generate-image-variation');
allowed.add('/api/rag/knowledge');
const failure = (status: number, error: string) => NextResponse.json({ error }, { status });

async function forward(req: NextRequest, service: string, route: string, requestId: string) {
	const isRag = service === 'rag';
	if (!isRag && service !== 'backend') return failure(404, 'Unknown service');
	const health = route === 'health' && req.method === 'GET';
	const headers = new Headers({ 'X-Request-ID': requestId });
	const user = await currentUser(req);
	const secret = process.env.HUB_SERVICE_TOKEN;
	if (secret && secret.length >= 32) headers.set('X-Hub-Service', secret);
	if (!health) {
		if (req.method !== 'POST' || !allowed.has(`/api/${service}/${route}`))
			return failure(404, 'Unknown endpoint');
		if (!process.env.NEXTAUTH_SECRET) return failure(503, 'Authentication is not configured');
		if (!user) return failure(401, 'Sign in required');
		if (!secret || secret.length < 32)
			return failure(503, 'Service authentication is not configured');
		if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
			return failure(415, 'JSON required');
		const size = Number(req.headers.get('content-length'));
		if (!Number.isSafeInteger(size) || size <= 0)
			return failure(411, 'Content length required');
		if (size > (isRag && !['knowledge', 'video'].includes(route) ? 2 : 20) * 1024 * 1024)
			return failure(413, 'Payload too large');
		if (isRag && route === 'knowledge' && user.admin) {
			const origin = process.env.NEXTAUTH_URL;
			if (!origin || req.headers.get('origin') !== new URL(origin).origin)
				return failure(403, 'Invalid origin');
		}
		if (isRag && user.admin && ['knowledge', 'search'].includes(route))
			headers.set('X-Hub-Admin', '1');
		if (req.headers.get('accept') === 'text/event-stream' && !isRag)
			headers.set('Accept', 'text/event-stream');
		headers.set('Content-Type', 'application/json');
		headers.set('X-Hub-User', memberId(user.id));
	}
	const root = isRag
		? process.env.RAG_URL || 'http://127.0.0.1:5002'
		: process.env.BACKEND_URL || 'http://127.0.0.1:5001';
	const defaultTimeout = imageRoutes.has(route) ? 250000 : 120000;
	const timeout = route === 'video' ? 290000 : defaultTimeout;
	const target = `${root.replace(/\/$/, '')}${isRag ? '/api' : ''}/${route}`;
	try {
		const body = health ? undefined : await req.arrayBuffer();
		const moduleId =
			route === 'ai-demos/chat' && req.headers.get('x-module') === 'code'
				? 'code'
				: route.split('/').pop() || 'unknown';
		const ticket =
			user && !health && route !== 'knowledge' ? await reserveUsage(user.id, moduleId) : null;
		if (ticket === false) return NextResponse.json({ code: 'PERIOD_LIMIT' }, { status: 429 });
		const upstream = await fetch(target, {
			method: req.method,
			headers,
			cache: 'no-store',
			redirect: 'error',
			body,
			signal: AbortSignal.any([req.signal, AbortSignal.timeout(health ? 5000 : timeout)]),
		});
		const streaming =
			headers.has('Accept') &&
			upstream.headers.get('content-type')?.includes('text/event-stream');
		if (!streaming && !upstream.headers.get('content-type')?.includes('application/json'))
			return failure(502, 'Invalid service response');
		if (health) {
			const data = (await upstream.json()) as {
				status?: string;
				configured?: boolean;
				missing?: string[];
				search_missing?: string[];
				video_missing?: string[];
				video_provider?: string;
				image_seed?: boolean;
				providers?: Record<string, string>;
			};
			if (!upstream.ok || data?.status !== 'ok') return failure(502, 'Service unavailable');
			const summary = { service, status: 'ok' };
			if (!user) return NextResponse.json(summary);
			if (user.admin && req.nextUrl.searchParams.get('details') === '1')
				return NextResponse.json(data);
			const keys: Record<string, string> = {
				openai: 'OPENAI_TOKEN',
				gemini: 'GEMINI_KEY',
				anthropic: 'ANTHROPIC_API_KEY',
				gwai: 'GWAI_API_KEY',
			};
			const usable =
				Array.isArray(data.missing) && !data.missing.includes('HUB_SERVICE_TOKEN');
			const available = isRag
				? {
						search: usable && data.search_missing?.length === 0,
						video: usable && data.video_missing?.length === 0,
						segment: usable,
						narration: data.video_provider === 'storyboard',
					}
				: Object.fromEntries(
						['chat', 'image', 'tts', 'stt'].map((kind) => {
							const key = keys[data.providers?.[kind] || ''];
							return [kind, Boolean(usable && key && !data.missing?.includes(key))];
						}),
					);
			return NextResponse.json({
				...summary,
				configured: data.configured === true,
				features: { ...available, seed: data.image_seed === true },
			});
		}
		const resultHeaders = new Headers({
			'Content-Type': 'application/json',
			'Cache-Control': 'no-store',
		});
		const engine = upstream.headers.get('x-ai-provider') || 'unknown';
		const cached = upstream.headers.get('x-ai-cache') === 'hit';
		const provider = /^[a-z0-9-]{1,30}$/.test(engine) ? engine : 'unknown';
		const input = [
			'speech-to-text',
			'segment-data',
			'video',
			'sketch-to-image',
			'replace-object',
			'generate-image-variation',
		].includes(moduleId)
			? 0
			: Math.ceil((body?.byteLength || 0) / 4);
		if (ticket?.warning) resultHeaders.set('X-Quota-Warning', '1');
		if (streaming && upstream.body) {
			resultHeaders.set('Content-Type', 'text/event-stream; charset=utf-8');
			resultHeaders.set('X-Accel-Buffering', 'no');
			resultHeaders.set('Content-Encoding', 'identity');
			let pending = '';
			const decoder = new TextDecoder();
			const stream = upstream.body.pipeThrough(
				new TransformStream<Uint8Array, Uint8Array>({
					async transform(chunk, controller) {
						pending += decoder.decode(chunk, { stream: true });
						const events = pending.split('\n\n');
						pending = events.pop() || '';
						const metric = events.find((e) => e.startsWith('data: {"metrics":'));
						if (ticket && metric) {
							const { metrics: m } = JSON.parse(metric.slice(6)) as {
								metrics: { input?: number; output?: number; chars: number };
							};
							await ticket
								.record(
									provider,
									m.input ?? input,
									m.output ?? Math.ceil(m.chars / 4),
									m.input === undefined || m.output === undefined,
								)
								.catch(() => undefined);
						}
						controller.enqueue(chunk);
					},
				}),
			);
			return new Response(stream, { headers: resultHeaders });
		}
		if (ticket)
			await ticket
				.record(
					provider,
					upstream.ok ? input : 0,
					Math.ceil(Number(upstream.headers.get('x-output-chars') || 0) / 4),
					true,
					cached,
				)
				.catch(() => undefined);
		const retry = upstream.headers.get('retry-after');
		if (retry) resultHeaders.set('Retry-After', retry);
		return new Response(upstream.body, { status: upstream.status, headers: resultHeaders });
	} catch {
		return failure(502, 'Service unavailable');
	}
}

async function proxy(req: NextRequest, { params }: Context) {
	const { service, path } = await params;
	const route = path.join('/');
	const name = `/api/${service}/${route}`;
	const known = allowed.has(name) || ['/api/backend/health', '/api/rag/health'].includes(name);
	return observe(known ? name : 'unmatched', (id) => forward(req, service, route, id));
}
export { proxy as GET, proxy as POST };
