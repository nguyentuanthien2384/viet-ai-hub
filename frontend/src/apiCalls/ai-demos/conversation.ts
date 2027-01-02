import axios from 'axios';
import type { Input, Output } from './client';
import { generateAudioApiCall } from './generateAudioApiCall';
import { generateImageApiCall } from './generateImageApiCall';
import { generateImageVariationApiCall } from './generateImageVariationApiCall';
import { complete, Progress } from './stream';

export type Tool = 'chat-bot' | 'rag-chat-bot' | 'code' | 'smart-hr' | 'photo' | 'text-to-speech';
export interface Answer {
	content?: string;
	image?: string;
	audio?: Blob;
	jobs?: Output<'generate-jd'>['generated_sequences'];
	citations?: string[];
	unanswered?: boolean;
	collection?: string;
	filename?: string;
	images?: string[];
}

export async function requestAnswer(
	tool: Tool,
	question: string,
	history: IChat[],
	en: boolean,
	signal: AbortSignal,
	update: (progress: Progress) => void,
	options: {
		source?: string;
		collection?: string;
		voice?: Input<'audio'>['voice'];
		speed?: Input<'audio'>['speed'];
		size?: Input<'generate-image'>['size'];
		count?: number;
		seed?: number;
		action?: Input<'generate-image-variation'>['action'];
	} = {},
): Promise<Answer> {
	const { source, collection, voice, speed, size, count, seed, action } = options;
	const messages: IChat[] = [...history, { role: 'user' as const, content: question }].slice(-97);
	switch (tool) {
		case 'photo': {
			const res = source
				? await generateImageVariationApiCall({
						dataToPost: { base64: source, action, size },
						signal,
					})
				: await generateImageApiCall({
						dataToPost: { prompt: question, size, count, seed },
						signal,
					});
			const { b64_json: image } = res.data;
			if (!image) throw Error('Empty image');
			return { image, images: res.data.images };
		}
		case 'text-to-speech': {
			const res = await generateAudioApiCall({
				dataToPost: { question, voice, speed },
				signal,
			});
			const { audio, mime } = res.data;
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
			const { generated_sequences: jobs } = await complete(
				'generate-jd',
				{ title: question, lang: en ? 'en' : 'vi' },
				signal,
				update,
			);
			if (!jobs?.length) throw Error('Empty job description');
			return { jobs };
		}
		case 'rag-chat-bot': {
			const dataToPost = messages.map(({ role, content }) => ({
				role: role === 'assistant' ? 'model' : 'user',
				parts: [{ text: content }],
			}));
			const { data } = await axios.post<GoogleChat & Answer>(
				'/api/rag/search',
				{ history: dataToPost, collection, language: en ? 'en' : 'vi' },
				{ signal },
			);
			const content = data.parts?.[0]?.text;
			if (!content) throw Error('Empty response');
			return { content, citations: data.citations, unanswered: data.unanswered, collection };
		}
		default: {
			if (tool === 'code')
				messages.unshift({
					role: 'system',
					content: en
						? 'You are a senior engineer. Give concise answers with fenced code blocks.'
						: 'Bạn là kỹ sư phần mềm. Trả lời ngắn gọn bằng tiếng Việt, dùng khối mã Markdown kèm tên ngôn ngữ.',
				});
			const { content } = await complete(
				'chat',
				{ messages },
				signal,
				update,
				tool === 'code',
			);
			if (!content) throw Error('Empty response');
			return { content };
		}
	}
}
