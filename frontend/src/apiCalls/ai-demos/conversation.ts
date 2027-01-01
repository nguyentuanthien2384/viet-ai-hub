import { generateAudioApiCall } from './generateAudioApiCall';
import { generateImageApiCall } from './generateImageApiCall';
import { generateImageVariationApiCall } from './generateImageVariationApiCall';
import { postRAGQuestionsApiCall } from './postRAGQuestionsApiCall';
import { postQuestionsApiCall } from './postQuestionsApiCall';
import { postSmartHrApiCall } from './postSmartHrApiCall';

export type Tool = 'chat-bot' | 'rag-chat-bot' | 'code' | 'smart-hr' | 'photo' | 'text-to-speech';
export interface Answer {
	content?: string;
	image?: string;
	audio?: Blob;
	jobs?: IJd[];
}

export async function requestAnswer(
	tool: Tool,
	question: string,
	history: IChat[],
	en: boolean,
	signal: AbortSignal,
	source?: string,
): Promise<Answer> {
	const messages = [...history, { role: 'user', content: question }].slice(-97);
	switch (tool) {
		case 'photo': {
			const res = source
				? await generateImageVariationApiCall({ dataToPost: { base64: source }, signal })
				: await generateImageApiCall({ dataToPost: { prompt: question }, signal });
			const { b64_json: image } = res.data as { b64_json: string };
			if (!image) throw Error('Empty image');
			return { image };
		}
		case 'text-to-speech': {
			const res = await generateAudioApiCall({ dataToPost: { question }, signal });
			const { audio, mime } = res.data as {
				audio: { data: string | number[] };
				mime?: string;
			};
			if (!audio?.data?.length) throw Error('Empty audio');
			const bytes =
				typeof audio.data === 'string'
					? Uint8Array.from(atob(audio.data), (ch) => ch.charCodeAt(0))
					: new Uint8Array(audio.data);
			return {
				audio: new Blob([bytes], {
					type: mime === 'audio/wav' ? 'audio/wav' : 'audio/mpeg',
				}),
			};
		}
		case 'smart-hr': {
			const res = await postSmartHrApiCall({
				dataToPost: { title: question, lang: en ? 'en' : 'vi' },
				signal,
			});
			const { generated_sequences: jobs } = res.data as { generated_sequences: IJd[] };
			if (!jobs?.length) throw Error('Empty job description');
			return { jobs };
		}
		case 'rag-chat-bot': {
			const dataToPost = messages.map(({ role, content }) => ({
				role: role === 'assistant' ? 'model' : 'user',
				parts: [{ text: content }],
			}));
			const res = await postRAGQuestionsApiCall({ dataToPost, signal });
			const content = (res.data as GoogleChat).parts?.[0]?.text;
			if (!content) throw Error('Empty response');
			return { content };
		}
		default: {
			if (tool === 'code')
				messages.unshift({
					role: 'system',
					content: en
						? 'You are a senior engineer. Give concise answers with fenced code blocks.'
						: 'Bạn là kỹ sư phần mềm. Trả lời ngắn gọn bằng tiếng Việt, dùng khối mã Markdown kèm tên ngôn ngữ.',
				});
			const res = await postQuestionsApiCall({ dataToPost: { messages }, signal });
			const { content } = res.data as IChat;
			if (!content) throw Error('Empty response');
			return { content };
		}
	}
}
