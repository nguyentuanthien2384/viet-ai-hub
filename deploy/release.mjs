import { spawnSync } from 'node:child_process';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { current, versionTag } from './version.mjs';
import { migrateCommand } from './migrations.mjs';

// Docker Desktop discovers Compose via ProgramFiles. Keep app secrets and Compose overrides out.
export function dockerEnv(source = process.env) {
    return Object.fromEntries(Object.entries(source).filter(([key]) =>
        /^(PATH|HOME|USERPROFILE|SYSTEMROOT|PROGRAMFILES|PROGRAMDATA|TEMP|TMP|DOCKER_CONFIG|XDG_RUNTIME_DIR)$/i.test(key)));
}

export function releaseImage(service, tag, gpu) {
    return 'viet-hub-' + service + ':' + tag + (gpu && service === 'rag' ? '-gpu' : '');
}

export function composeFiles(gpu, dir = import.meta.dirname) {
    return ['-f', resolve(dir, 'compose.yaml'), ...(gpu ? ['-f', resolve(dir, 'compose.gpu.yaml')] : [])];
}

// Run in isolation before applying a GPU release. A CPU wheel or a driver that can
// list the GPU but cannot run its kernels must fail before touching the database.
export function verifyGpuImage(image, env = dockerEnv()) {
    const probe = [
        'import os, torch',
        "assert os.getuid() != 0 and os.getenv('RAG_DEVICE') == 'cuda'",
        "assert torch.__file__.startswith('/usr/local/lib/python3.12/site-packages/')",
        "assert torch.cuda.is_available() and torch.version.cuda",
        "assert torch.ones(4, device='cuda').sum().item() == 4",
        "print('PASS standalone CUDA runtime', torch.__version__, torch.__file__)",
    ].join('\n');
    const result = spawnSync('docker', ['run', '--pull', 'never', '--rm', '--network', 'none',
        '--gpus', 'all', image, 'python', '-I', '-c', probe],
        { env, windowsHide: true, stdio: 'inherit', timeout: 120000 });
    if (result.status !== 0) throw Error('CUDA runtime check failed for ' + image);
}

export function plan(action, environment, tag, settings) {
    if (!['production', 'staging'].includes(environment)) throw Error('Select staging or production');
    if (!['migrate', 'apply', 'rollback'].includes(action)) throw Error('Invalid release operation');
    const staging = environment === 'staging';
    const project = staging ? settings.COMPOSE_PROJECT_NAME : 'viet-ai-hub';
    const ports = [settings.HUB_HTTPS_PORT, settings.HUB_HTTP_PORT];
    if (staging && (!/^viet-ai-hub-staging(?:-qa-[a-f0-9]{12})?$/.test(project) || settings.HUB_BIND !== '127.0.0.1' ||
        ports[0] === ports[1] || ports.some(p => !/^[1-9]\d{3,4}$/.test(p) || +p < 1024 || +p > 65535))) {
        throw Error('Expected isolated staging settings from prepare.mjs --staging');
    }
    if (action !== 'migrate' && (!versionTag.test(tag) || (action === 'apply' && tag !== current)))
        throw Error('Expected a release tag vMAJOR.MINOR.PATCH matching the release checkout');
    const commands = [['config', '--quiet']];
    if (action !== 'rollback') commands.push(migrateCommand);
    if (action !== 'migrate') commands.push(['up', '-d', '--no-build', '--pull', 'never', '--wait', '--wait-timeout', '1200']);
    const device = settings.RAG_DEVICE || 'cpu';
    if (!['cpu', 'cuda', 'auto'].includes(device)) throw Error('Invalid RAG_DEVICE');
    const gpu = device === 'cuda';
    const images = action === 'migrate' ? [] : ['api', 'rag', 'ui'].map(service => releaseImage(service, tag, gpu));
    return { project, commands, gpu, images };
}

export function runPlan(commands, tag, previous, compose) {
    for (const args of commands) {
        if (compose(args, tag)) continue;
        if (args[0] === 'up' && previous && previous !== tag) {
            if (!compose(args, previous)) throw Error('Release and rollback both failed their health checks');
            throw Error('Deployment failed. Restored previous images ' + previous);
        }
        throw Error('Release failed at ' + args[0]);
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [action, environment, tag] = process.argv.slice(2);
    const file = environment === 'staging' ? '.env.staging' : '.env';
    const dir = import.meta.dirname;
    const path = resolve(dir, file);
    const input = readFileSync(path, 'utf8');
    const settings = parseEnv(input);
    const { project, commands, gpu, images } = plan(action, environment, tag, settings);
    if (action !== 'migrate' && (!versionTag.test(settings.HUB_RELEASE) || (input.match(/^HUB_RELEASE=.+$/gm) || []).length !== 1))
        throw Error('Expected one HUB_RELEASE line in ' + file);
    // Prevent exported production keys or Compose options from overriding the staging env file.
    const env = dockerEnv();
    const compose = (args, release) => spawnSync('docker', ['compose', '-p', project, '--env-file', file,
        ...composeFiles(gpu), ...args], { cwd: dir, env: { ...env, HUB_RELEASE: release },
        windowsHide: true, stdio: 'inherit' }).status === 0;
    if (action !== 'migrate') {
        const check = spawnSync('docker', ['image', 'inspect', ...images], { env, windowsHide: true, stdio: 'ignore' });
        if (check.status !== 0) throw Error('Check Docker and load all three release images before migrating');
        if (gpu) verifyGpuImage(releaseImage('rag', tag, true), env);
    }
    runPlan(commands, action === 'migrate' ? settings.HUB_RELEASE : tag, settings.HUB_RELEASE, compose);
    if (action !== 'migrate' && tag !== settings.HUB_RELEASE) {
        if (readFileSync(path, 'utf8') !== input) throw Error('Configuration changed during deployment');
        writeFileSync(path + '.next', input.replace(/^HUB_RELEASE=.+$/m, 'HUB_RELEASE=' + tag),
            { flag: 'wx', mode: 0o600 });
        renameSync(path + '.next', path);
        console.log(project, settings.HUB_RELEASE, '->', tag);
    }
}
