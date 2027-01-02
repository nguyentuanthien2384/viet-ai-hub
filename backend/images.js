import { ApiError, decodeBase64, openaiRequest } from './openai-client.js';
import { provider } from './providers.js';
import { photoSize } from './contracts.js';
import { imageSize } from 'image-size';
import sharp from 'sharp';

const maxPixels = 16_777_216;

function imageType(bytes) {
    if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg';
    if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    return null;
}

function upload(source) {
    const bytes = decodeBase64(source);
    const type = imageType(bytes);
    const declared = source.match(/^data:image\/(\w+);/);
    if (!type || (declared && declared[1] !== type) || bytes.length > 12 * 1024 * 1024 ||
        (type === 'png' && bytes.subarray(-8).toString('hex') !== '49454e44ae426082') ||
        (type === 'jpeg' && bytes.subarray(-2).toString('hex') !== 'ffd9') ||
        (type === 'webp' && bytes.readUInt32LE(4) !== bytes.length - 8)) {
        throw new ApiError(400, 'Expected a PNG, JPEG or WebP image');
    }
    try {
        const { width, height } = imageSize(bytes);
        if (width && height && Math.max(width, height) <= 8192 && width * height <= maxPixels)
            return { bytes, type, width, height };
    } catch { /* reject malformed image metadata below */ }
    throw new ApiError(400, 'Invalid image dimensions');
}

function editForm(model, prompt, source, mask) {
    const { bytes, type, width, height } = upload(source);
    const form = new FormData();
    form.set('model', model);
    form.set('prompt', prompt);
    form.set('image', new Blob([bytes], { type: 'image/' + type }), 'source.' + type);
    if (mask) {
        const png = upload(mask);
        if (png.type !== 'png' || png.width !== width || png.height !== height)
            throw new ApiError(400, 'Expected a matching PNG mask');
        form.set('mask', new Blob([png.bytes], { type: 'image/png' }), 'mask.png');
    }
    return form;
}

async function fitPhoto(encoded, width, height) {
    try {
        const image = sharp(Buffer.from(encoded, 'base64'), { limitInputPixels: maxPixels });
        const meta = await image.metadata();
        if (meta.width === width && meta.height === height && (meta.orientation ?? 1) === 1) {
            return encoded;
        }
        const bytes = await image.autoOrient()
            .resize(width, height, { fit: 'cover', position: 'centre' })
            .toBuffer();
        return bytes.toString('base64');
    } catch {
        throw new ApiError(502, 'Invalid provider image', 'PROVIDER_INCOMPLETE');
    }
}

export async function requestImage(input, fetcher = fetch) {
    const engine = provider('IMAGE');
    const gateway = engine === 'gwai';
    const model = (gateway ? process.env.GWAI_IMAGE_MODEL : process.env.OPENAI_IMAGE_MODEL) || 'gpt-image-2.6-flare';
    // Missing input on an edit must not turn it into a billable generation.
    const edit = Object.hasOwn(input, 'source');
    const path = edit ? 'images/edits' : 'images/generations';
    const { size = '1024x1024', count = 1, seed } = input;
    if (!photoSize.options.includes(size) || ![1,2,3,4].includes(count) ||
        (seed !== undefined && (!Number.isSafeInteger(seed) || seed < 0 || seed > 2147483647))) {
        throw new ApiError(400, 'Invalid image options');
    }
    if (seed !== undefined && process.env.IMAGE_SUPPORTS_SEED !== '1') throw new ApiError(400, 'Seed unavailable');
    const payload = edit ? editForm(model, input.prompt, input.source, input.mask)
        : { model, prompt: input.prompt, size, n: count, ...(seed !== undefined && {seed}) };
    if (edit && input.transparent) payload.set('background','transparent');
    if (gateway) {
        if (edit) payload.set('response_format', 'b64_json');
        else payload.response_format = 'b64_json';
    }
    const result = await openaiRequest(path, payload, { gateway, fetcher });
    const images = Array.isArray(result?.data) && result.data.map(item => item?.b64_json);
    if (!images || images.length !== count || images.some(b64 => typeof b64 !== 'string' ||
        b64.length > 24000000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64) ||
        !imageType(Buffer.from(b64.slice(0, 32), 'base64')))) {
        throw new ApiError(502, 'Missing or invalid image data', 'PROVIDER_INCOMPLETE');
    }
    // Only Photo Studio requests a target size. Leave other edits on their original canvas.
    if (!edit || input.size !== undefined) {
        const [width, height] = size.split('x').map(Number);
        // Decode one image at a time to limit peak memory for batches.
        for (let i = 0; i < images.length; i++) {
            images[i] = await fitPhoto(images[i], width, height);
        }
    }
    return count === 1 ? { b64_json: images[0] } : { b64_json: images[0], images };
}
