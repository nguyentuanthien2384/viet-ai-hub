import axios from 'axios';

export function postRAGQuestionsApiCall(data: { dataToPost: GoogleChat[] }) {
	return axios.post('/api/rag/search', data.dataToPost, { timeout: 120000 });
}
