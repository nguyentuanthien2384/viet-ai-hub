# Integration report

## API contract

| Browser | Destination | Request | Response |
|---|---|---|---|
| POST /api/backend/ai-demos/chat | Express /ai-demos/chat | {questions: [{role, content}]} | {role, content} |
| POST /api/backend/ai-demos/generate-image | Express | {prompt} | {b64_json} |
| POST /api/backend/ai-demos/generate-image-variation | Express | {base64} | {b64_json} |
| POST /api/backend/ai-demos/audio | Express | {question} | {audio: {type: 'Buffer', data: []}} |
| POST /api/backend/ai-demos/speech-to-text | Express | {buffer: {type: 'Buffer', data: []}} | {text} |
| POST /api/rag/search | Flask /api/search | [{role, parts: [{text}]}] | {role:'model',parts:[{text}]} |

Chat URL/payload originally mismatched. Frontend API calls now use same-origin rewrites, keys remain server-side. RAG maintains separate router, reflection and retrieval components. DALL-E 2 removed, image variation changed to image edits (not identical generation semantics). Speech API retirement is documented in root README. Deprecated model and provider availability must be validated with the actual account.

## Checks before public deployment

1. Install dependencies, commit resolved lockfiles and run `npm --prefix frontend run build`. Legacy UI dependencies may require React/Next compatibility fixes; not yet verified.
2. Check both service health endpoints; test chat with valid and invalid bodies and real keys; test image generation/variation, audio and transcription. Use a browser, microphone permission and HTTPS in deployment.
3. Seed sample data, build the vector index, test product and general chat questions, multi-turn followup and missing-data behavior. Validate model access and actual retrieval accuracy. Sample data is synthetic.
4. Check route previews and error states; implement missing backends only when needed. Add real authorization, quotas, rate limits, monitoring, and privacy/data retention policies before exposing billable endpoints. Use a production WSGI server for Flask rather than its development server.
5. Deploy services separately; set internal URLs and service binding explicitly. Confirm proxy body size/timeout for media. Check rights to code, UI template and assets.

## Reference documentation
- Next.js security release: https://nextjs.org/blog/december-2026-security-release
- Next.js 15 migration: https://nextjs.org/docs/app/guides/upgrading/version-15
- OpenAI image API: https://developers.openai.com/api/docs/guides/image-generation
- Model lifecycle: https://developers.openai.com/api/docs/deprecations
- Gemini SDK: https://ai.google.dev/gemini-api/docs/libraries

## Executed checks (2026-12-29)

- Node.js 22.16: 4 contract tests passed (including mocked provider call, invalid and unconfigured requests).
- Python 3.13.5: 3 history contract tests passed; Python syntax compile passed.
- Node syntax check passed for backend, launcher, and Next config.
- npm registry lookup failed with DNS `EAI_AGAIN`; dependency installation, Next build and full HTTP service tests could not be run. Python runtime dependencies were also unavailable. No real AI provider or MongoDB request was performed.
