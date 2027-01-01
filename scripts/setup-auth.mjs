import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const files = ['frontend/.env.local', 'backend/.env', 'rag-service/.env'];
const configs = files.map((file) => {
  const source = existsSync(file) ? file : file.replace(/\.env(?:\.local)?$/, '.env.example');
  const text = readFileSync(source, 'utf8');
  return { file, text, env: parseEnv(text) };
});
const tokens = new Set(configs.map(({ env }) => env.HUB_SERVICE_TOKEN).filter(Boolean));
if (tokens.size > 1) throw Error('Existing HUB_SERVICE_TOKEN values differ. No files changed.');
const generate = () => randomBytes(32).toString('hex');
const shared = [...tokens][0] || generate();
if (shared.length < 32 || !/^[A-Za-z0-9._~-]+$/.test(shared)) {
  throw Error('HUB_SERVICE_TOKEN must contain at least 32 URL-safe characters.');
}
for (const { file, text, env } of configs) {
  const required = { HUB_SERVICE_TOKEN: shared };
  if (file === files[0]) {
    required.NEXTAUTH_SECRET = generate();
    required.NEXTAUTH_URL = 'http://localhost:3000';
  }
  let updated = text;
  for (const [key, value] of Object.entries(required)) {
    if (env[key]) continue;
    const assignment = `${key}=${value}`;
    const line = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=.*$`, 'gm');
    if (line.test(updated)) updated = updated.replace(line, assignment);
    else updated += `\n${assignment}\n`;
  }
  if (updated !== text || !existsSync(file)) {
    writeFileSync(file, updated, { mode: 0o600 });
    console.log(`Configured internal authentication in ${file}`);
  }
}
