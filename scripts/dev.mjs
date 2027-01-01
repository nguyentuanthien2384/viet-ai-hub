import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const win = process.platform === 'win32';
const venv = path.join(root, 'rag-service', '.venv', win ? 'Scripts/python.exe' : 'bin/python');
if (!existsSync(venv)) {
  console.error('Create rag-service/.venv first; see README.md.');
  process.exit(1);
}
for (const [dir, entry] of [
  ['backend', 'express'],
  ['frontend', 'next'],
]) {
  if (!existsSync(path.join(root, dir, 'node_modules', entry))) {
    console.error(`Install ${dir} dependencies first (npm run setup:js).`);
    process.exit(1);
  }
}
const production = process.argv[2] === 'start';
const tasks = production ? [
  [process.execPath, ['app.js'], 'backend'],
  [venv, ['server.py'], 'rag-service'],
  [process.execPath, ['scripts/start.mjs'], 'frontend'],
] : [
  [process.execPath, ['--watch', 'app.js'], 'backend'],
  [venv, ['serve.py'], 'rag-service'],
  [process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--turbopack'], 'frontend'],
];
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const c of children) if (!c.killed) c.kill();
}
for (const [cmd, args, dir] of tasks) {
  const env = { ...process.env };
  if (production) {
    env.NODE_ENV = 'production';
    env.HOST = '127.0.0.1';
    env.HOSTNAME = '127.0.0.1';
    env.PORT = { frontend: '3000', backend: '5001', 'rag-service': '5002' }[dir];
    if (dir === 'frontend') {
      env.BACKEND_URL = 'http://127.0.0.1:5001';
      env.RAG_URL = 'http://127.0.0.1:5002';
    }
    if (dir !== 'frontend') {
      for (const key of ['NEXTAUTH_SECRET', 'GOOGLE_CLIENT_SECRET', 'GITHUB_SECRET', 'HUB_NEW_PASSWORD']) delete env[key];
    }
  }
  if (dir === 'frontend') {
    for (const key of ['GWAI_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_TOKEN', 'OPEN_AI_KEY', 'GEMINI_KEY', 'MONGODB_URI', 'HUB_STATE_MONGODB_URI', 'HUB_NEW_PASSWORD']) delete env[key];
  }
  const child = spawn(cmd, args, { cwd: path.join(root, dir), stdio: 'inherit', env });
  children.push(child);
  child.on('error', (err) => {
    console.error(`${dir}: ${err.message}`);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`${dir} stopped (${code})`);
      stop(code || 1);
    }
  });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
