import type { NextAuthOptions } from 'next-auth';
import GithubProvider from 'next-auth/providers/github';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { authenticate } from '@/server/accounts';

export const authOptions: NextAuthOptions = {
	secret: process.env.NEXTAUTH_SECRET,
	session: { strategy: 'jwt', maxAge: 8 * 60 * 60 },
	pages: { signIn: '/login' },
	providers: [
		...(process.env.GITHUB_ID && process.env.GITHUB_SECRET
			? [
					GithubProvider({
						clientId: process.env.GITHUB_ID,
						clientSecret: process.env.GITHUB_SECRET,
					}),
				]
			: []),
		...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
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
		jwt({ token, user, account }) {
			if (user && account) token.hubUser = `${account.provider}:${user.id}`;
			return token;
		},
		session({ session, token }) {
			if (typeof token.hubUser !== 'string') return { expires: session.expires };
			return session;
		},
	},
};
