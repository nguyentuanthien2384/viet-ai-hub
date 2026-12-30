import { ApiError, handler, openaiRequest, requireText } from '../../openai-client.js';
export const generateImageForAiDemo = handler(async ({ prompt }) => {
    const data = await openaiRequest('images/generations', { model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-flare', prompt: requireText(prompt), size: '1024x1024' });
    if (!data.data?.[0]?.b64_json) throw new ApiError(502, 'Image provider returned no base64 image');
    return data.data[0];
});
