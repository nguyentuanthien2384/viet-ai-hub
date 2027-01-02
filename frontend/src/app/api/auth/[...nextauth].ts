import type { NextAuthOptions } from 'next-auth';
import GithubProvider from 'next-auth/providers/github';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { activeUser, authenticate, oauthVersion } from '@/server/accounts';
import { oauthPolicy, verifiedEmail } from '@/server/oauth.mjs';

const policy = oauthPolicy();

export const authOptions: NextAuthOptions = {
	secret: process.env.NEXTAUTH_SECRET,
	session: { strategy: 'jwt', maxAge: 8 * 60 * 60 },
	pages: { signIn: '/login' },
	logger: {
		error() {
			process.stderr.write(
				`${JSON.stringify({ service: 'frontend', event: 'authentication_error' })}\n`,
			);
		},
		warn() {
			process.stderr.write(
				`${JSON.stringify({ service: 'frontend', event: 'authentication_warning' })}\n`,
			);
		},
	},
	providers: [
		...(policy.valid && process.env.GITHUB_ID && process.env.GITHUB_SECRET
			? [
					GithubProvider({
						clientId: process.env.GITHUB_ID,
						clientSecret: process.env.GITHUB_SECRET,
					}),
				]
			: []),
		...(policy.valid && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
			? [
					GoogleProvider({
						clientId: process.env.GOOGLE_CLIENT_ID,
						clientSecret: process.env.GOOGLE_CLIENT_SECRET,
					}),
				]
			: []),
		CredentialsProvider({
			name: 'Credentials',
			credentials: { username: { type: 'text' }, password: { type: 'password' } },
			authorize: (credentials) => authenticate(credentials?.username, credentials?.password),
		}),
	],
	callbacks: {
		async signIn({ user, account, profile }) {
			if (!account) return false;
			if (account.provider === 'credentials') return account.type === 'credentials';
			if (!policy.valid || account.type !== 'oauth' || !account.providerAccountId)
				return false;
			const email = await verifiedEmail(account, profile);
			if (!policy.allows(email)) return false;
			const id = `${account.provider}:${account.providerAccountId}`;
			const version = await oauthVersion(id, email).catch(() => null);
			if (version === null) return false;
			Object.assign(user, { email, authVersion: version });
			return true;
		},
		jwt({ token, user, account }) {
			if (user && account) {
				token.hubUser = `${account.provider}:${account.providerAccountId}`;
				token.authVersion = (user as { authVersion?: number }).authVersion;
				if (account.type === 'oauth') {
					token.email = user.email;
					token.hubVerified = true;
				}
			}
			return token;
		},
		async session({ session, token }) {
			if (!(await activeUser(token).catch(() => null))) return { expires: session.expires };
			return session;
		},
	},
};
