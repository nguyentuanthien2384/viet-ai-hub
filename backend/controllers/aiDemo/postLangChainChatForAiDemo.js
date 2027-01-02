import { chatCompletion } from '../../providers.js';
import { ApiError, handler, requireText, validateMessages } from '../../openai-client.js';

import { acquireChat, resetChat, sharedStateEnabled } from '../../shared-state.js';

const MAX_SESSIONS = 50;
const MAX_HISTORY = 30;
const SYSTEM_PROMPT =
    'Bạn là trợ lý AI thông minh trên nền tảng Viet AI Hub, ghi nhớ ngữ cảnh theo từng phiên hội thoại riêng biệt.';

const sessions = new Map();

const SESSION_TTL = 30 * 60_000;

function openSession(key) {
    const now = Date.now();
    for (const [id, session] of sessions) {
        if (session.expires <= now) sessions.delete(id);
    }
    const session = sessions.get(key) || { history: [], busy: false };
    if (session.busy) throw new ApiError(409, 'A reply is already pending');
    sessions.delete(key);
    if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    session.expires = now + SESSION_TTL;
    session.busy = true;
    sessions.set(key, session);
    return session;
}

export function clearSessionStore() {
    sessions.clear();
}

export function createLangChainChatHandler(fetcher = fetch) {
    return handler(async ({ sessionId, message, reset, history }, owner, stream, context) => {
        if (!owner) throw new ApiError(401, 'Authentication required');
        const id = requireText(sessionId, 64);
        const key = `${owner}:${id}`;
        if (reset === true) {
            if (sharedStateEnabled()) await resetChat(key);
            else sessions.delete(key);
            return { ok: true, sessionId: id };
        }
        if (
            !message ||
            message.role !== 'user' ||
            typeof message.content !== 'string' ||
            !message.content.trim() ||
            message.content.length > 20000
        ) {
            throw new ApiError(400, 'Invalid session message');
        }

        const userMsg = { role: 'user', content: message.content.trim() };
        // A restored thread can outlive the ephemeral lock/session. Never trust client system roles.
        if (history !== undefined && (!Array.isArray(history) || history.length > MAX_HISTORY ||
            (history.length && (!validateMessages(history) ||
            history.some((m, i) => m.role !== (i % 2 ? 'assistant' : 'user')) || history.length % 2)))) {
            throw new ApiError(400, 'Invalid session history');
        }
        const session = sharedStateEnabled() ? await acquireChat(key, SESSION_TTL) : openSession(key);
        try {
            if (history) session.history = history.map(({role,content}) => ({role,content}));
            const messages = [
                { role: 'system', content: SYSTEM_PROMPT },
                ...session.history,
                userMsg,
            ];

            const assistantMsg = await chatCompletion(messages, fetcher, stream, context);
            session.history = [...session.history, userMsg, assistantMsg].slice(-MAX_HISTORY);
            return assistantMsg;
        } finally {
            // A reset can remove this session while the provider is still running.
            // Never reinsert it when the old response arrives.
            if (session.finish) await session.finish(session.history);
            else session.busy = false;
        }
    });
}

export const postLangChainChatForAiDemo = createLangChainChatHandler();
