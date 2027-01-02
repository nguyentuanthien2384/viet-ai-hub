import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { current, versionTag } from '../deploy/version.mjs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
if (!versionTag.test(current) || current !== 'v' + version ||
    !readFileSync('CHANGELOG.md', 'utf8').split(/\r?\n/).includes('## ' + version)) {
    throw Error('Align package.json, deploy/version.mjs and CHANGELOG.md');
}
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== current) {
    throw Error('Git tag does not match the declared release');
}
if (process.argv.includes('--tag')) {
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8', windowsHide: true });
    if (git('status', '--porcelain').trim()) throw Error('Commit the intended release before tagging');
    git('tag', '-a', current, '-m', 'Viet AI Hub ' + current);
    console.log('Created local annotated tag', current);
} else console.log('Release metadata OK', current);
