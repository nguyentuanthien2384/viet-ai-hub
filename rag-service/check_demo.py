"""Exercise the demo catalog through Flask and both real SDKs with offline HTTP responses."""
import json
import os
import secrets
from unittest.mock import patch

import httpx


def verify_prompt():
    from functools import partial
    from google import genai
    import openai
    import serve
    from semantic_router.samples import chitchatSample

    seen = []
    query = 'Điện thoại Demo A 128GB có màu gì?'

    def respond(request):
        body = json.loads(request.content)
        path = request.url.path
        if path.endswith('/embeddings'):
            # Route the query to products without using a paid embedding API.
            vec = [0., 1.] if body['input'] == chitchatSample else [1., 0.]
            payload = {'object': 'list', 'model': body['model'],
                       'data': [{'index': i, 'embedding': vec, 'object': 'embedding'}
                                for i in range(len(body['input']))]}
        elif path.endswith('/chat/completions'):
            if query not in body['messages'][0]['content']:
                raise ValueError('Missing original query')
            payload = {'choices': [{'index': 0, 'message': {'role': 'assistant', 'content': query}}]}
        elif path.endswith(':generateContent'):
            seen.append(body['contents'][-1]['parts'][0]['text'])
            payload = {'candidates': [{'content': {'role': 'model', 'parts': [{'text': 'offline fixture'}]}}]}
        else:
            raise ValueError('Unexpected SDK request')
        return httpx.Response(200, request=request, json=payload)

    token = secrets.token_hex(32)
    overrides = {'RAG_PROVIDER': 'gemini', 'RAG_ROUTER': 'openai', 'OPEN_AI_KEY': 'offline', 'GEMINI_KEY': 'offline', 'HUB_SERVICE_TOKEN': token,
                 'HUB_STATE_MONGODB_URI': '', 'OPENAI_BASE_URL': 'https://openai.invalid/v1'}
    client = httpx.Client(transport=httpx.MockTransport(respond), trust_env=False)
    options = {'base_url': 'https://gemini.invalid', 'httpx_client': client}
    offline_openai = partial(openai.OpenAI, http_client=client)
    with client, patch.dict(os.environ, overrides), patch.object(serve, '_services', None), \
            patch.object(openai, 'OpenAI', offline_openai), patch.object(openai, 'Client', offline_openai), \
            patch.object(genai, 'Client', partial(genai.Client, http_options=options)):
        try:
            result = serve.app.test_client().post('/api/search',
                headers={'X-Hub-Service': token, 'X-Hub-User': secrets.token_hex(32)},
                json=[{'role': 'user', 'parts': [{'text': query}]}])
            if result.status_code != 200 or result.json['parts'][0]['text'] != 'offline fixture':
                return False
            expected = '1) Tên: Điện thoại Demo A 128GB, Giá: 4.990.000 đ, Màu: Đen, Xanh, Ưu đãi:'
            return len(seen) == 1 and expected in seen[0]
        finally:
            if serve._services:
                serve._services[2].client.close()
