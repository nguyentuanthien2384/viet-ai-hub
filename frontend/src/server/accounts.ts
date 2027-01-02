import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { MongoClient } from 'mongodb';
import type { JWT } from 'next-auth/jwt';
import { oauthSessionAllowed } from '@/server/oauth.mjs';

interface Password {
	salt: string;
	hash: string;
}
interface Account {
	_id: string;
	password?: Password;
	locked?: boolean;
	version?: number;
	email?: string;
}
interface Attempt {
	_id: string;
	count: number;
	expiresAt: Date;
}
const localName = /^[a-z0-9][a-z0-9._-]{2,63}$/;
// Resolve the account directory only from the running server's environment.
// Evaluating os.homedir() at build time can trace a developer's password files.
function directory() {
	if (process.env.HUB_USERS_DIR) return process.env.HUB_USERS_DIR;
	const home = process.platform === 'win32' ? process.env.USERPROFILE : process.env.HOME;
	if (!home) throw Error('Missing HUB_USERS_DIR');
	return join(home, '.viet-ai-hub', 'users');
}
const developmentLimits = new Map<string, Attempt>();
let pending = 0;

async function connect(uri: string) {
	const client = new MongoClient(uri, {
		serverSelectionTimeoutMS: 3000,
		connectTimeoutMS: 4000,
		maxPoolSize: 12,
	});
	try {
		const db = client.db();
		const attempts = db.collection<Attempt>('login_attempts');
		await attempts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
		await db
			.collection('conversations')
			.createIndex({ owner: 1, tool: 1, pinned: -1, updated: -1 });
		await db
			.collection('conversations')
			.createIndex(
				{ owner: 1, tool: 1, importId: 1 },
				{ unique: true, partialFilterExpression: { importId: { $exists: true } } },
			);
		await db.collection('media.files').createIndex({ 'metadata.expires': 1 }, { sparse: true });
		await db.collection('media.files').createIndex({ 'metadata.owner': 1, 'metadata.item': 1 });
		return { db, attempts, users: db.collection<Account>('accounts') };
	} catch (err) {
		await client.close();
		throw err;
	}
}

let connection: ReturnType<typeof connect> | undefined;
export async function database() {
	const uri = process.env.HUB_AUTH_MONGODB_URI;
	if (!uri) {
		// Standalone local demos and offline E2E can still use the read-only CLI files.
		if (
			process.env.NODE_ENV === 'production' &&
			!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(process.env.NEXTAUTH_URL || '')
		)
			throw Error('Account database required');
		return null;
	}
	if (!connection)
		connection = connect(uri).catch((err: unknown) => {
			connection = undefined;
			throw err;
		});
	return connection;
}

export async function accountsReady() {
	const db = await database();
	if (db) await db.users.findOne({}, { projection: { _id: 1 } });
	return true;
}

export function isAdmin(id: string) {
	return (process.env.HUB_ADMIN_USERS || '').split(',').some((entry) => {
		const name = entry.trim().toLowerCase();
		return localName.test(name) && id === `credentials:${name}`;
	});
}

async function readLocal(name: string): Promise<Password | null> {
	if (!localName.test(name)) return null;
	const raw = await readFile(join(directory(), `user-${name}.json`), 'utf8').catch(() => null);
	if (!raw) return null;
	const account = JSON.parse(raw) as Password;
	return /^[0-9a-f]{32}$/.test(account.salt) && /^[0-9a-f]{128}$/.test(account.hash)
		? account
		: null;
}

function derive(password: string, salt: string) {
	return new Promise<Buffer>((resolve, reject) => {
		scrypt(
			password,
			salt,
			64,
			{ N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
			(err, key) => {
				if (err) reject(err);
				else resolve(key);
			},
		);
	});
}

async function reserve(name: string, db: Awaited<ReturnType<typeof database>>) {
	const now = new Date();
	const expiresAt = new Date(now.getTime() + 60000);
	if (db) {
		// TTL cleanup is asynchronous. Reset an expired window atomically on the first new attempt.
		const expired = { $lte: [{ $ifNull: ['$expiresAt', new Date(0)] }, now] };
		return db.attempts.findOneAndUpdate(
			{ _id: name },
			[
				{
					$set: {
						expiresAt: { $cond: [expired, expiresAt, '$expiresAt'] },
						count: { $cond: [expired, 1, { $add: ['$count', 1] }] },
					},
				},
			],
			{ upsert: true, returnDocument: 'after' },
		);
	}
	developmentLimits.forEach((v, k) => {
		if (v.expiresAt <= now) developmentLimits.delete(k);
	});
	if (developmentLimits.size >= 10000) return null;
	const limit = developmentLimits.get(name) || { _id: name, count: 0, expiresAt };
	limit.count += 1;
	developmentLimits.set(name, limit);
	return limit;
}

export async function authenticate(username?: string, password?: string) {
	const name = typeof username === 'string' && username.trim().toLowerCase();
	if (
		!name ||
		!localName.test(name) ||
		typeof password !== 'string' ||
		!password ||
		password.length > 256 ||
		pending >= 4
	)
		return null;
	pending += 1;
	try {
		const db = await database();
		const limit = await reserve(name, db);
		if (!limit || limit.count > 5) return null;
		const state = await db?.users.findOne({ _id: `credentials:${name}` });
		const original = await readLocal(name);
		const account = original && (state?.password || original);
		const key = await derive(password, account?.salt || 'unknown-account');
		if (!account || state?.locked || !timingSafeEqual(key, Buffer.from(account.hash, 'hex')))
			return null;
		if (db)
			await db.attempts.deleteOne({
				_id: name,
				expiresAt: limit.expiresAt,
				count: limit.count,
			});
		else developmentLimits.delete(name);
		return { id: name, name, authVersion: state?.version ?? 0 };
	} catch {
		return null;
	} finally {
		pending -= 1;
	}
}

export async function oauthVersion(id: string, email: string) {
	const db = await database();
	if (!db) return 0;
	const state = await db.users.findOneAndUpdate(
		{ _id: id },
		{ $set: { email } },
		{ upsert: true, returnDocument: 'after' },
	);
	return state && !state.locked ? (state.version ?? 0) : null;
}

// NextAuth's getToken() decodes a JWT without executing the session callback.
export async function activeUser(token: JWT | null) {
	const id = token?.hubUser;
	if (typeof id !== 'string' || !token || typeof token.authVersion !== 'number') return null;
	if (id.startsWith('credentials:')) {
		if (!(await readLocal(id.slice(12)))) return null;
	} else if (!oauthSessionAllowed(token)) return null;
	const db = await database();
	const state = await db?.users.findOne({ _id: id }, { projection: { locked: 1, version: 1 } });
	if (state?.locked || token.authVersion !== (state?.version ?? 0)) return null;
	return { id, admin: isAdmin(id), version: token.authVersion, managed: !!db };
}

export async function listAccounts() {
	const db = await database();
	if (!db) return [];
	const files = await readdir(directory()).catch((err: NodeJS.ErrnoException) => {
		if (err.code === 'ENOENT') return [];
		throw err;
	});
	const accounts = new Map<
		string,
		{ id: string; admin: boolean; locked: boolean; email?: string }
	>();
	files.forEach((file) => {
		const name = file.slice(5, -5);
		if (file.startsWith('user-') && file.endsWith('.json') && localName.test(name)) {
			const id = `credentials:${name}`;
			accounts.set(id, { id, admin: isAdmin(id), locked: false });
		}
	});
	const states = await db.users
		.find({}, { projection: { _id: 1, locked: 1, email: 1 } })
		.toArray();
	states.forEach(({ _id: id, locked, email }) => {
		if (accounts.has(id) || /^(github|google):/.test(id))
			accounts.set(id, { id, admin: isAdmin(id), locked: !!locked, email });
	});
	return Array.from(accounts.values());
}

export async function updateAccount(
	actor: NonNullable<Awaited<ReturnType<typeof activeUser>>>,
	action: string,
	id: string,
	password?: string,
	current?: string,
) {
	const db = await database();
	if (!db) return false;
	const local = id.startsWith('credentials:');
	const name = id.slice(12);
	const self = action === 'change' && id === actor.id;
	if (
		!self &&
		(!actor.admin || isAdmin(id) || !['lock', 'unlock', 'reset', 'revoke'].includes(action))
	)
		return false;
	if (local ? !(await readLocal(name)) : !(await db.users.findOne({ _id: id }))) return false;
	const changes: Partial<Account> = {};
	if (self || action === 'reset') {
		if (!local || typeof password !== 'string' || password.length < 12 || password.length > 256)
			return false;
		if (self && (await authenticate(name, current))?.authVersion !== actor.version)
			return false;
		const salt = randomBytes(16).toString('hex');
		changes.password = { salt, hash: (await derive(password, salt)).toString('hex') };
	} else if (action === 'lock' || action === 'unlock') {
		changes.locked = action === 'lock';
	}
	// Changing a password and invalidating all existing JWTs is a single write.
	const filter = self
		? {
				_id: id,
				$or: [
					{ version: actor.version },
					...(actor.version === 0 ? [{ version: { $exists: false } }] : []),
				],
			}
		: { _id: id };
	await db.users.updateOne(filter, { $set: changes, $inc: { version: 1 } }, { upsert: true });
	if (local && ['reset', 'unlock'].includes(action)) await db.attempts.deleteOne({ _id: name });
	return true;
}
