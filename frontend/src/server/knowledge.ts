import { createHash } from 'node:crypto';
import { z } from 'zod';

export function memberId(owner: string) {
	return createHash('sha256').update(owner).digest('hex');
}

// Always resolve effective access on the server. The user can lose access between turns.
export async function readableGroups(owner: string) {
	const secret = process.env.HUB_SERVICE_TOKEN;
	if (!secret || secret.length < 32) throw Error('Missing service credentials');
	const base = process.env.RAG_URL || 'http://127.0.0.1:5002';
	const res = await fetch(new URL('/api/knowledge/access', base), {
		headers: { 'X-Hub-Service': secret, 'X-Hub-User': memberId(owner) },
		cache: 'no-store',
		redirect: 'error',
		signal: AbortSignal.timeout(5000),
	});
	if (!res.ok) throw Error('Knowledge permissions unavailable');
	const data = z.object({ groups: z.array(z.string().max(64)) }).parse(await res.json());
	return ['', ...data.groups];
}
