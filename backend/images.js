import { ApiError, decodeBase64, openaiRequest } from './openai-client.js';
import { provider } from './providers.js';

function imageType(bytes) {
    if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg';
    if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    return null;
}

function editForm(model, prompt, source, mask) {
    const bytes = decodeBase64(source);
    const type = imageType(bytes);
    if (!type) throw new ApiError(400, 'Expected a PNG, JPEG or WebP image');
    const form = new FormData();
    form.set('model', model);
    form.set('prompt', prompt);
    form.set('image', new Blob([bytes], { type: 'image/' + type }), 'source.' + type);
    if (mask) {
        const png = decodeBase64(mask);
        if (imageType(png) !== 'png') throw new ApiError(400, 'Expected a PNG mask');
        form.set('mask', new Blob([png], { type: 'image/png' }), 'mask.png');
    }
    return form;
}

export async function requestImage(input, fetcher = fetch) {
    const engine = provider('IMAGE');
    const gateway = engine === 'gwai';
    const model = (gateway ? process.env.GWAI_IMAGE_MODEL : process.env.OPENAI_IMAGE_MODEL) || 'gpt-image-2.6-flare';
    // Missing input on an edit must not turn it into a billable generation.
    const edit = Object.hasOwn(input, 'source');
    const path = edit ? 'images/edits' : 'images/generations';
    const payload = edit ? editForm(model, input.prompt, input.source, input.mask)
        : { model, prompt: input.prompt, size: '1024x1024', n: 1 };
    if (gateway) {
        if (edit) payload.set('response_format', 'b64_json');
        else payload.response_format = 'b64_json';
    }
    const result = await openaiRequest(path, payload, { gateway, fetcher });
    const b64 = result?.data?.[0]?.b64_json;
    if (typeof b64 !== 'string' || b64.length > 24000000 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || !imageType(Buffer.from(b64.slice(0, 32), 'base64'))) {
        throw new ApiError(502, 'Missing or invalid image data', 'PROVIDER_INCOMPLETE');
    }
    return { b64_json: b64 };
}
