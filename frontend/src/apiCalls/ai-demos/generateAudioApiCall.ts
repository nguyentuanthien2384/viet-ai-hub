import { endpoint, Input } from './client';

const audio = endpoint('audio');
export function generateAudioApiCall(data: {
	dataToPost: Omit<Input<'audio'>, 'encoding'>;
	signal?: AbortSignal;
}) {
	return audio({ ...data, dataToPost: { ...data.dataToPost, encoding: 'base64' } });
}
