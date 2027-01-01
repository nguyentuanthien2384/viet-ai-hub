import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';

export function sketchToImageApiCall(data: {
	signal?: AbortSignal;
	dataToPost: Record<string, unknown>;
}) {
	const { dataToPost } = data;
	return axios({
		signal: data.signal,
		method: 'post',
		url: `${HOST}${AI_DEMOS_URI}/sketch-to-image`,
		data: dataToPost,
	});
}
