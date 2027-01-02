import { NextRequest, NextResponse } from 'next/server';
import { currentUser, observe } from '@/server/requests';

export function GET(req: NextRequest) {
	return observe('/api/account/metrics', async (requestId) => {
		const user = await currentUser(req);
		if (!user?.admin) return NextResponse.json({ error: 'Access denied' }, { status: 403 });
		const secret = process.env.HUB_SERVICE_TOKEN;
		if (!secret || secret.length < 32)
			return NextResponse.json({ error: 'Unavailable' }, { status: 503 });
		const totals = await Promise.all(
			[
				process.env.BACKEND_URL || 'http://127.0.0.1:5001',
				process.env.RAG_URL || 'http://127.0.0.1:5002',
			].map(async (root) => {
				const res = await fetch(`${root.replace(/\/$/, '')}/metrics`, {
					headers: { 'X-Hub-Service': secret, 'X-Request-ID': requestId },
					cache: 'no-store',
					signal: AbortSignal.timeout(5000),
					redirect: 'error',
				});
				if (!res.ok) throw Error('Metrics unavailable');
				return res.json() as Promise<unknown>;
			}),
		);
		return NextResponse.json({ backend: totals[0], rag: totals[1] });
	});
}
