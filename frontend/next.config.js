const unprefixed = '/:path((?!(?:vi|en|api|_next|static)(?:/|$))[^.]+)';

/** @type {import('next').NextConfig} */
const nextConfig = {
	pageExtensions: [
		...(process.env.NODE_ENV === 'development' || process.env.HUB_INCLUDE_TEMPLATES === '1'
			? ['demo.tsx']
			: []),
		'tsx', 'ts', 'jsx', 'js',
	],
	poweredByHeader: false,
	// Account files are runtime data mounted separately from the release artifact.
	outputFileTracingExcludes: {
		'/*': ['**/.viet-ai-hub/**', '**/user-*.json', '**/.env*'],
	},
	async headers() {
		return [
			{
				source: '/:path*',
				headers: [
					{ key: 'X-Content-Type-Options', value: 'nosniff' },
					{ key: 'X-Frame-Options', value: 'SAMEORIGIN' },
					{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
					{
						key: 'Permissions-Policy',
						value: 'camera=(), microphone=(self), geolocation=()',
					},
				],
			},
		];
	},
	// Relative destinations preserve the browser's origin, even behind a proxy.
	async redirects() {
		const has = [{ type: 'cookie', key: 'NEXT_LOCALE', value: 'en' }];
		return [
			{ source: '/', destination: '/en', permanent: false, has },
			{ source: unprefixed, destination: '/en/:path', permanent: false, has },
		];
	},
	async rewrites() {
		return {
			beforeFiles: [
				{ source: '/', destination: '/vi' },
				{ source: unprefixed, destination: '/vi/:path' },
			],
		};
	},
	experimental: {
		optimizePackageImports: ['lodash', 'd3-fetch', 'd3-geo', 'd3-scale', 'framer-motion'],
	},
	turbopack: {
		rules: {
			'*.md': {
				loaders: ['raw-loader'],
				as: '*.js',
			},
		},
	},
	webpack: function (config, { dev }) {
		config.module.rules.push({
			test: /\.md$/,
			use: 'raw-loader',
		});
		if (dev) {
			config.watchOptions = {
				...config.watchOptions,
				ignored:
					/[\\/](node_modules|\.git|\.next|pagefile\.sys|DumpStack\.log\.tmp|System Volume Information)/i,
			};
		}
		return config;
	},
	output: 'standalone',
	images: {
		remotePatterns: [
			{
				protocol: 'https',
				hostname: 'storage.googleapis.com',
				port: '',
				pathname: '/protonx-cloud-storage/cropped-cropped-ProtonX-logo-1-1-300x100.png',
			},
			{
				protocol: 'https',
				hostname: 'oaidalleapiprodscus.blob.core.windows.net',
				port: '',
			},
		],
	},
};

module.exports = process.env.ANALYZE === '1' || process.env.npm_lifecycle_event === 'analyze'
	? require('@next/bundle-analyzer')({ enabled: true, openAnalyzer: false })(nextConfig)
	: nextConfig;
