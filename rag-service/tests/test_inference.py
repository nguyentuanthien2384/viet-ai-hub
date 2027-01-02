import json
import os
from concurrent.futures import ThreadPoolExecutor
from threading import Event, current_thread
from unittest import TestCase
from unittest.mock import Mock, patch

import numpy as np

import inference
import knowledge
import serve


class InferenceTests(TestCase):
    def test_workers_bound_pending_work_and_release_after_errors(self):
        jobs = inference.Workers('bounded', 1, 0)
        entered, release = Event(), Event()

        def slow():
            entered.set()
            release.wait(3)
            return current_thread().name

        with ThreadPoolExecutor(1) as caller:
            first = caller.submit(jobs.run, slow)
            self.assertTrue(entered.wait(2))
            with self.assertRaises(inference.Busy):
                jobs.run(lambda: 2)
            release.set()
            self.assertTrue(first.result().startswith('bounded'))
        with self.assertRaises(ZeroDivisionError):
            jobs.run(lambda: 1 / 0)
        self.assertEqual(jobs.run(lambda: 3), 3)
        self.assertEqual(jobs.stats['rejected'], 1)
        jobs.executor.shutdown()

    def test_embedding_lru_consistent_shape_isolation_and_eviction(self):
        model = Mock()
        model.encode.return_value = np.array([1, 2])
        with patch.dict(os.environ, RAG_EMBEDDING_CACHE='1'):
            cache = inference.Embeddings(model)
        cache.encode('hello')[0] = 0
        self.assertEqual(cache.encode(['hello']).tolist(), [[1, 2]])
        self.assertEqual(model.encode.call_count, 1)
        cache.encode('second')
        cache.encode('hello')
        self.assertEqual(model.encode.call_count, 3)
        self.assertEqual(inference.warm('test', lambda: 5), 5)
        self.assertIn('test', inference.metrics()['warmMs'])
        self.assertNotIn('hello', str(inference.metrics()))

    def test_timeout_holds_slot_until_native_operation_finishes(self):
        jobs = inference.Workers('timeout', 1, 0)
        hold = Event()
        with patch('inference.setting', return_value=0.1):
            try:
                with self.assertRaises(inference.Busy):
                    jobs.run(hold.wait, 2)
                with self.assertRaises(inference.Busy):
                    jobs.run(lambda: None)
            finally:
                hold.set()
                jobs.executor.shutdown()
        self.assertEqual(jobs.stats['pending'], 0)

    def test_search_overload_and_admin_audit(self):
        token = 's' * 40
        headers = {'X-Hub-Service': token, 'X-Hub-User': '1' * 64}
        client = serve.app.test_client()
        with patch.dict(os.environ, HUB_SERVICE_TOKEN=token, HUB_STATE_MONGODB_URI=''), \
                patch('serve.missing_for_search', return_value=[]), \
                patch('serve.get_services', side_effect=inference.Busy()), patch('builtins.print') as log:
            res = client.post('/api/search', headers=headers, json=[{'role': 'user', 'parts': [{'text': 'hi'}]}])
            self.assertEqual(res.status_code, 503)
            self.assertEqual(res.json['code'], 'SERVICE_BUSY')
            self.assertEqual(res.headers['Retry-After'], '2')
            res = client.post('/api/knowledge', headers=headers, json={'action': 'upload', 'name': 'private'})
            self.assertEqual(res.status_code, 403)
            rows = [json.loads(c.args[0]) for c in log.call_args_list]
            audit = next(r for r in rows if r['event'] == 'admin_audit')
            self.assertFalse(audit['ok'])
            self.assertNotIn('private', str(audit))

    def test_rejects_invalid_device_and_files(self):
        with patch.dict(os.environ, RAG_DEVICE='invalid'), self.assertRaises(ValueError):
            inference.device()
        for name, data in [('a.csv', b'\0test'), ('a.pdf', b'fake'), ('a.json', b'NaN')]:
            with self.assertRaises(ValueError):
                knowledge.extract(name, data)
