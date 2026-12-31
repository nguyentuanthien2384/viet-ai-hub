import os
import unittest
from unittest.mock import patch
from contracts import normalize_history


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
        with patch.dict(os.environ, env_clean, clear=False):
            client = serve.app.test_client()
            root = client.get('/')
            self.assertEqual(root.status_code, 200)
            self.assertEqual(root.get_json()['service'], 'rag')

            for path in ('/health', '/api/health'):
                resp = client.get(path)
                self.assertEqual(resp.status_code, 200)
                body = resp.get_json()
                self.assertEqual(body['status'], 'ok')
                self.assertEqual(body['service'], 'rag')
                self.assertFalse(body['configured'])
                self.assertEqual(set(body['missing']), set(serve.REQUIRED))

            self.assertEqual(client.post('/api/search', json=[]).status_code, 400)
            self.assertEqual(
                client.post('/api/search', json=[{'role': 'user', 'parts': [{'text': 'Xin chào'}]}]).status_code,
                503,
            )
