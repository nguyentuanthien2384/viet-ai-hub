import { ApiError, decodeBase64, handler, openaiRequest, requireText } from '../../openai-client.js';

function detectImageType(bytes) {
    if (bytes[0] === 255 && bytes[1] === 216) return 'jpeg';
    if (bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    return 'png';
}

export const replaceObjectForAiDemo = handler(async ({ base64Original, base64Masked, prompt }) => {
    const origBytes = decodeBase64(base64Original);
    const editPrompt = requireText(prompt, 2000);
    const maskBytes = base64Masked ? decodeBase64(base64Masked) : null;

    const ext = detectImageType(origBytes);
    const form = new FormData();
    form.set('model', process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-flare');
    form.set('prompt', editPrompt);
    form.set('image', new Blob([origBytes], { type: `image/${ext}` }), `source.${ext}`);
    if (maskBytes) {
        form.set('mask', new Blob([maskBytes], { type: 'image/png' }), 'mask.png');
    }

    const data = await openaiRequest('images/edits', form);
    const b64 = data.data?.[0]?.b64_json;
    if (!b64) throw new ApiError(502, 'Image provider returned no base64 image');
    return { b64_json: b64, image: b64 };
});

