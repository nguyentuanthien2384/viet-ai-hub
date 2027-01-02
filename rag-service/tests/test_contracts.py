import os
import unittest
from unittest.mock import patch, Mock
from contracts import normalize_history

os.environ["HUB_STATE_MONGODB_URI"] = ""


class FakeEmbedding:
    def encode(self, docs):
        vectors = []
        for doc in docs:
            if doc.startswith('product'):
                vectors.append([0.8, 0.6])
            elif doc.startswith('chat'):
                vectors.append([0.0, 1.0])
            else:
                vectors.append([1.0, 0.0])
        return vectors


class ContractsTest(unittest.TestCase):
    def test_original_frontend_history(self):
        data = [{'role':'model','parts':[{'text':'Xin chào'}]}, {'role':'user','parts':[{'text':'Tư vấn điện thoại'}]}]
        self.assertEqual(normalize_history(data), data[1:])
        self.assertEqual(len(data), 2)
    def test_invalid_history(self):
        for data in (None, {}, [], [{'role':'user','parts':[]}], [{'role':'user','parts':[{'text':' '}]}], [{'role':'model','parts':[{'text':'hi'}]}]):
            with self.subTest(data=data), self.assertRaises(ValueError): normalize_history(data)
    def test_keep_conversation(self):
        data = [{'role':r,'parts':[{'text':'hi'}]} for r in ('user','model','user')]
        self.assertEqual(normalize_history(data),data)


class SemanticRouterAndServerTest(unittest.TestCase):
    def test_router_row_wise_cosine_normalization(self):
        from semantic_router import SemanticRouter, Route
        # 10 samples in products vs 2 samples in chitchat: Frobenius norm would wrongly penalize products.
        routes = [
            Route(name='products', samples=[f'product_{i}' for i in range(10)]),
            Route(name='chitchat', samples=['chat_0', 'chat_1']),
        ]
        router = SemanticRouter(FakeEmbedding(), routes)
        score, label = router.guide('query_matching_product')
        self.assertEqual(label, 'products')
        self.assertAlmostEqual(score, 0.8, places=5)

    def test_flask_health_and_search_contracts(self):
        import serve
        env_clean = {k: '' for k in serve.REQUIRED}
        env_clean.update(HUB_SERVICE_TOKEN='t'*40, AI_REQUESTS_PER_MINUTE='30')
        headers = {'X-Hub-Service': 't'*40, 'X-Hub-User': 'b'*64}
        with patch.dict(os.environ, env_clean, clear=False):
            client = serve.app.test_client()
            root = client.get('/')
            self.assertEqual(root.status_code, 200)
            self.assertEqual(root.get_json()['service'], 'rag')

            for path in ('/health', '/api/health'):
                public = client.get(path, headers={'X-Hub-Service': 'wrong'})
                self.assertEqual(public.json, {'status':'ok', 'service':'rag'})
                self.assertEqual(public.headers['Cache-Control'], 'no-store')
                resp = client.get(path, headers=headers)
                self.assertEqual(resp.status_code, 200)
                body = resp.get_json()
                self.assertEqual(body['status'], 'ok')
                self.assertEqual(body['service'], 'rag')
                self.assertFalse(body['configured'])
                self.assertEqual(set(body['missing']), set(serve.REQUIRED))

            self.assertEqual(client.post('/api/search', headers=headers, json=[]).status_code, 400)
            self.assertEqual(
                client.post('/api/search', headers=headers, json=[{'role': 'user', 'parts': [{'text': 'Xin chào'}]}]).status_code,
                503,
            )

    def test_access_and_per_user_quota(self):
        import serve
        client = serve.app.test_client()
        with patch.dict(os.environ, HUB_SERVICE_TOKEN='s'*40, AI_REQUESTS_PER_MINUTE='1'):
            self.assertEqual(client.post('/api/search', json=[]).status_code, 401)
            headers = {'X-Hub-Service':'s'*40, 'X-Hub-User':'c'*64}
            self.assertEqual(client.post('/api/search', headers=headers, json=[]).status_code, 400)
            response = client.post('/api/search', headers=headers, json=[])
            self.assertEqual(response.status_code, 429)
            self.assertEqual(client.get('/metrics').status_code, 401)
            self.assertGreaterEqual(client.get('/metrics', headers=headers).json['/api/search']['quota'], 1)
            self.assertGreater(int(response.headers['Retry-After']), 0)
            headers['X-Hub-User'] = 'd'*64
            self.assertEqual(client.post('/api/search', headers=headers, json=[]).status_code, 400)
            os.environ['HUB_SERVICE_TOKEN'] = ''
            self.assertEqual(client.post('/api/search', headers=headers, json=[]).status_code, 503)

    def test_rag_product_chat_and_empty_results(self):
        import serve
        client = serve.app.test_client()
        router, reflection, rag, llm = Mock(), Mock(), Mock(), Mock()
        services = (router, reflection, rag, llm)
        config = {name:'test-only' for name in serve.REQUIRED}
        config.update(HUB_SERVICE_TOKEN='q'*40, AI_REQUESTS_PER_MINUTE='30')
        headers = {'X-Hub-Service':'q'*40,'X-Hub-User':'e'*64}
        history = [{'role':'user','parts':[{'text':'Điện thoại QA'}]}]
        with patch.dict(os.environ, config), patch.object(serve, 'get_services', return_value=services):
            router.guide.return_value = (1, 'products')
            reflection.return_value = 'QA'
            rag.enhance_prompt.return_value = ''
            response = client.post('/api/search', headers=headers, json=history)
            self.assertIn('chưa tìm thấy', response.json['parts'][0]['text'])
            rag.generate_content.assert_not_called()
            rag.enhance_prompt.return_value = 'QA 1234'
            rag.generate_content.return_value.text = 'Giá 1234'
            response = client.post('/api/search', headers=headers, json=history)
            self.assertEqual(response.json['parts'][0]['text'], 'Giá 1234')
            self.assertIn('QA 1234', rag.generate_content.call_args.args[0][-1]['parts'][0]['text'])
            router.guide.return_value = (1, 'chitchat')
            llm.generate_content.return_value.text = 'Xin chào'
            response = client.post('/api/search', headers=headers, json=history)
            self.assertEqual(response.json, {'role':'model','parts':[{'text':'Xin chào'}]})
            llm.generate_content.assert_called_once_with(history)
