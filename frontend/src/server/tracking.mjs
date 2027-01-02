// Only send synthetic events with fixed route templates supplied by the server.
const lastEvent = new Map();
export async function reportFailure(
	route,
	status,
	requestId,
	dsn = process.env.HUB_SENTRY_DSN,
	send = fetch,
) {
	if (!dsn || (status < 500 && status !== 402 && status !== 429)) return;
	const group = route + ' ' + status;
	const now = Date.now();
	if (now - (lastEvent.get(group) || 0) < 60000) return;
	lastEvent.set(group, now);
	try {
		const url = new URL(dsn);
		const project = url.pathname.match(/^([\w/-]*\/)(\d+)$/);
		if (url.protocol !== 'https:' || !project || !/^[a-zA-Z0-9]+$/.test(url.username))
			throw Error();
		const endpoint = url.origin + project[1] + 'api/' + project[2] + '/envelope/';
		const eventId = requestId.replaceAll('-', '');
		const body =
			[
				{ event_id: eventId },
				{ type: 'event' },
				{
					event_id: eventId,
					timestamp: now / 1000,
					level: status >= 500 ? 'error' : 'warning',
					platform: 'node',
					message: 'Hub HTTP ' + group,
					tags: { route, status: String(status) },
					extra: { requestId },
				},
			]
				.map((item) => JSON.stringify(item))
				.join('\n') + '\n';
		const response = await send(endpoint, {
			method: 'POST',
			redirect: 'error',
			cache: 'no-store',
			headers: {
				'Content-Type': 'application/x-sentry-envelope',
				'X-Sentry-Auth': 'Sentry sentry_version=7, sentry_key=' + url.username,
			},
			signal: AbortSignal.timeout(3000),
			body,
		});
		if (!response.ok) throw Error();
	} catch {
		console.warn(
			JSON.stringify({ service: 'frontend', event: 'tracking_unavailable', requestId }),
		);
	}
}
