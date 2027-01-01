import { handler, requireText } from '../../openai-client.js';
import { requestImage } from '../../images.js';

export const replaceObjectForAiDemo = handler(async ({ base64Original, base64Masked, prompt }) => {
    const result = await requestImage({
        source: base64Original,
        mask: base64Masked,
        prompt: requireText(prompt, 2000),
    });
    return { ...result, image: result.b64_json };
});
