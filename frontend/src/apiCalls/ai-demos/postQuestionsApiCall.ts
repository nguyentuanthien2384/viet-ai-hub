import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';

export function postQuestionsApiCall(data: {
	signal?: AbortSignal;
	dataToPost: {
		messages: IChat[];
	};
}) {
	const { dataToPost } = data;
	return axios({
		signal: data.signal,
		method: 'post',
		url: `${HOST}${AI_DEMOS_URI}/chat`,
		data: { questions: dataToPost.messages },
	});
}
