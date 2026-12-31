import { ApiError, decodeBase64, handler, openaiRequest } from '../../openai-client.js';

const DEFAULT_SKETCH_PROMPT =
    'Transform this rough hand-drawn sketch into a polished, high-detail digital illustration while preserving its composition.';

function detectImageType(bytes) {
    if (bytes[0] === 255 && bytes[1] === 216) return 'jpeg';
    if (bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    return 'png';
}

export const sketchToImageForAiDemo = handler(async ({ base64, prompt }) => {
    const bytes = decodeBase64(base64);
    let editPrompt = DEFAULT_SKETCH_PROMPT;
    if (prompt !== undefined && prompt !== null && String(prompt).trim() !== '') {
        if (typeof prompt !== 'string' || prompt.length > 2000) {
            throw new ApiError(400, 'Invalid prompt');
        }
        editPrompt = prompt.trim();
    }

    const ext = detectImageType(bytes);
    const form = new FormData();
    form.set('model', process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-flare');
    form.set('prompt', editPrompt);
    form.set('image', new Blob([bytes], { type: `image/${ext}` }), `sketch.${ext}`);

    const data = await openaiRequest('images/edits', form);
    const b64 = data.data?.[0]?.b64_json;
    if (!b64) throw new ApiError(502, 'Image provider returned no base64 image');
    return { b64_json: b64, image: b64 };
});

