import { ApiError, handler, openaiRequest, validateMessages } from '../../openai-client.js';
export const postQuestionForAiDemo = handler(async ({ questions, messages }) => {
    const history = questions ?? messages;
    if (!validateMessages(history)) throw new ApiError(400, 'Invalid chat messages');
    const data = await openaiRequest('chat/completions', { model: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini', messages: history });
    if (!data.choices?.[0]?.message) throw new ApiError(502, 'Empty AI response');
    return data.choices[0].message;
});
