import { NextRequest, NextResponse } from 'next/server';
import { memberId } from '@/server/knowledge';
import { listAccounts, updateAccount } from '@/server/accounts';
import { audit, currentUser, observe } from '@/server/requests';

const denied = () => NextResponse.json({ error: 'Access denied' }, { status: 403 });

export function GET(req: NextRequest) {
	return observe('/api/account', async () => {
		const user = await currentUser(req);
		if (!user) return denied();
		return NextResponse.json({
			id: user.id,
			admin: user.admin,
			managed: user.managed,
			accounts: user.admin
				? (await listAccounts()).map((account) => ({
						...account,
						memberId: memberId(account.id),
					}))
				: [],
		});
	});
}

export function POST(req: NextRequest) {
	return observe('/api/account', async (requestId) => {
		const origin = process.env.NEXTAUTH_URL;
		if (
			!origin ||
			req.headers.get('origin') !== new URL(origin).origin ||
			req.headers.get('content-type')?.split(';')[0] !== 'application/json'
		)
			return denied();
		const size = Number(req.headers.get('content-length'));
		if (!Number.isSafeInteger(size) || size < 1 || size > 4096) return denied();
		const user = await currentUser(req);
		if (!user) return denied();
		const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
		if (
			typeof body?.action !== 'string' ||
			typeof body.id !== 'string' ||
			(body.password !== undefined && typeof body.password !== 'string') ||
			(body.current !== undefined && typeof body.current !== 'string')
		)
			return denied();
		let ok = false;
		try {
			ok = await updateAccount(user, body.action, body.id, body.password, body.current);
		} finally {
			if (['lock', 'unlock', 'reset', 'revoke'].includes(body.action))
				audit(requestId, user.id, `account.${body.action}`, body.id, ok);
		}
		if (!ok) return denied();
		return NextResponse.json({ ok });
	});
}
