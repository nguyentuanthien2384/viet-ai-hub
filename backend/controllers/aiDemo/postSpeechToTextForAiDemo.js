import { ApiError, handler, openaiRequest } from '../../openai-client.js';
export const postSpeechToTextForAiDemo = handler(async ({ buffer }) => {
    const values = Array.isArray(buffer) ? buffer : buffer?.data;
    if (!Array.isArray(values) || !values.length || values.length > 10000000 || !values.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) throw new ApiError(400, 'Invalid audio buffer');
    const bytes = Buffer.from(values);
    const wav = bytes.toString('ascii', 0, 4) === 'RIFF';
    const form = new FormData();
    form.set('file', new Blob([bytes], { type: wav ? 'audio/wav' : 'audio/webm' }), wav ? 'audio.wav' : 'audio.webm');
    form.set('model', process.env.OPENAI_STT_MODEL || 'gpt-transcribe');
    return openaiRequest('audio/transcriptions', form);
});
