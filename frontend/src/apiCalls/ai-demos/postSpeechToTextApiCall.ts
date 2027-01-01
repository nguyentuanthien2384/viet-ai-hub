import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';

export function postSpeechToTextApiCall(data: {
	signal?: AbortSignal;
	dataToPost: {
		buffer: { type: 'base64'; data: string };
	};
}) {
	const { dataToPost } = data;
	return axios({
		signal: data.signal,
		method: 'post',
		url: `${HOST}${AI_DEMOS_URI}/speech-to-text`,
		data: dataToPost,
	});
}
