import unittest
from contracts import normalize_history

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
