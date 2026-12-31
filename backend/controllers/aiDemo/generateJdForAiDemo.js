import { ApiError, handler, openaiRequest, requireText } from '../../openai-client.js';

const JD_SPLIT_MARKER = '---JD_SPLIT---';

export function createGenerateJdHandler(fetcher = fetch) {
    return handler(async ({ title, lang }) => {
        const jobTitle = requireText(title, 300);
        const language = lang === 'en' ? 'tiếng Anh' : 'tiếng Việt';

        const data = await openaiRequest(
            'chat/completions',
            {
                model: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini',
                messages: [
                    {
                        role: 'system',
                        content:
                            'Bạn là chuyên gia tuyển dụng nhân sự (Smart HR). Hãy soạn 2 phương án Mô tả công việc (Job Description) chuyên nghiệp bằng Markdown (gồm Tổng quan, Trách nhiệm, Yêu cầu, Quyền lợi), ngăn cách nhau đúng bằng chuỗi ---JD_SPLIT---.',
                    },
                    {
                        role: 'user',
                        content: `Vị trí tuyển dụng: ${jobTitle} (Ngôn ngữ: ${language})`,
                    },
                ],
            },
            { fetcher },
        );

        const content = data.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || !content.trim()) {
            throw new ApiError(502, 'Empty AI response');
        }

        const rawParts = content
            .split(JD_SPLIT_MARKER)
            .map((part) => part.trim())
            .filter(Boolean);
        const parts = rawParts.length > 0 ? rawParts : [content.trim()];

        return {
            generated_sequences: parts.map((part, idx) => ({
                _id: String(idx + 1),
                content: part,
            })),
        };
    });
}

export const generateJdForAiDemo = createGenerateJdHandler();

