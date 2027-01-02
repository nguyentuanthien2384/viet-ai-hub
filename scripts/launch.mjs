// Keep provider credentials out of command arguments and out of the Next.js environment.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const action = process.argv[2];
if (action === 'live' && process.argv.length > 3) {
  // Preserve the selection when the DPAPI helper starts a new Node process.
  if (process.argv.length !== 4 || !/^--only=[a-z0-9,-]+$/.test(process.argv[3])) {
    console.error('Use npm run test:live -- --only=variation,sketch,replace,rag,video');
    process.exit(1);
  }
  process.env.HUB_LIVE_ONLY = process.argv[3].slice('--only='.length);
}
const windows = process.platform === 'win32';
const target = process.argv[3] === 'gwai' ? 'gwai' : 'anthropic';
const fromWord = process.argv.indexOf('--from-docx');
if (fromWord !== -1 && (!windows || action !== 'setup' || target !== 'gwai' ||
    fromWord !== 4 || process.argv.length !== 6 || !process.argv[5]?.toLowerCase().endsWith('.docx'))) {
  console.error('Expected npm run setup:gwai -- --from-docx <file.docx> on Windows.');
  process.exit(1);
}
const keyNames = { gwai: 'GWAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' };
const supplied = (name) => Boolean(process.env[keyNames[name]]?.trim());
const saved = (name) => windows && process.env.LOCALAPPDATA &&
  existsSync(join(process.env.LOCALAPPDATA, 'VietAIHub', name + '.dpapi'));

function configured(service, key) {
  const path = join(service, '.env');
  return process.env[key] ?? (existsSync(path) ? parseEnv(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))[key] : undefined);
}
function run(cmd, args, env = process.env) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', windowsHide: true, env });
  if (result.error) console.error('Could not start', cmd, result.error.code);
  return result.status ?? 1;
}
function protectedRun(provider) {
  // Windows PowerShell must resolve its own security module even when npm ran in pwsh 7.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    name.toLowerCase() !== 'psmodulepath'));
  return run(join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), [
    '-NoLogo', '-NoProfile', '-File', 'scripts/claude-vault.ps1', '-Action', action, '-Provider', provider,
    ...(fromWord !== -1 ? ['-KeyDocument', process.argv[5]] : []),
  ], env);
}

if (action === 'setup' || action === 'check') {
  const prompt = windows && action === 'setup' && (!supplied(target) || process.argv.includes('--prompt') || fromWord !== -1);
  const decrypt = action === 'check' && !supplied(target) && saved(target);
  const source = prompt ? 'hidden input' : decrypt ? 'Windows DPAPI' : supplied(target) ? 'environment' : 'missing';
  console.log(keyNames[target], fromWord === -1 ? source : 'Word document');
  const status = prompt || decrypt ? protectedRun(target)
    : run(process.execPath, ['scripts/check-claude.mjs', target]);
  if (status !== 0 || action === 'check') process.exit(status);
  for (const name of Object.values(keyNames)) delete process.env[name];
  process.exit(run('python', ['scripts/configure-ai.py', target === 'gwai' ? '--gwai' : '--claude']));
}
const active = new Set([configured('backend', 'CHAT_PROVIDER'), configured('backend', 'IMAGE_PROVIDER'),
  configured('backend', 'CHAT_FALLBACK_PROVIDER'), configured('rag-service', 'RAG_PROVIDER')]);
if (configured('rag-service', 'VIDEO_PROVIDER') === 'storyboard') active.add('gwai');
for (const provider of Object.keys(keyNames)) {
  if (!active.has(provider)) delete process.env[keyNames[provider]];
  else if (!supplied(provider) && saved(provider)) process.exit(protectedRun(provider));
}
switch (action) {
  case 'dev': await import('./dev.mjs'); break;
  case 'preflight':
  case 'start': {
    const { productionCheck } = await import('./production.mjs');
    if (!productionCheck()) process.exit(1);
    if (action === 'start') await import('./dev.mjs');
    break;
  }
  case 'verify':
    process.argv.push('--local', '--verify');
    await import('../frontend/scripts/e2e/run.mjs');
    break;
  case 'live':
    process.argv.push('--live');
    await import('../frontend/scripts/e2e/run.mjs');
    break;
  default: throw Error('Unknown launcher command');
}
