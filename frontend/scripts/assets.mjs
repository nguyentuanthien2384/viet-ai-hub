import { cpSync } from 'node:fs';

// Populate once after a successful build so concurrent servers only read these files.
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
