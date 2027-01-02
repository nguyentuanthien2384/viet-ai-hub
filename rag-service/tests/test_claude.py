import os
import unittest
from unittest.mock import patch

import httpx
import serve
from claude import ClaudeAdapter


class ClaudeTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, RAG_PROVIDER='anthropic', RAG_ROUTER='local',
                         ANTHROPIC_API_KEY='test-only', GEMINI_KEY='', OPEN_AI_KEY='',
                         MONGODB_URI='mongodb://127.0.0.1', DB_NAME='demo', DB_COLLECTION='products',
                         HUB_SERVICE_TOKEN='t'*42, HUB_STATE_MONGODB_URI='')
        env.start()
        self.addCleanup(env.stop)
        self.client = serve.app.test_client()
        self.client.environ_base['HTTP_X_HUB_SERVICE'] = 't' * 42

    def test_search_is_independent_from_video_and_openai(self):
        health = self.client.get('/health').json
        self.assertEqual(health['provider'], 'anthropic')
        self.assertEqual(health['search_missing'], [])
        self.assertEqual(health['video_missing'], ['GEMINI_KEY'])
        self.assertNotIn('test-only', str(health))
        os.environ['ANTHROPIC_API_KEY'] = ''
        os.environ['GEMINI_KEY'] = 'test'
        health = self.client.get('/health').json
        self.assertEqual(health['search_missing'], ['ANTHROPIC_API_KEY'])
        self.assertEqual(health['video_missing'], [])

    def test_history_and_response(self):
        response = httpx.Response(200, request=httpx.Request('POST', 'https://example.invalid'),
            json={'stop_reason': 'end_turn', 'content': [{'type': 'thinking'}, {'type': 'text', 'text': 'Trả lời'}]})
        turns = [{'role': role, 'parts': [{'text': text}]} for role, text in
                 [('user', 'question'), ('model', 'answer'), ('user', 'follow-up')]]
        with patch('claude.httpx.post', return_value=response) as post:
            answer = ClaudeAdapter().generate_content(turns)
            self.assertEqual(answer.text, 'Trả lời')
            self.assertEqual(post.call_args.args[0], 'https://api.anthropic.com/v1/messages')
            opts = post.call_args.kwargs
            self.assertFalse(opts['follow_redirects'])
            self.assertEqual(opts['headers']['x-api-key'], 'test-only')
            self.assertEqual(opts['json']['messages'][1], {'role': 'assistant', 'content': 'answer'})

    def test_gateway_uses_only_its_own_key(self):
        response = httpx.Response(200, request=httpx.Request('POST', 'https://example.invalid'),
            json={'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': 'OK'}]})
        with patch.dict(os.environ, RAG_PROVIDER='gwai', GWAI_MODEL='claude-opus-4-7',
                        GWAI_API_KEY='gateway-test', ANTHROPIC_WORKSPACE_ID='private'), \
                patch('claude.httpx.post', return_value=response) as post:
            self.assertEqual(self.client.get('/health').json['search_missing'], [])
            answer = ClaudeAdapter().generate_content([{'role': 'user', 'parts': [{'text': 'question'}]}])
            self.assertEqual(answer.text, 'OK')
            self.assertEqual(post.call_args.args[0], 'https://1gw.gwai.cloud/v1/messages')
            opts = post.call_args.kwargs
            self.assertFalse(opts['follow_redirects'])
            self.assertEqual(opts['headers'], {'authorization': 'Bearer gateway-test',
                                              'anthropic-version': '2023-06-01', 'user-agent': 'curl/8.7.1'})
            self.assertEqual(opts['json']['model'], 'claude-opus-4-7')
            os.environ['GWAI_API_KEY'] = ''
            self.assertEqual(self.client.get('/health').json['search_missing'], ['GWAI_API_KEY'])

    def test_incomplete_answer(self):
        response = httpx.Response(200, request=httpx.Request('POST', 'https://example.invalid'),
                                  json={'stop_reason': 'max_tokens', 'content': [{'type':'text','text':'partial'}]})
        with patch('claude.httpx.post', return_value=response), self.assertRaises(ValueError):
            ClaudeAdapter().generate_content([{'role': 'user', 'parts': [{'text': 'query'}]}])

    def test_billing_error_does_not_include_provider_payload(self):
        req = httpx.Request('POST', 'https://example.invalid')
        for status, code in [(402, 'ANTHROPIC_BILLING'), (401, 'PROVIDER_ACCESS'), (529, 'PROVIDER_BUSY')]:
            response = httpx.Response(status, request=req, json={'error': {'message': 'sensitive'}})
            with serve.app.app_context():
                out, _ = serve.provider_failure(httpx.HTTPStatusError('private', request=req, response=response), 'fallback')
            self.assertEqual(out.json['code'], code)
            self.assertNotIn('sensitive', out.get_data(as_text=True))
