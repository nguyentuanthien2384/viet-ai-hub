import io
import json
import os
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import knowledge


class KnowledgeTests(unittest.TestCase):
    def test_golden_bilingual_retrieval_and_grounding(self):
        fixtures = ['Atlas giá 5 triệu', 'Nova màu xanh', 'Luna bảo hành 12 tháng']
        # Frozen vectors keep CI deterministic and offline.
        docs = [{'_id': 'snapshot', 'source': 'QA', 'chunks': [{'vector': [1, 0], 'text': s}
                for s in fixtures]}]
        for row in json.loads(Path(__file__).with_name('golden.json').read_text(encoding='utf8')):
            with self.subTest(row=row):
                q = row['question']
                lang = knowledge.language(q)
                self.assertEqual(lang, row['lang'])
                query = knowledge.catalog_query(q)
                vector = [1, 0] if any(s.split()[0] in q for s in fixtures) else [0, 1]
                results = knowledge.rank(query, vector, docs)
                if row['expected'] is None:
                    self.assertFalse(results)
                    continue
                self.assertIn(row['term'], query)
                self.assertIn(row['expected'], results[0])
                prompt = knowledge.prompt(q, results, lang)
                self.assertIn('English' if lang == 'en' else 'Vietnamese', prompt)
                self.assertIn('NO_ANSWER', prompt)
                self.assertIn('[1] ' + results[0], prompt)

    def test_input_formats_and_limits(self):
        from docx import Document
        doc = Document()
        doc.add_paragraph('Xin chào')
        buffer = io.BytesIO()
        doc.save(buffer)
        self.assertEqual(knowledge.extract('a.docx', buffer.getvalue()), 'Xin chào')
        self.assertIn('table', knowledge.extract('a.csv', b'table,col\n1,2'))
        self.assertIn('test', knowledge.extract('a.json', b'{"test":true}'))
        with self.assertRaises(ValueError):
            knowledge.extract('a.csv', b'a' * 120001)
        self.assertEqual(len(list(knowledge.chunks('x'*1300))), 2)

    def test_only_admin_can_publish_and_disabled_groups_are_not_searched(self):
        db = Mock()
        with self.assertRaises(PermissionError):
            knowledge.manage(db, {'action':'upload'}, False, Mock())
        db.knowledge_sources.find.return_value = []
        self.assertEqual(knowledge.retrieve(Mock(db=db), 'hr', 'question'), [])
        db.knowledge_sources.find.assert_called_once_with({'group':'hr','enabled':True}, {'current':1})

    def test_api_rejects_spoofed_mutations_and_returns_english_fallback(self):
        import serve
        client = serve.app.test_client()
        headers = {'X-Hub-Service':'s'*40,'X-Hub-User':'2'*64}
        rag = Mock()
        rag.db.knowledge_sources.find.return_value = []
        query = {'history': [{'role': 'user', 'parts': [{'text': 'What is the policy?'}]}], 'collection': 'hr'}
        private = '/api/knowledge/access'
        with patch.dict(os.environ, HUB_SERVICE_TOKEN='s'*40, DB_NAME='qa'), \
                patch.object(serve, 'catalog_probe', return_value={'qa': rag.db}), \
                patch.object(serve, 'missing_for_search', return_value=[]), \
                patch.object(serve, 'get_services', return_value=(Mock(), Mock(), rag, Mock())) as providers:
            self.assertEqual(client.get(private).status_code, 401)
            self.assertEqual(client.post('/api/knowledge', headers=headers,
                                         json={'action': 'upload', 'admin': True}).status_code, 403)
            teams = rag.db.knowledge_teams
            teams.distinct.return_value = []
            denied = client.post('/api/search', headers=headers, json=query)
            self.assertEqual(denied.status_code, 403)
            self.assertEqual(denied.json['code'], 'KNOWLEDGE_DENIED')
            teams.distinct.side_effect = RuntimeError('offline')
            self.assertEqual(client.post('/api/search', headers=headers, json=query).status_code, 503)
            self.assertEqual(client.get(private, headers=headers).status_code, 503)
            providers.assert_not_called()
            teams.distinct.side_effect = None
            teams.distinct.return_value = ['hr']
            self.assertEqual(client.get(private, headers=headers).json, {'groups': ['hr']})
            self.assertEqual(client.get(private, headers={'X-Hub-Service': 's'*40}).json, {'groups': []})
            result = client.post('/api/search', headers=headers, json=query)
            self.assertTrue(result.json['unanswered'])
            self.assertIn('could not find',result.json['parts'][0]['text'])
            rag.generate_content.assert_not_called()
