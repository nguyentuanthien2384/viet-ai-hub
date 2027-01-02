// Generate a private VPS configuration once. Existing credentials must survive updates.
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { current } from './version.mjs';

const staging = process.argv[3] === '--staging';
if (process.argv[3] && !staging) throw Error('Expected --staging');
const host = process.argv[2]?.trim().toLowerCase() || '';
if (!/^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
    (!staging && host.endsWith('.localhost')) || host.endsWith('.invalid')) {
  throw Error('Provide a DNS hostname without a protocol, path or port');
}
const generate = () => randomBytes(32).toString('hex');
const entries = {
  HUB_DOMAIN: host, HUB_RELEASE: current,
  ...(staging && { COMPOSE_PROJECT_NAME: 'viet-ai-hub-staging', HUB_BIND: '127.0.0.1',
    HUB_HTTP_PORT: '8080', HUB_HTTPS_PORT: '8443' }),
  NEXTAUTH_SECRET: generate(), HUB_SERVICE_TOKEN: generate(),
  MONGO_ROOT_PASSWORD: generate(), MONGO_APP_PASSWORD: generate(), MONGO_AUTH_PASSWORD: generate(),
};
for (const key of ['GWAI_API_KEY','GEMINI_KEY']) {
  const value = process.env[key]?.trim() || '';
  if (!/^[a-zA-Z0-9_.-]{16,512}$/.test(value)) throw Error('Missing or invalid ' + key);
  entries[key] = value;
}
const name = staging ? '.env.staging' : '.env';
const file = fileURLToPath(new URL(name, import.meta.url));
writeFileSync(file, Object.entries(entries).map(([key, value]) => key + '=' + value + '\n').join(''),
  {flag:'wx',mode:0o600});
console.log('Created deploy/' + name + '. Store a private backup outside the source tree.');
