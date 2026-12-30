import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import cors from 'cors';
import aiDemoController from './controllers/aiDemo.controller.js';

const app = express();
app.use(express.json({ limit: '20mb' }));
app.use(compression());
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:3000' }));
app.get('/', (_req, res) => res.send('ProtonX AI API is online!'));
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'backend', configured: Boolean(process.env.OPENAI_TOKEN) }));
app.use('/ai-demos', aiDemoController);
app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: 'Request failed' }));
const port = Number(process.env.PORT || 5001);
app.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`AI backend listening on port ${port}`));
