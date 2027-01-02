import { handler, requireText } from '../../openai-client.js';
import { requestImage } from '../../images.js';

export const generateImageForAiDemo = handler(({ prompt,size,count,seed }) =>
    requestImage({ prompt: requireText(prompt),size,count,seed }));
