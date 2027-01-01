import { chatCompletion } from '../../providers.js';
import { ApiError, handler, validateMessages } from '../../openai-client.js';
export const postQuestionForAiDemo = handler(async ({ questions, messages }) => {
    const history = questions ?? messages;
    if (!validateMessages(history)) throw new ApiError(400, 'Invalid chat messages');
    return chatCompletion(history);
});
