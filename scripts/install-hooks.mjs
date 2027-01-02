import { chmodSync, existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';

const configured = spawnSync('git', ['config', '--get', 'core.hooksPath'], { encoding: 'utf8' });
const previous = configured.stdout?.trim();
if (previous && previous !== '.githooks') throw Error('Existing hooksPath detected. Chain .githooks/pre-commit in the current hook.');
const hook = execFileSync('git', ['rev-parse', '--git-path', 'hooks/pre-commit'], { encoding: 'utf8' }).trim();
if (!previous && existsSync(hook)) throw Error('Existing pre-commit hook detected. Chain .githooks/pre-commit in it.');
chmodSync('.githooks/pre-commit', 0o755);
execFileSync('git', ['config', '--local', 'core.hooksPath', '.githooks']);
