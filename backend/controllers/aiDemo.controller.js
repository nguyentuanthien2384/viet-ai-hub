import express from 'express';
import { postQuestionForAiDemo } from './aiDemo/postQuestionForAiDemo.js';
import { generateImageForAiDemo } from './aiDemo/generateImageForAiDemo.js';
import { generateImageVariationForAiDemo } from './aiDemo/generateImageVariationForAiDemo.js';
import { generateAudioForAiDemo } from './aiDemo/generateAudioForAiDemo.js';
import { postSpeechToTextForAiDemo } from './aiDemo/postSpeechToTextForAiDemo.js';
const router = express.Router();
router.post('/chat', postQuestionForAiDemo);
router.post('/generate-image', generateImageForAiDemo);
router.post('/generate-image-variation', generateImageVariationForAiDemo);
router.post('/audio', generateAudioForAiDemo);
router.post('/speech-to-text', postSpeechToTextForAiDemo);
for (const path of ['/lang-chain-chat', '/generate-jd', '/replace-object', '/sketch-to-image', '/segment-data']) {
    router.post(path, (_req, res) => res.status(501).json({ error: 'This feature requires an additional backend not included in the supplied source.' }));
}
export default router;
