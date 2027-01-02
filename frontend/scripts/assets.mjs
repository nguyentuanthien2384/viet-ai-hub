import { cpSync, readdirSync } from 'node:fs';

// Populate once after a successful build so concurrent servers only read these files.
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
const files = readdirSync('.next/standalone', { recursive: true });
if (
	files.some((file) =>
		/(^|[\\/])(?:user-[^\\/]+\.json|\.env(?:\.local|\.production)?|\.viet-ai-hub)$/.test(file),
	)
)
	throw Error('Private runtime data found in standalone output. Do not distribute this build.');
