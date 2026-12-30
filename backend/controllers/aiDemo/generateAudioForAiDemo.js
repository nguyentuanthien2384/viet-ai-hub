import { handler, openaiRequest, requireText } from '../../openai-client.js';
export const generateAudioForAiDemo = handler(async ({ question }) => {
    const audio = await openaiRequest('audio/speech', { model: process.env.OPENAI_TTS_MODEL || 'tts-1', input: requireText(question, 4096), voice: 'alloy' }, { binary: true });
    return { audio };
});
