import json
import os
import unittest
from unittest.mock import patch
from uuid import uuid4

import serve


class LogTests(unittest.TestCase):
    def test_trusted_id_and_redaction(self):
        client = serve.app.test_client()
        token, request_id = str(uuid4()), str(uuid4())
        with patch.dict(os.environ, HUB_SERVICE_TOKEN=token, HUB_STATE_MONGODB_URI=''), \
                patch('builtins.print') as log:
            public = client.get('/private?key=private', headers={'X-Request-ID':'private'})
            self.assertNotEqual(public.headers['X-Request-ID'], 'private')
            response = client.post('/api/search?key=private', json={'password':'private'},
                                   headers={'X-Request-ID':request_id, 'X-Hub-Service':token,
                                            'X-Hub-User':'f'*64, 'Authorization':'Bearer private'})
            self.assertEqual(response.headers['X-Request-ID'], request_id)
            records = [json.loads(call.args[0]) for call in log.call_args_list]
            self.assertEqual(records[0]['route'], 'unmatched')
            self.assertEqual(records[1]['requestId'], request_id)
            for value in ('private', token, 'f'*64):
                self.assertNotIn(value, str(records))
