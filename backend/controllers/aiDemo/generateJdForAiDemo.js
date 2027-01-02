import { claudeText } from '../../anthropic.js';
import { generateText, geminiContent, provider, readText, textModel } from '../../providers.js';
import { runText } from '../../resilience.js';
import { ApiError, handler, requireText } from '../../openai-client.js';

const JD_SPLIT_MARKER = '---JD_SPLIT---';

export function createGenerateJdHandler(fetcher = fetch) {
    return handler(async ({ title, lang }, owner, stream, context) => {
        const jobTitle = requireText(title, 300);
        const language = lang === 'en' ? 'tiếng Anh' : 'tiếng Việt';

        const request = `Vị trí tuyển dụng: ${jobTitle} (Ngôn ngữ: ${language})`;
        const instructions = 'Soạn hai bản mô tả công việc khác nhau bằng Markdown. Mỗi bản gồm tổng quan, trách nhiệm, yêu cầu và quyền lợi. Không tự đặt lương hoặc thông tin liên hệ.';
        return runText(provider('CHAT'), request, fetcher, stream, context,
            (engine, send) => generate(engine, send, stream, request, instructions));
    });
}

async function generate(engine, fetcher, stream, request, instructions) {
    let parts;
    if (engine === 'gemini' || engine === 'anthropic' || engine === 'gwai') {
        const schema = {
            type: 'object', additionalProperties: false,
            properties: {
                formal: { type: 'string', description: 'A formal job description in the requested language' },
                friendly: { type: 'string', description: 'A welcoming job description in the requested language' },
            },
            required: ['formal', 'friendly'],
        };
        const json = engine !== 'gemini'
            ? await claudeText([{ role: 'system', content: instructions }, { role: 'user', content: request }],
                { schema, fetcher, stream, maxTokens: 6000, provider: engine })
            : readText(await geminiContent(textModel(), {
                systemInstruction: { parts: [{ text: instructions }] },
                contents: [{ role: 'user', parts: [{ text: request }] }],
                generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
            }, fetcher, stream));
        try {
            const { formal, friendly } = JSON.parse(json);
            parts = [formal, friendly];
        } catch { throw new ApiError(502, 'Invalid job descriptions'); }
    } else {
        const { content } = await generateText(engine, [
            { role: 'system', content: `${instructions} Ngăn cách hai bản bằng chuỗi ${JD_SPLIT_MARKER}.` },
            { role: 'user', content: request },
        ], fetcher, stream);
        parts = content.split(JD_SPLIT_MARKER);
    }
    if (parts.length !== 2 || parts.some(p => typeof p !== 'string' || !p.trim())
        || parts[0].trim() === parts[1].trim()) {
        throw new ApiError(502, 'Expected two different job descriptions');
    }
    return {
        generated_sequences: parts.map((part, idx) => ({
            _id: String(idx + 1),
            content: part.trim(),
        })),
    };
}

export const generateJdForAiDemo = createGenerateJdHandler();
