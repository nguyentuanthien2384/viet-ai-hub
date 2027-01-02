import { handler } from '../../openai-client.js';
import { requestImage } from '../../images.js';

export const generateImageVariationForAiDemo = handler(({ base64,action }) => requestImage({
    source: base64,
    transparent: action === 'remove',
    prompt: action === 'remove' ? 'Remove the background. Preserve only the foreground subject on a transparent background.' : 'Create a new variation of the source image, preserving its main subject and style.',
}));
