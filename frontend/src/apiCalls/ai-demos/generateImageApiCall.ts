import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';

export function generateImageApiCall(data: {
	signal?: AbortSignal;
	dataToPost: {
		prompt: string;
	};
}) {
	const { dataToPost } = data;
	return axios({
		signal: data.signal,
		method: 'post',
		url: `${HOST}${AI_DEMOS_URI}/generate-image`,
		data: dataToPost,
	});
}
