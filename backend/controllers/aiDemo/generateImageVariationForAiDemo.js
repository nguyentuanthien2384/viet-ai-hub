import { handler } from '../../openai-client.js';
import { requestImage } from '../../images.js';

export const generateImageVariationForAiDemo = handler(({ base64 }) => requestImage({
    source: base64,
    prompt: 'Create a new variation of the source image, preserving its main subject and style.',
}));
