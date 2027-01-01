import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const name = process.argv[2]?.trim().toLowerCase();
if (!name || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(name)) {
  throw Error('Usage: npm run user:add -- username (3-64 characters)');
}
const env = existsSync('frontend/.env.local')
  ? parseEnv(readFileSync('frontend/.env.local', 'utf8'))
  : {};
const dir = process.env.HUB_USERS_DIR || env.HUB_USERS_DIR || join(homedir(), '.viet-ai-hub', 'users');
mkdirSync(dir, { recursive: true, mode: 0o700 });
const password = process.env.HUB_NEW_PASSWORD || randomBytes(18).toString('base64url');
if (password.length < 12 || password.length > 256) throw Error('Password must be 12-256 characters.');
const salt = randomBytes(16).toString('hex');
const hash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
writeFileSync(join(dir, `user-${name}.json`), JSON.stringify({ salt, hash: hash.toString('hex') }), {
  flag: 'wx',
  mode: 0o600,
});
console.log(`Created ${name}.`);
if (!process.env.HUB_NEW_PASSWORD) console.log('Save this generated password now:', password);
