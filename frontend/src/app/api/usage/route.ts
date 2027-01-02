import { NextRequest, NextResponse } from 'next/server';
import { currentUser, observe } from '@/server/requests';
import { report } from '@/server/usage';

export function GET(req: NextRequest) {
	return observe('/api/usage', async () => {
		const user = await currentUser(req);
		if (!user) return NextResponse.json({}, { status: 401 });
		return NextResponse.json(await report(user.id, user.admin));
	});
}
