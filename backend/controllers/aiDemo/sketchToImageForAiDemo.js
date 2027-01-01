import { handler, requireText } from '../../openai-client.js';
import { requestImage } from '../../images.js';

const DEFAULT_SKETCH_PROMPT =
    'Transform this rough hand-drawn sketch into a polished, high-detail digital illustration while preserving its composition.';

export const sketchToImageForAiDemo = handler(async ({ base64, prompt }) => {
    const custom = prompt != null && String(prompt).trim() !== '';
    const result = await requestImage({
        source: base64,
        prompt: custom ? requireText(prompt, 2000) : DEFAULT_SKETCH_PROMPT,
    });
    return { ...result, image: result.b64_json };
});
