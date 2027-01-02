// Offline model test using the Compose GPU reservation and an isolated model volume.
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { current } from './version.mjs';
import { composeFiles, dockerEnv, releaseImage, verifyGpuImage } from './release.mjs';

const buildOnly = process.argv.includes('--build-only');
const index = process.env.TORCH_INDEX_URL || 'https://download.pytorch.org/whl/cu118';
if (!/^https:\/\/download\.pytorch\.org\/whl\/cu\d{3}\/?$/.test(index)) throw Error('Invalid CUDA index');
const image = releaseImage('rag', current, true);
function modelTest() {
    const cache = process.env.HUB_TEST_HF_CACHE || join(homedir(), '.cache', 'huggingface', 'hub');
    const args = ['run', '--rm', '--pull', 'never', '--no-deps', '-T', '-e', 'HF_HUB_OFFLINE=1',
        '-e', 'RAG_JOB_TIMEOUT_SECONDS=180', '-e', 'RAG_EMBEDDING_CACHE=16'];
    const mount = (path, destination) => args.push('-v', realpathSync(path) + ':' + destination + ':ro');
    for (const model of ['models--keepitreal--vietnamese-sbert', 'models--Zigeng--SlimSAM-uniform-77'])
        mount(join(cache, model), '/models/hub/' + model);
    for (const file of ['check_gpu.py', 'golden.json'])
        mount(resolve(import.meta.dirname, '../rag-service/tests', file), '/app/tests/' + file);
    compose([...args, 'rag-service', 'python', '-c', "exec(open('tests/check_gpu.py').read())"]);
}

const project = 'hubgpu' + randomBytes(6).toString('hex');
const dir = mkdtempSync(join(tmpdir(), 'hub-gpu-'));
const file = join(dir, 'test.env');
const env = dockerEnv();
// Compose writes its project name into image labels. Keep the build label stable,
// but give each test run a private project, network and volumes.
const compose = commands => execFileSync('docker', ['compose', '-p',
    commands[0] === 'build' ? 'viet-ai-hub-gpu-build' : project, '--env-file', file,
    ...composeFiles(true), ...commands],
    { cwd: import.meta.dirname, windowsHide: true, env, stdio: 'inherit' });
try {
    const token = randomBytes(32).toString('hex');
    writeFileSync(file, [
        'HUB_DOMAIN=stage.localhost', 'HUB_RELEASE=' + current,
        'TORCH_INDEX_URL=' + index, 'HUB_SERVICE_TOKEN=' + token, 'NEXTAUTH_SECRET=' + token,
        'MONGO_ROOT_PASSWORD=' + token, 'MONGO_APP_PASSWORD=' + token, 'MONGO_AUTH_PASSWORD=' + token,
        'GEMINI_KEY=test-only', 'GWAI_API_KEY=test-only', '',
    ].join('\n'), { mode: 0o600 });
    if (buildOnly || process.argv.includes('--build')) compose(['build', 'rag-service']);
    if (!buildOnly) {
        verifyGpuImage(image, env);
        modelTest();
    }
} finally {
    try {
        if (!buildOnly) compose(['down', '--volumes']);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}
