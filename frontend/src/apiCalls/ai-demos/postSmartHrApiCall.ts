import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';

export function postSmartHrApiCall(data: {
	signal?: AbortSignal;
	dataToPost: {
		title: string;
		lang: string;
	};
}) {
	const { dataToPost } = data;
	return axios({
		signal: data.signal,
		method: 'post',
		url: `${HOST}${AI_DEMOS_URI}/generate-jd`,
		data: dataToPost,
	});
}
