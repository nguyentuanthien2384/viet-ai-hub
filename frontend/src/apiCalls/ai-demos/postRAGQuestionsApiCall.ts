import axios from 'axios';

export function postRAGQuestionsApiCall(data: { signal?: AbortSignal; dataToPost: GoogleChat[] }) {
	return axios.post('/api/rag/search', data.dataToPost, { timeout: 125000, signal: data.signal });
}
