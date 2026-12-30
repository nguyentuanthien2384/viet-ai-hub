import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';

export function postSpeechToTextApiCall(data: {
	dataToPost: {
		buffer: { type: 'Buffer'; data: number[] } | number[];
	};
}) {
	const { dataToPost } = data;
	return axios({
		method: 'post',
		url: `${HOST}${AI_DEMOS_URI}/speech-to-text`,
		data: dataToPost,
	});
}
