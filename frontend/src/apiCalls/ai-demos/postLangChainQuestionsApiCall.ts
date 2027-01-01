import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';

export function postLangChainQuestionsApiCall(data: {
	signal?: AbortSignal;
	dataToPost: { sessionId: string; message?: IChat; reset?: boolean };
}) {
	return axios.post(`${HOST}${AI_DEMOS_URI}/lang-chain-chat`, data.dataToPost, {
		signal: data.signal,
	});
}
