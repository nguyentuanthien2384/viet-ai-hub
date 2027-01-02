const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const entries = (value = '') =>
	value
		.split(',')
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);

function normalize(value) {
	if (typeof value !== 'string') return '';
	const email = value.trim().toLowerCase();
	const [local, domain, extra] = email.split('@');
	if (
		extra !== undefined ||
		!local ||
		!domain ||
		email.length > 254 ||
		!domainPattern.test(domain) ||
		!/^[a-z0-9_+.%'-]+$/.test(local) ||
		local.startsWith('.') ||
		local.endsWith('.') ||
		local.includes('..')
	)
		return '';
	return email;
}

export function oauthPolicy(env = process.env) {
	const emails = entries(env.OAUTH_ALLOWED_EMAILS);
	const domains = entries(env.OAUTH_ALLOWED_DOMAINS);
	const valid =
		emails.length + domains.length > 0 &&
		emails.every(normalize) &&
		domains.every((domain) => domainPattern.test(domain));
	return {
		valid,
		allows(value) {
			const email = normalize(value);
			return Boolean(
				valid && email && (emails.includes(email) || domains.includes(email.split('@')[1])),
			);
		},
	};
}

// Never trust GitHub's public profile email or NextAuth's fallback to the first address.
export async function verifiedEmail(account, profile, fetcher = fetch) {
	if (account?.provider === 'google' && profile?.email_verified === true) {
		const email = normalize(profile.email);
		const domain = email.split('@')[1];
		return domain === 'gmail.com' ||
			(typeof profile.hd === 'string' && profile.hd.toLowerCase() === domain)
			? email
			: '';
	}
	if (account?.provider !== 'github' || !account.access_token) return '';
	try {
		const response = await fetcher('https://api.github.com/user/emails', {
			headers: {
				Authorization: 'Bearer ' + account.access_token,
				Accept: 'application/vnd.github+json',
			},
			cache: 'no-store',
			redirect: 'error',
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) return '';
		const rows = await response.json();
		return Array.isArray(rows)
			? normalize(rows.find((row) => row?.primary === true && row.verified === true)?.email)
			: '';
	} catch {
		return '';
	}
}

export function oauthSessionAllowed(token, env = process.env) {
	const provider = token?.hubUser?.split(':')[0];
	const enabled =
		(provider === 'github' && env.GITHUB_ID && env.GITHUB_SECRET) ||
		(provider === 'google' && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
	return Boolean(enabled && token.hubVerified === true && oauthPolicy(env).allows(token.email));
}
