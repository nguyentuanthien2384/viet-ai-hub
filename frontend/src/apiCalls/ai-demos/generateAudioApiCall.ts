import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';

export function generateAudioApiCall(data: {
	signal?: AbortSignal;
	dataToPost: {
		question: string;
	};
}) {
	const { dataToPost } = data;
	return axios({
		signal: data.signal,
		method: 'post',
		url: `${HOST}${AI_DEMOS_URI}/audio`,
		data: { ...dataToPost, encoding: 'base64' },
	});
}
