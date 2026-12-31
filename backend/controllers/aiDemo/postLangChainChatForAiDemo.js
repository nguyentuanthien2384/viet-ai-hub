import { ApiError, handler, openaiRequest, requireText } from '../../openai-client.js';

const MAX_SESSIONS = 50;
const MAX_HISTORY = 30;
const SYSTEM_PROMPT =
    'Bạn là trợ lý AI thông minh trên nền tảng Viet AI Hub, ghi nhớ ngữ cảnh theo từng phiên hội thoại riêng biệt.';

const sessions = new Map();

function saveSession(sessionId, history) {
    if (sessions.has(sessionId)) {
        sessions.delete(sessionId);
    } else if (sessions.size >= MAX_SESSIONS) {
        const oldestKey = sessions.keys().next().value;
        sessions.delete(oldestKey);
    }
    sessions.set(sessionId, history.slice(-MAX_HISTORY));
}

export function clearSessionStore() {
    sessions.clear();
}

export function createLangChainChatHandler(fetcher = fetch) {
    return handler(async ({ sessionId, message, reset }) => {
        const id = requireText(sessionId, 64);
        if (reset === true) {
            sessions.delete(id);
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
        const existingHistory = sessions.get(id) || [];
        const messages = [
            { role: 'system', content: SYSTEM_PROMPT },
            ...existingHistory,
            userMsg,
        ];

        const data = await openaiRequest(
            'chat/completions',
            {
                model: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini',
                messages,
            },
            { fetcher },
        );

        const reply = data.choices?.[0]?.message;
        if (!reply || typeof reply.content !== 'string') {
            throw new ApiError(502, 'Empty AI response');
        }

        const assistantMsg = { role: reply.role || 'assistant', content: reply.content };
        saveSession(id, [...existingHistory, userMsg, assistantMsg]);
        return assistantMsg;
    });
}

export const postLangChainChatForAiDemo = createLangChainChatHandler();

