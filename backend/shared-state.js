import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { ApiError } from './openai-client.js';

let pool;
let opening;
export const sharedStateEnabled = () => Boolean(process.env.HUB_STATE_MONGODB_URI);

async function open() {
    const mongo = new MongoClient(process.env.HUB_STATE_MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
        waitQueueTimeoutMS: 4000,
        socketTimeoutMS: 10000,
        maxPoolSize: 10,
    });
    try {
        const db = mongo.db();
        const quotas = db.collection('backend_limits');
        const chats = db.collection('backend_sessions');
        for (const collection of [quotas, chats]) {
            await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
        }
        pool = mongo;
        return { quotas, chats };
    } catch {
        await mongo.close();
        throw new ApiError(503, 'State database unavailable');
    }
}

async function collections() {
    opening ??= open().catch((error) => {
        opening = undefined;
        throw error;
    });
    return opening;
}

export async function stateReady() {
    if (!sharedStateEnabled()) return false;
    await collections();
    await pool.db().command({ ping: 1 }, { timeoutMS: 3500 });
    return true;
}

export async function closeState() {
    await pool?.close();
    pool = undefined;
    opening = undefined;
}

export async function consumeQuota(user, now, limit) {
    const { quotas } = await collections();
    const minute = Math.floor(now / 60000);
    const until = (minute + 1) * 60000;
    const entry = await quotas.findOneAndUpdate(
        { _id: `${user}:${minute}` },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(until) } },
        { upsert: true, returnDocument: 'after' },
    );
    return entry.count > limit ? Math.ceil((until - now) / 1000) : 0;
}

export async function resetChat(key) {
    const { chats } = await collections();
    await chats.deleteOne({ _id: key });
}

export async function acquireChat(key, ttl) {
    const { chats } = await collections();
    const now = new Date();
    const lease = randomUUID();
    let current;
    try {
        current = await chats.findOneAndUpdate(
            { _id: key, $or: [{ lockedUntil: { $exists: false } }, { lockedUntil: { $lte: now } }] },
            { $set: { lease, lockedUntil: new Date(now.getTime() + 125000),
                      expiresAt: new Date(now.getTime() + ttl) } },
            { upsert: true, returnDocument: 'before' },
        );
    } catch (error) {
        if (error.code === 11000) throw new ApiError(409, 'A reply is already pending');
        throw new ApiError(503, 'State database unavailable');
    }
    const history = current?.expiresAt > now ? current.history || [] : [];
    return {
        history,
        async finish(next) {
            // A reset or replacement invalidates the lease. Never upsert an old response.
            await chats.updateOne({ _id: key, lease }, {
                $set: { history: next, expiresAt: new Date(Date.now() + ttl) },
                $unset: { lease: '', lockedUntil: '' },
            });
        },
    };
}
