import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const win = process.platform === 'win32';
const venv = path.join(root, 'rag-service', '.venv', win ? 'Scripts/python.exe' : 'bin/python');
if (!existsSync(venv)) { console.error('Create rag-service/.venv first; see README.md.'); process.exit(1); }
for (const [dir, entry] of [['backend','express'],['frontend','next']]) {
 if (!existsSync(path.join(root,dir,'node_modules',entry))) { console.error(`Install ${dir} dependencies first (npm run setup:js).`); process.exit(1); }
}
const tasks = [
 [process.execPath,['--watch-path=app.js','--watch-path=openai-client.js','--watch-path=utils.js','--watch-path=controllers','app.js'],'backend'],
 [venv,['serve.py'],'rag-service'],
 [process.execPath,['node_modules/next/dist/bin/next','dev','--turbopack'],'frontend']
];
const children=[]; let stopping=false;
function stop(code=0) { if(stopping)return; stopping=true; process.exitCode=code; for(const c of children) if(!c.killed)c.kill(); }
for(const [cmd,args,dir] of tasks) {
 const child=spawn(cmd,args,{cwd:path.join(root,dir),stdio:'inherit'}); children.push(child);
 child.on('error',err=>{console.error(`${dir}: ${err.message}`);stop(1);});
 child.on('exit',(code)=>{if(!stopping){console.error(`${dir} stopped (${code})`);stop(code||1);}});
}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
