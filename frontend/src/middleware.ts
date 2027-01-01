import { i18nRouter } from 'next-i18n-router';
import { NextRequest } from 'next/server';
import i18nConfig from '../i18nConfig';

// Record an explicit language choice. Next config handles unprefixed URLs.
export function middleware(request: NextRequest) {
	return i18nRouter(request, { ...i18nConfig, prefixDefault: true });
}

export const config = {
	matcher: ['/vi/:path*', '/en/:path*'],
};
