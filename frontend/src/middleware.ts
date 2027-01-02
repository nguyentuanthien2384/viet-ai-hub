import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
	const nonce = btoa(crypto.randomUUID());
	const dev = process.env.NODE_ENV === 'development';
	const crisp = process.env.NEXT_PUBLIC_CRISP_WEBSITE_ID ? ' https://*.crisp.chat' : '';
	const policy = [
		"default-src 'self'",
		`script-src 'self' 'nonce-${nonce}'${dev ? " 'unsafe-eval'" : ''}${crisp}`,
		"script-src-attr 'none'",
		`style-src 'self' 'unsafe-inline'${crisp}`,
		`font-src 'self' data:${crisp}`,
		`img-src 'self' data: blob: https://storage.googleapis.com https://oaidalleapiprodscus.blob.core.windows.net${crisp}`,
		`media-src 'self' blob: data:${crisp}`,
		`connect-src 'self' blob: data:${dev ? ' ws: wss:' : ''}${crisp}${crisp ? ' wss://*.crisp.chat' : ''}`,
		"worker-src 'self' blob:",
		`frame-src 'self' blob:${crisp}`,
		"object-src 'none'",
		"base-uri 'none'",
		"frame-ancestors 'self'",
		"form-action 'self'",
	].join('; ');
	const headers = new Headers(request.headers);
	headers.set('Content-Security-Policy', policy);
	const response = NextResponse.next({ request: { headers } });
	response.headers.set('Content-Security-Policy', policy);
	// Persist explicit locale visits, never a Link prefetch or an asset request.
	const locale = request.nextUrl.pathname.split('/')[1];
	if (
		(locale === 'en' || locale === 'vi') &&
		request.headers.get('sec-fetch-dest') === 'document' &&
		request.cookies.get('NEXT_LOCALE')?.value !== locale
	) {
		response.cookies.set('NEXT_LOCALE', locale, {
			path: '/',
			sameSite: 'lax',
			maxAge: 30 * 86400,
		});
	}
	return response;
}

export const config = { matcher: ['/((?!api/|_next/static|_next/image|favicon.ico).*)'] };
