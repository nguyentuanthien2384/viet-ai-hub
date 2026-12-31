import express from 'express';
import { postQuestionForAiDemo } from './aiDemo/postQuestionForAiDemo.js';
import { generateImageForAiDemo } from './aiDemo/generateImageForAiDemo.js';
import { generateImageVariationForAiDemo } from './aiDemo/generateImageVariationForAiDemo.js';
import { generateAudioForAiDemo } from './aiDemo/generateAudioForAiDemo.js';
import { postSpeechToTextForAiDemo } from './aiDemo/postSpeechToTextForAiDemo.js';
import { postLangChainChatForAiDemo } from './aiDemo/postLangChainChatForAiDemo.js';
import { generateJdForAiDemo } from './aiDemo/generateJdForAiDemo.js';
import { sketchToImageForAiDemo } from './aiDemo/sketchToImageForAiDemo.js';
import { replaceObjectForAiDemo } from './aiDemo/replaceObjectForAiDemo.js';

const router = express.Router();
router.post('/chat', postQuestionForAiDemo);
router.post('/generate-image', generateImageForAiDemo);
router.post('/generate-image-variation', generateImageVariationForAiDemo);
router.post('/audio', generateAudioForAiDemo);
router.post('/speech-to-text', postSpeechToTextForAiDemo);
router.post('/lang-chain-chat', postLangChainChatForAiDemo);
router.post('/generate-jd', generateJdForAiDemo);
router.post('/sketch-to-image', sketchToImageForAiDemo);
router.post('/replace-object', replaceObjectForAiDemo);
router.post('/segment-data', (_req, res) =>
    res.status(501).json({
        error: 'Tính năng Segment Anything (SAM) hiện ở chế độ UI Preview vì cần máy chủ GPU chuyên biệt.',
    }),
);
export default router;
