import { ApiError, handler, openaiRequest, decodeBase64 } from '../../openai-client.js';
export const generateImageVariationForAiDemo = handler(async ({ base64 }) => {
    const form = new FormData();
    form.set('model', process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-flare');
    form.set('prompt', 'Create a new variation of the source image, preserving its main subject and style.');
    const bytes = decodeBase64(base64);
    const isJpeg = bytes[0] === 255 && bytes[1] === 216;
    const isWebp = bytes.toString('ascii', 8, 12) === 'WEBP';
    const ext = isJpeg ? 'jpeg' : isWebp ? 'webp' : 'png';
    form.set('image', new Blob([bytes], { type: `image/${ext}` }), `source.${ext}`);
    const data = await openaiRequest('images/edits', form);
    if (!data.data?.[0]?.b64_json) throw new ApiError(502, 'Image provider returned no base64 image');
    return data.data[0];
});
