import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

const repo = resolve(import.meta.dirname, '..');
const local = process.platform === 'win32' && process.env.LOCALAPPDATA
    && join(process.env.LOCALAPPDATA, 'Programs', 'Gitleaks', '8.30.1', 'gitleaks.exe');
const scanner = local && existsSync(local) ? local : 'gitleaks';
const staged = process.argv.includes('--staged');
function scan(...args) {
    const result = spawnSync(scanner, [...args, '--redact=100', '--no-banner',
        '--report-format=json', '--report-path=-'], {
        cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
        encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    });
    if (result.error?.code === 'ENOENT' && staged) {
        console.warn('Gitleaks unavailable. Run npm run test:secrets before pushing.');
        return;
    }
    if (result.error) throw result.error;
    // Show where to fix a finding, without logging matching code or credential values.
    if (result.status === 1 && result.stdout.trim()) {
        let findings;
        try { findings = JSON.parse(result.stdout); }
        catch { throw Error('Gitleaks failed to return a valid JSON report'); }
        for (const { File, StartLine, RuleID, Commit } of findings) {
            const path = args[0] === 'dir' ? relative(args[1], File) : File;
            console.error(JSON.stringify({ path, line: StartLine, rule: RuleID, commit: Commit || undefined }));
        }
    }
    if (result.status !== 0) process.exitCode = result.status || 1;
}

if (staged) {
    scan('git', '--staged', '.');
} else {
    scan('git', '--log-opts=--all', '.');
    // Include new and edited files. Never copy ignored local vaults, build output or symlink targets.
    const names = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
        { cwd: repo, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    const snapshot = mkdtempSync(join(tmpdir(), 'hub-scan-'));
    try {
        let count = 0;
        for (const file of new Set(names.split('\0').filter(Boolean))) {
            const source = join(repo, file);
            if (!lstatSync(source, { throwIfNoEntry: false })?.isFile()) continue;
            const destination = join(snapshot, file);
            mkdirSync(dirname(destination), { recursive: true });
            copyFileSync(source, destination);
            count++;
        }
        console.log('Scanning', count, 'working tree files');
        scan('dir', snapshot);
    } finally {
        rmSync(snapshot, { recursive: true, force: true });
    }
}
