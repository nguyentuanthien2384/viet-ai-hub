import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// A load balancer needs a status, never names of missing secrets or upstream bodies.
export async function GET() {
	const secret = process.env.HUB_SERVICE_TOKEN;
	let ready = false;
	if (secret && secret.length >= 32 && (process.env.NEXTAUTH_SECRET || '').length >= 32) {
		const targets = [
			process.env.BACKEND_URL || 'http://127.0.0.1:5001',
			process.env.RAG_URL || 'http://127.0.0.1:5002',
		];
		try {
			const checks = await Promise.all(
				targets.map(async (root) => {
					const response = await fetch(`${root.replace(/\/$/, '')}/ready`, {
						cache: 'no-store',
						redirect: 'error',
						headers: { 'X-Hub-Service': secret },
						signal: AbortSignal.timeout(5000),
					});
					return (
						response.ok &&
						((await response.json()) as { ready?: boolean }).ready === true
					);
				}),
			);
			ready = checks.every(Boolean);
		} catch {
			ready = false;
		}
	}
	return NextResponse.json(
		{ ready },
		{
			status: ready ? 200 : 503,
			headers: { 'Cache-Control': 'no-store' },
		},
	);
}
