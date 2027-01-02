import { MongoServerError } from 'mongodb';
import { z } from 'zod';
import { database } from './accounts';

type Bucket = {
	_id: string;
	owner: string;
	month: string;
	requests: number;
	reservedMicros?: number;
	days: Record<string, number>;
};
function period() {
	const date = new Date().toISOString();
	return { month: date.slice(0, 7), day: date.slice(8, 10) };
}
function limits() {
	const daily = Number(process.env.HUB_DAILY_LIMIT || 0);
	const monthly = Number(process.env.HUB_MONTHLY_LIMIT || 0);
	if (![daily, monthly].every((n) => Number.isSafeInteger(n) && n >= 0))
		throw Error('Invalid quota');
	return { daily, monthly };
}

// Reserve the configured worst-case cost before dispatch. Integer microdollars
// keep the MongoDB predicate and increment exact across concurrent replicas.
export function budget(moduleId: string) {
	const usd = Number(process.env.HUB_MONTHLY_BUDGET_USD || 0);
	if (usd === 0) return { limit: 0, amount: 0 };
	const caps = z
		.record(z.string(), z.number().positive())
		.parse(JSON.parse(process.env.HUB_REQUEST_CAPS_USD || '{}'));
	// X-Module is user-controlled. Chat and code use the same upstream endpoint.
	const amount = Math.ceil((caps[moduleId === 'code' ? 'chat' : moduleId] ?? caps['*']) * 1e6);
	const limit = Math.floor(usd * 1e6);
	if (![amount, limit].every((n) => Number.isSafeInteger(n) && n > 0))
		throw Error('Invalid provider budget');
	return { limit, amount };
}

export async function reserveUsage(owner: string, moduleId: string) {
	const store = await database();
	const { daily, monthly } = limits();
	const { limit, amount } = budget(moduleId);
	if (!store) {
		if (daily || monthly || limit) throw Error('Quotas require MongoDB');
		return null;
	}
	if (amount > limit) return false;
	const { db } = store;
	const { month, day } = period();
	const bucketId = `${owner}/${month}`;
	const today = `days.${day}`;
	const buckets = db.collection<Bucket>('usage');
	let row;
	try {
		row = await buckets.findOneAndUpdate(
			{
				_id: bucketId,
				...(limit && {
					$and: [
						{
							$or: [
								{ reservedMicros: { $exists: false } },
								{ reservedMicros: { $lte: limit - amount } },
							],
						},
					],
				}),
				...(monthly && { requests: { $lt: monthly } }),
				...(daily && {
					$or: [{ [today]: { $exists: false } }, { [today]: { $lt: daily } }],
				}),
			},
			{
				$inc: { requests: 1, [today]: 1, reservedMicros: amount },
				$setOnInsert: { owner, month },
			},
			{ upsert: true, returnDocument: 'after' },
		);
	} catch (e) {
		// If the quota predicate fails MongoDB cannot insert a second bucket with the same id.
		if (e instanceof MongoServerError && e.code === 11000) return false;
		throw e;
	}
	if (!row) return false;
	const warning =
		(limit > 0 && (row.reservedMicros || 0) >= limit * 0.8) ||
		(monthly > 0 && row.requests >= monthly * 0.8) ||
		(daily > 0 && row.days[day] >= daily * 0.8);
	async function record(
		provider: string,
		input: number,
		output: number,
		estimated: boolean,
		cached = false,
	) {
		if (cached) {
			await buckets.updateOne(
				{ _id: bucketId },
				{ $inc: { reservedMicros: -amount, cacheHits: 1 } },
			);
			return;
		}
		const tariffs = z
			.record(
				z.string(),
				z.object({
					input: z.number().nonnegative().default(0),
					output: z.number().nonnegative().default(0),
					request: z.number().nonnegative().default(0),
				}),
			)
			.safeParse(JSON.parse(process.env.HUB_PRICES_USD || '{}'));
		const rate = tariffs.data?.[`${provider}/${moduleId}`] ?? tariffs.data?.[provider];
		const usd = rate ? rate.request + (input * rate.input + output * rate.output) / 1000000 : 0;
		const key = `modules.${moduleId}_${provider}.`;
		await buckets.updateOne(
			{ _id: bucketId },
			{
				$inc: {
					[`${key}requests`]: 1,
					[`${key}input`]: input,
					[`${key}output`]: output,
					[`${key}estimated`]: Number(estimated),
					[`${key}unpriced`]: Number(!rate),
					[`${key}usd`]: usd,
				},
			},
		);
	}
	return { warning, record };
}

export async function report(owner: string, admin: boolean) {
	const store = await database();
	if (!store) return { managed: false, admin };
	const { db } = store;
	const { month, day } = period();
	const rows = await db
		.collection('usage')
		.find({ month, ...(!admin && { owner }) })
		.toArray();
	const quality = admin
		? await db
				.collection('conversations')
				.aggregate([
					{
						$match: {
							$or: [
								{ 'turns.feedback': { $exists: true } },
								{ 'turns.unanswered': true },
							],
						},
					},
					{ $unwind: '$turns' },
					{
						$match: {
							$or: [
								{ 'turns.feedback': { $exists: true } },
								{ 'turns.unanswered': true },
							],
						},
					},
					{
						$group: {
							_id: {
								tool: '$tool',
								rating: { $ifNull: ['$turns.feedback.rating', ''] },
								unanswered: { $ifNull: ['$turns.unanswered', false] },
							},
							count: { $sum: 1 },
							examples: {
								$lastN: {
									n: 5,
									input: {
										question: { $substrCP: ['$turns.question', 0, 240] },
										note: '$turns.feedback.note',
									},
								},
							},
						},
					},
				])
				.toArray()
		: [];
	return { managed: true, owner, admin, rows, quality, day, month, ...limits() };
}
