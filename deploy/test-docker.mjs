// Integration check with isolated names, private volumes, local TLS and no provider traffic.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { recovery } from './recovery.mjs';
import { migrateCommand } from './migrations.mjs';
import { current } from './version.mjs';
import { composeFiles, releaseImage } from './release.mjs';
import { existsSync, mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';

async function localPort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
const token = () => randomBytes(32).toString('hex');
const gpu = process.argv.includes('--gpu');
const models = gpu || process.argv.includes('--models');
const project = 'hubqa'+token().slice(0,12);
const dir = mkdtempSync(join(tmpdir(),'viet-docker-'));
const empty = join(dir,'test.env');
const ca = join(dir,'root.crt');
writeFileSync(empty,'');
const env = {
  ...process.env, HUB_DOMAIN:'localhost', HUB_BIND:'127.0.0.1', HUB_WARM_MODELS:models?'1':'0',
  HUB_HTTP_PORT:String(await localPort()), HUB_HTTPS_PORT:String(await localPort()),
  HUB_RELEASE:process.env.GITHUB_REF_TYPE === 'tag' || process.argv.includes('--release') ? current : 'qa',
  MONGO_APP_PASSWORD:token(), MONGO_ROOT_PASSWORD:token(), MONGO_AUTH_PASSWORD:token(),
  GITHUB_ID:'', GOOGLE_CLIENT_ID:'', HUB_ADMIN_USERS:'', HUB_SENTRY_DSN:'',
  IMAGE_SUPPORTS_SEED:'0', CHAT_FALLBACK_PROVIDER:'', RAG_DEVICE:gpu?'cuda':'cpu',
  HUB_MONTHLY_BUDGET_USD:'0', HUB_DAILY_LIMIT:'0', HUB_MONTHLY_LIMIT:'0',
  HUB_SERVICE_TOKEN:token(), NEXTAUTH_SECRET:token(), GWAI_API_KEY:'test-only', GEMINI_KEY:'test-only',
  AI_REQUESTS_PER_MINUTE:'30', HUB_NEW_PASSWORD:token(), RAG_THREADS:'12', AI_MAX_INFLIGHT:'128',
};
const user = 'qa-'+token().slice(0,12);
env.HUB_ADMIN_USERS = 'admin-'+token().slice(0,12);
const adminPassword=token();
const composeArgs = (name, useGpu = gpu) => ['compose','-p',name,'--env-file',empty,...composeFiles(useGpu)];
function compose(args, quiet=false, input, name=project) {
  const result = spawnSync('docker',[...composeArgs(name),...args],
    {env,windowsHide:true,encoding:'utf8',input,stdio:quiet?'pipe':[input?'pipe':'inherit','inherit','inherit'],timeout:1200000});
  if (result.status !== 0) throw Error('Docker check failed at '+args[0]);
  return result.stdout;
}

function testRecovery() {
  const target=project+'restore';
  const repository=join(dir,'test-repo');
  const settings={...env,RESTIC_REPOSITORY:repository,RESTIC_PASSWORD:token(),RESTIC_CACHE_DIR:join(dir,'cache')};
  for(const key of ['RESTIC_PASSWORD_FILE','RESTIC_PASSWORD_COMMAND','RESTIC_REPOSITORY_FILE']) delete settings[key];
  const restic=(...args)=>execFileSync('restic',args,{env:settings,encoding:'utf8',windowsHide:true});
  try {
    restic('init');
    compose(['exec','-T','mongo','mongosh','--quiet','--eval',
      "db.getSiblingDB('admin').auth('hub_admin',process.env.MONGO_INITDB_ROOT_PASSWORD);db.getSiblingDB('hub_state').probe.insertOne({recovery:true})"],true);
    recovery('backup',{env:settings,compose:composeArgs(project)});
    restic('check','--read-data');
    const [snapshot]=JSON.parse(restic('snapshots','--json'));
    compose(['up','--no-build','-d','--wait','mongo'],false,undefined,target);
    const restore=()=>recovery('restore',{env:settings,compose:composeArgs(target),snapshot:snapshot.id});
    restore();
    const check=`
      db.getSiblingDB('admin').auth('hub_admin',process.env.MONGO_INITDB_ROOT_PASSWORD);
      if(!db.getSiblingDB('hub_catalog').products.findOne({'embedding.0':{$exists:true}}) ||
         !db.getSiblingDB('hub_state').probe.findOne({recovery:true}) ||
         !db.getSiblingDB('hub_auth').accounts.findOne({_id:'credentials:${user}',version:{$gte:1},'password.hash':{$exists:true}})) quit(1);`;
    compose(['exec','-T','mongo','mongosh','--quiet','--eval',check],true,undefined,target);
    compose(['run','--rm','-T','--no-deps','--entrypoint','node','account','-e',
      `const fs=require('node:fs');if(!JSON.parse(fs.readFileSync('/accounts/user-${user}.json')).hash) process.exit(1)`],true,undefined,target);
    assert.throws(restore,/docker failed during restore/);
    console.log('PASS encrypted backup, isolated Mongo and account restore, refusal to overwrite');
  } finally {
    compose(['down','--volumes','--timeout','8'],false,undefined,target);
    for (const folder of [repository,settings.RESTIC_CACHE_DIR]) rmSync(folder,{recursive:true,force:true});
  }
}
try {
  // Exercise both manifests even on CPU-only CI runners. No service secrets in the output.
  for (const useGpu of [false, true]) {
    const images = execFileSync('docker', [...composeArgs(project, useGpu), 'config', '--images'],
      { env, windowsHide:true, encoding:'utf8' }).trim().split(/\r?\n/);
    for (const service of ['api','ui','rag'])
      assert.ok(images.includes(releaseImage(service, env.HUB_RELEASE, useGpu)), 'Wrong image for ' + service);
  }
  console.log('PASS CPU and GPU Compose image selection');
  if (!process.argv.includes('--skip-build')) {
    for (const service of ['backend','rag-service','frontend']) compose(['build',service]);
  }
  compose(['up','--no-build','-d','--wait','--wait-timeout','140','mongo']);
  compose(migrateCommand);
  compose(migrateCommand);
  if (models) {
    const cache = process.env.HUB_TEST_HF_CACHE;
    if (cache) {
      for (const model of ['models--keepitreal--vietnamese-sbert','models--Zigeng--SlimSAM-uniform-77']) {
        const source = join(cache,model);
        if (!existsSync(source)) throw Error('Missing model cache for '+model);
        compose(['run','--rm','--no-deps','-T','-v',source+':/source:ro','rag-service','python','-c',
          "import shutil;shutil.copytree('/source','/models/hub/"+model+"',symlinks=True,dirs_exist_ok=True)"]);
      }
    }
    compose(['run','--rm','--no-deps','-T','rag-service','python','import_catalog.py'],false,
      JSON.stringify([{sku:'QA-1',title:'Điện thoại QA',current_price:4990000}]));
  } else {
    const insert = "const c=db.getSiblingDB('hub_catalog');c.auth('hub',process.env.MONGO_APP_PASSWORD);c.products.insertOne({sku:'qa',title:'QA',embedding:Array(768).fill(0.01)})";
    compose(['exec','-T','mongo','mongosh','--quiet','--eval',insert],true);
  }
  compose(['run','-T','--rm','--no-deps','-e','HUB_NEW_PASSWORD','account',user],true);
  const originalPassword=env.HUB_NEW_PASSWORD;
  env.HUB_NEW_PASSWORD=adminPassword;
  compose(['run','-T','--rm','--no-deps','-e','HUB_NEW_PASSWORD','account',env.HUB_ADMIN_USERS],true);
  env.HUB_NEW_PASSWORD=originalPassword;
  compose(['up','--no-build','-d','--wait','--wait-timeout','240']);
  if (gpu) {
    const id = compose(['ps','-q','rag-service'], true).trim();
    const details = JSON.parse(execFileSync('docker', ['inspect','--format',
      '[{{json .Config.Image}},{{json .Mounts}},{{json .HostConfig.DeviceRequests}}]',id],
      { env, windowsHide:true, encoding:'utf8' }));
    assert.equal(details[0], releaseImage('rag', env.HUB_RELEASE, true));
    assert.ok(details[1].every(m => m.Type === 'volume' && m.Destination === '/models'));
    assert.ok(details[2]?.some(d => d.Driver === 'nvidia' && d.Capabilities.flat().includes('gpu')));
    console.log('PASS Docker GPU reservation and model volume without host bindings');
  }
  if (models) {
    compose(['exec','-T','rag-service','python','-c',`
import io, os, httpx, base64
from PIL import Image, ImageDraw
api='http://127.0.0.1:5002'
health=httpx.get(api+'/health',headers={'X-Hub-Service':os.environ['HUB_SERVICE_TOKEN']}).json()
assert health['initialized'] and health['sam_loaded']
png=io.BytesIO()
img=Image.new('RGB',(320,240),'white')
ImageDraw.Draw(img).ellipse((80,40,240,200),fill='red')
img.save(png,'PNG')
res=httpx.post(api+'/api/segment-data',timeout=60,headers={'X-Hub-Service':os.environ['HUB_SERVICE_TOKEN'],'X-Hub-User':'d'*64},
  json={'image':base64.b64encode(png.getvalue()).decode(),'x':.5,'y':.5})
res.raise_for_status()
mask=Image.open(io.BytesIO(base64.b64decode(res.json()['mask'])))
assert mask.size==(320,240) and mask.getpixel((160,120))[3]==0 and mask.getpixel((0,0))[3]==255
print('PASS Docker real SlimSAM mask, SBERT initialization and product import')
`]);
  }
  compose(['cp','proxy:/data/caddy/pki/authorities/local/root.crt',ca]);
  const base='https://localhost:'+env.HUB_HTTPS_PORT;
  const testEnv={...process.env, TEST_BASE_URL:base, TEST_USER:user, TEST_PASSWORD:env.HUB_NEW_PASSWORD,
    NODE_EXTRA_CA_CERTS:ca, NODE_TLS_REJECT_UNAUTHORIZED:'1'};
  const test = (args) => {
    const result=spawnSync(process.execPath,args,{env:testEnv,stdio:'inherit',windowsHide:true,timeout:120000});
    assert.equal(result.status,0,'HTTPS validation failed');
  };
  test(['--input-type=module','-e',`
    const r=await fetch(process.env.TEST_BASE_URL + '/api/ready');
    if (!r.ok || !(await r.json()).ready) process.exit(1);
    console.log('PASS Caddy HTTPS and service readiness');
  `]);
  test(['--test','scripts/test-integration.mjs']);
  Object.assign(testEnv,{TEST_ADMIN:env.HUB_ADMIN_USERS,TEST_ADMIN_PASSWORD:adminPassword});
  test(['deploy/test-accounts.mjs','before']);
  compose(['restart','frontend']);
  compose(['up','--no-build','-d','--wait','--wait-timeout','100','frontend']);
  test(['deploy/test-accounts.mjs','after']);
  if(process.argv.includes('--recovery')) testRecovery();
  compose(['exec','-T','frontend','node','-e',
    "if (process.getuid()===0 || ['GEMINI_KEY','GWAI_API_KEY','MONGO_APP_PASSWORD','HUB_STATE_MONGODB_URI'].some(k=>process.env[k])) process.exit(1)"]);
  console.log('PASS isolated Docker Compose stack');
} finally {
  try {
    // The project name is unique to this test. Production volumes are never selected.
    compose(['down','--volumes','--timeout','8']);
  } finally {
    for (const path of [empty,ca]) rmSync(path,{force:true});
    rmdirSync(dir);
  }
}
