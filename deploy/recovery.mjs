// Run from the repository root. The Restic repository must be initialized separately.
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const databases = ['hub_catalog', 'hub_state', 'hub_auth'];
const tag = 'viet-ai-hub';
const files = [...databases.map(name => name + '.gz'), 'accounts.json'];
const account = ['run', '--rm', '-T', '--no-deps', '--entrypoint', 'node', 'account', '-e'];
const accountCode = `
  const fs = require('node:fs');
  const valid = name => /^user-[a-z0-9][a-z0-9._-]{2,63}\\.json$/.test(name);
  const names = fs.readdirSync('/accounts').filter(valid);
  const read = name => fs.readFileSync('/accounts/'+name,'utf8');
`;
const mongo = ['exec', '-T', 'mongo'];
const authenticate = "db.getSiblingDB('admin').auth('hub_admin',process.env.MONGO_INITDB_ROOT_PASSWORD);";

export function recovery(mode, { env=process.env, compose=['compose','--env-file','deploy/.env','-f','deploy/compose.yaml'], snapshot }={}) {
  if (!env.RESTIC_REPOSITORY || !(env.RESTIC_PASSWORD_FILE || env.RESTIC_PASSWORD)) {
    throw Error('Configure a dedicated Restic repository and password first');
  }
  if (!['backup','restore'].includes(mode) || (mode==='restore' && !/^[a-f0-9]{8,64}$/.test(snapshot || ''))) {
    throw Error('Usage: node deploy/recovery.mjs backup | restore SNAPSHOT_ID');
  }
  const dir = mkdtempSync(join(tmpdir(),'viet-hub-recovery-'));
  function run(command,args,options={}) {
    const result=spawnSync(command,args,{env,windowsHide:true,stdio:['ignore','inherit','inherit'],...options});
    if (result.status!==0) throw Error(command+' failed during '+mode);
  }
  const docker = args => run('docker',[...compose,...args]);
  const restic = args => run('restic',args,{cwd:dir});
  function transfer(name,args) {
    const restore=mode==='restore';
    const fd=openSync(join(dir,name),restore?'r':'wx',0o600);
    try {
      run('docker',[...compose,...args],{stdio:[restore?fd:'ignore',restore?'ignore':fd,'inherit']});
    } finally { closeSync(fd); }
  }
  function verify() {
    for(const file of files) {
      const info=statSync(join(dir,file));
      if(!info.isFile() || !info.size) throw Error('Incomplete snapshot');
    }
  }
  try {
    if (mode==='restore') {
      restic(['restore',snapshot,'--target',dir,'--verify']);
      verify();
      // Refuse existing data before writing anything. Never use --drop.
      docker([...mongo,'mongosh','--quiet','--eval',authenticate+`
        for (const name of ${JSON.stringify(databases)}) {
          const target=db.getSiblingDB(name);
          for (const collection of target.getCollectionNames()) {
            if (target.getCollection(collection).findOne()) quit(2);
          }
        }`]);
      docker([...account,accountCode+'if(names.length) process.exit(2);']);
    }
    for (const db of databases) {
      const command=mode==='backup' ? 'mongodump --db '+db : 'mongorestore --stopOnError --nsInclude="'+db+'.*"';
      // Keep the database password out of process arguments and archive output.
      transfer(db+'.gz',[...mongo,'sh','-ec',`
        umask 077
        file=$(mktemp)
        trap 'rm -f "$file"' EXIT
        printf 'password: "%s"\\n' "$MONGO_INITDB_ROOT_PASSWORD" > "$file"
        ${command} --config="$file" --username hub_admin --authenticationDatabase admin --quiet --archive --gzip
      `]);
    }
    if (mode==='backup') {
      transfer('accounts.json',[...account,accountCode+`
        process.stdout.write(JSON.stringify(names.map(name=>[name,read(name)])));
      `]);
      verify();
      restic(['backup','--tag',tag,...files]);
      restic(['forget','--tag',tag,'--group-by','host,tags','--keep-daily','7','--keep-weekly','4','--keep-monthly','6','--prune']);
    } else {
      transfer('accounts.json',[...account,accountCode+`
        for(const [name,raw] of JSON.parse(fs.readFileSync(0,'utf8'))) {
          if (typeof name!=='string' || !valid(name)) process.exit(2);
          const {hash,salt}=JSON.parse(raw);
          if(!/^[a-f0-9]{128}$/.test(hash) || !/^[a-f0-9]{32}$/.test(salt)) process.exit(2);
          fs.writeFileSync('/accounts/'+name,raw,{mode:0o600,flag:'wx'});
        }
      `]);
    }
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  recovery(process.argv[2],{snapshot:process.argv[3]});
}
