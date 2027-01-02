import json
import os
import unittest
from unittest.mock import patch

import media
import serve
from import_catalog import validate


class OperationsTests(unittest.TestCase):
    def test_catalog_rejects_bad_data_and_ignores_precomputed_vectors(self):
        valid = {'sku': 'QA', 'title': 'Phone', 'current_price': 123, 'embedding': [1, 2]}
        clean = validate(json.dumps([valid]))
        self.assertNotIn('embedding', clean[0])
        self.assertEqual(clean[0]['current_price'], '123')
        for raw in [[], [valid, valid], [{**valid, 'sku': 'DEMO-001'}], [{**valid, 'is_demo': True}],
                    [{**valid, 'color_options': 'red'}], [{**valid, 'current_price': -1}]]:
            with self.assertRaises(ValueError):
                validate(json.dumps(raw))

    def test_model_slot_returns_after_failure(self):
        from inference import Workers
        worker = Workers('test', 1, 0)
        with patch('inference.pool', return_value=worker), worker.slots, self.assertRaises(media.SegmentBusy):
            media.segment(None, None)
        with patch('media._infer_mask', side_effect=[ValueError(), 'mask']):
            with self.assertRaises(ValueError):
                media.segment(None, None)
            self.assertEqual(media.segment(None, None), 'mask')

    def test_readiness_does_not_disclose_data_and_recovers(self):
        client = serve.app.test_client()
        headers = {'X-Hub-Service': 'z' * 45}
        with patch.dict(os.environ, HUB_SERVICE_TOKEN=headers['X-Hub-Service'],
                        HUB_STATE_MONGODB_URI='test', DB_NAME='catalog', DB_COLLECTION='products'), \
                patch('serve.missing_for_search',return_value=[]), patch('storyboard.missing', return_value=[]), \
                patch('serve.shared_collection') as state, patch('serve.catalog_probe') as probe:
            self.assertEqual(client.get('/ready').status_code, 401)
            state.assert_not_called()
            state.return_value.database.command.side_effect = [RuntimeError('private'), {}, {}]
            probe.return_value['catalog']['products'].find_one.side_effect = [None, {'_id':1}]
            for status in [503,503,200]:
                response = client.get('/ready', headers=headers)
                self.assertEqual(response.status_code, status)
                self.assertEqual(response.json, {'ready': status == 200})
