import { scrypt, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const attempts = new Map<string, { until: number; count: number }>();
let pending = 0;

export async function authenticate(username?: string, password?: string) {
	const name = username?.trim().toLowerCase();
	if (!name || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(name) || !password || password.length > 256)
		return null;
	const now = Date.now();
	attempts.forEach((v, k) => {
		if (v.until <= now) attempts.delete(k);
	});
	const limit = attempts.get(name) || { until: now + 60000, count: 0 };
	if (pending >= 4 || limit.count >= 5 || attempts.size >= 10000) return null;
	limit.count += 1;
	attempts.set(name, limit);
	pending += 1;
	try {
		const dir = process.env.HUB_USERS_DIR || join(homedir(), '.viet-ai-hub', 'users');
		const raw = await readFile(join(dir, `user-${name}.json`), 'utf8').catch(() => null);
		const account = raw ? (JSON.parse(raw) as { salt: string; hash: string }) : null;
		const key = await new Promise<Buffer>((resolve, reject) => {
			scrypt(
				password,
				account?.salt || 'unknown-account',
				64,
				{ N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
				(err, result) => {
					if (err) reject(err);
					else resolve(result);
				},
			);
		});
		if (
			!account ||
			!/^[0-9a-f]{128}$/.test(account.hash) ||
			!timingSafeEqual(key, Buffer.from(account.hash, 'hex'))
		)
			return null;
		attempts.delete(name);
		return { id: name, name };
	} finally {
		pending -= 1;
	}
}
