/** @type {import('next').NextConfig} */
const backend = (process.env.BACKEND_URL || 'http://127.0.0.1:5001').replace(/\/$/, '');
const rag = (process.env.RAG_URL || 'http://127.0.0.1:5002').replace(/\/$/, '');
const nextConfig = {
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
	async rewrites() {
		return [
			{ source: '/api/backend/:path*', destination: `${backend}/:path*` },
			{ source: '/api/rag/:path*', destination: `${rag}/api/:path*` },
		];
	},
	webpack: function (config, { dev }) {
		config.module.rules.push({
			test: /\.md$/,
			use: 'raw-loader',
		});
		if (dev) {
			config.watchOptions = {
				...config.watchOptions,
				ignored: /[\\/](node_modules|\.git|\.next|pagefile\.sys|DumpStack\.log\.tmp|System Volume Information)/i,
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
	eslint: {
		// Warning: This allows production builds to successfully complete even if
		// your project has ESLint errors.
		ignoreDuringBuilds: true,
	},
	typescript: {
		// !! WARN !!
		// Dangerously allow production builds to successfully complete even if
		// your project has type errors.
		// !! WARN !!
		ignoreBuildErrors: true,
	},
};

module.exports = nextConfig;
