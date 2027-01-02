import { randomUUID } from 'node:crypto';
import { getToken } from 'next-auth/jwt';
import { NextRequest, NextResponse } from 'next/server';
import { activeUser } from '@/server/accounts';
import { reportFailure } from '@/server/tracking.mjs';
import { memberId } from './knowledge';

export function audit(
	requestId: string,
	actor: string,
	action: string,
	target: string,
	ok: boolean,
) {
	process.stdout.write(
		`${JSON.stringify({
			event: 'admin_audit',
			service: 'frontend',
			timestamp: new Date().toISOString(),
			requestId,
			actor: memberId(actor),
			action,
			target: memberId(target),
			ok,
		})}\n`,
	);
}

export async function currentUser(req: NextRequest) {
	const secret = process.env.NEXTAUTH_SECRET;
	if (!secret) return null;
	return activeUser(await getToken({ req, secret }));
}

export async function observe(route: string, run: (requestId: string) => Promise<Response>) {
	const requestId = randomUUID();
	const start = performance.now();
	let response: Response;
	try {
		response = await run(requestId);
	} catch {
		response = NextResponse.json({ error: 'Service unavailable' }, { status: 503 });
	}
	response.headers.set('X-Request-ID', requestId);
	response.headers.set('Cache-Control', 'private, no-store');
	reportFailure(route, response.status, requestId).catch(() => undefined);
	process.stdout.write(
		`${JSON.stringify({
			timestamp: new Date().toISOString(),
			service: 'frontend',
			event: 'request',
			requestId,
			route,
			status: response.status,
			durationMs: Math.round(performance.now() - start),
		})}\n`,
	);
	return response;
}
