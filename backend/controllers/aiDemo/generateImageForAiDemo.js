import { handler, requireText } from '../../openai-client.js';
import { requestImage } from '../../images.js';

export const generateImageForAiDemo = handler(({ prompt }) =>
    requestImage({ prompt: requireText(prompt) }));
