import { z } from 'zod';

const text = (max = 20000) => z.string().min(1).max(max).regex(/\S/);
const message = z.strictObject({ role: z.enum(['user', 'assistant', 'system']), content: text() });
const messages = z.array(message).min(1).max(100);
const answer = z.object({ role: z.literal('assistant'), content: z.string() });
const base64 = z.string().min(1).max(18000000);
export const photoSize = z.enum(['1024x1024', '1536x1024', '1024x1536']);
const image = z.object({ b64_json: z.string(), images: z.array(z.string()).optional() });
const edit = image.extend({ image: z.string() });
const sessionId = text(64);
const bytes = z.array(z.int().min(0).max(255)).min(1).max(5242880);
const binary = z.strictObject({ type: z.literal('base64'), data: z.string().min(1).max(6990508) });
const buffer = z.strictObject({ type: z.literal('Buffer'), data: bytes });
const contract = (input, output, streaming = false) => ({ input, output, streaming });

export const contracts = {
    chat: contract(z.union([z.strictObject({ messages }), z.strictObject({ questions: messages })]), answer, true),
    'lang-chain-chat': contract(z.union([
        z.strictObject({ sessionId, reset: z.literal(true) }),
        z.strictObject({
            sessionId, reset: z.literal(false).optional(),
            message: message.extend({ role: z.literal('user') }),
            history: z.array(message.extend({ role: z.enum(['user', 'assistant']) })).max(30).optional(),
        }),
    ]), z.union([answer, z.object({ ok: z.literal(true), sessionId })]), true),
    'generate-jd': contract(z.strictObject({ title: text(300), lang: z.enum(['vi', 'en']).optional() }),
        z.object({ generated_sequences: z.array(z.object({ _id: z.string(), content: z.string() })).length(2) }), true),
    'generate-image': contract(z.strictObject({
        prompt: text(), count: z.int().min(1).max(4).optional(),
        size: photoSize.optional(),
        seed: z.int().min(0).max(2147483647).optional(),
    }), image),
    'generate-image-variation': contract(z.strictObject({
        base64, action: z.literal('remove').optional(), size: photoSize.optional(),
    }), image),
    'sketch-to-image': contract(z.strictObject({ base64, prompt: z.string().max(2000).optional() }), edit),
    'replace-object': contract(z.strictObject({ base64Original: base64, base64Masked: base64.optional(), prompt: text(2000) }), edit),
    audio: contract(z.strictObject({
        question: text(4096), encoding: z.literal('base64').optional(),
        voice: z.enum(['neutral', 'bright', 'calm']).optional(), speed: z.literal([0.8, 1, 1.2]).optional(),
    }), z.object({
        mime: z.enum(['audio/wav', 'audio/mpeg']),
        audio: z.union([binary.extend({ data: z.string() }), buffer.extend({ data: z.array(z.number()) })]),
    })),
    'speech-to-text': contract(z.strictObject({
        buffer: z.union([binary, buffer, bytes]), diarize: z.boolean().optional(),
    }), z.object({ text: z.string(), segments: z.array(z.object({
        start: z.number(), end: z.number(), speaker: z.string(), text: z.string(),
    })).optional() })),
};

export function validate(name) {
    const { input } = contracts[name];
    return (req, res, next) => {
        if (!req.is('application/json')) return res.status(415).json({ error: 'JSON required' });
        // Reject oversized collections before Zod allocates an issue per invalid item.
        const body = req.body;
        const recording = Array.isArray(body?.buffer) ? body.buffer : body?.buffer?.data;
        if (Array.isArray(body) || [body?.messages, body?.questions, body?.history].some(
            list => Array.isArray(list) && list.length > 100) ||
            (Array.isArray(recording) && (recording.length > 5242880 ||
             !recording.every(n => Number.isInteger(n) && n >= 0 && n <= 255)))) {
            return res.status(400).json({ error: 'Invalid payload', code: 'INVALID_PAYLOAD' });
        }
        const parsed = input.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: 'Invalid payload', code: 'INVALID_PAYLOAD' });
        req.body = parsed.data;
        next();
    };
}
