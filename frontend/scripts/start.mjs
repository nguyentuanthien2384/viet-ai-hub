import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

if (existsSync('.env.local')) loadEnvFile('.env.local');
if (!existsSync('.next/standalone/server.js')) throw Error('Run npm run build first.');
process.env.HOSTNAME ||= '127.0.0.1';
await import('../.next/standalone/server.js');
