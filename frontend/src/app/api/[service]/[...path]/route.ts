import { createHash } from 'node:crypto';
import { getToken } from 'next-auth/jwt';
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
const failure = (status: number, error: string) => NextResponse.json({ error }, { status });

async function proxy(req: NextRequest, { params }: Context) {
	const { service, path } = await params;
	const isRag = service === 'rag';
	if (!isRag && service !== 'backend') return failure(404, 'Unknown service');
	const route = path.join('/');
	const health = route === 'health' && req.method === 'GET';
	const headers = new Headers();
	if (!health) {
		if (req.method !== 'POST' || !allowed.has(`/api/${service}/${route}`))
			return failure(404, 'Unknown endpoint');
		if (!process.env.NEXTAUTH_SECRET) return failure(503, 'Authentication is not configured');
		const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
		if (typeof token?.hubUser !== 'string') return failure(401, 'Sign in required');
		const secret = process.env.HUB_SERVICE_TOKEN;
		if (!secret || secret.length < 32)
			return failure(503, 'Service authentication is not configured');
		if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
			return failure(415, 'JSON required');
		const size = Number(req.headers.get('content-length'));
		if (!Number.isSafeInteger(size) || size <= 0)
			return failure(411, 'Content length required');
		if (size > (isRag ? 2 : 20) * 1024 * 1024) return failure(413, 'Payload too large');
		headers.set('Content-Type', 'application/json');
		headers.set('X-Hub-Service', secret);
		headers.set('X-Hub-User', createHash('sha256').update(token.hubUser).digest('hex'));
	}
	const root = isRag
		? process.env.RAG_URL || 'http://127.0.0.1:5002'
		: process.env.BACKEND_URL || 'http://127.0.0.1:5001';
	const defaultTimeout = imageRoutes.has(route) ? 250000 : 120000;
	const timeout = route === 'video' ? 290000 : defaultTimeout;
	const target = `${root.replace(/\/$/, '')}${isRag ? '/api' : ''}/${route}`;
	try {
		const upstream = await fetch(target, {
			method: req.method,
			headers,
			cache: 'no-store',
			redirect: 'error',
			body: health ? undefined : await req.arrayBuffer(),
			signal: AbortSignal.any([req.signal, AbortSignal.timeout(health ? 5000 : timeout)]),
		});
		if (!upstream.headers.get('content-type')?.includes('application/json'))
			return failure(502, 'Invalid service response');
		const resultHeaders = new Headers({
			'Content-Type': 'application/json',
			'Cache-Control': 'no-store',
		});
		const retry = upstream.headers.get('retry-after');
		if (retry) resultHeaders.set('Retry-After', retry);
		return new Response(upstream.body, { status: upstream.status, headers: resultHeaders });
	} catch {
		return failure(502, 'Service unavailable');
	}
}
export { proxy as GET, proxy as POST };
