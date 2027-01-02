import importlib.util
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from dotenv import dotenv_values

path = Path(__file__).resolve().parents[2] / 'scripts' / 'configure-ai.py'
spec = importlib.util.spec_from_file_location('configure_ai', path)
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class ConfigureTests(unittest.TestCase):
    def test_local_setup_keeps_existing_auth_database(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'frontend').mkdir()
            ui = root / 'frontend' / '.env.local'
            api, rag = root / 'api', root / 'rag'
            for path in (api, rag, ui):
                path.write_text('HUB_AUTH_MONGODB_URI=\n', encoding='utf-8')
            with patch.multiple(setup, API=api, RAG=rag, ROOT=root), \
                    patch.object(sys, 'argv', ['configure-ai.py', '--local-mongo']):
                setup.main()
                self.assertTrue(dotenv_values(ui)['HUB_AUTH_MONGODB_URI'].endswith('/viet_ai_hub_auth'))
                ui.write_text('HUB_AUTH_MONGODB_URI=mongodb://localhost/existing\n', encoding='utf-8')
                setup.main()
                self.assertEqual(dotenv_values(ui)['HUB_AUTH_MONGODB_URI'], 'mongodb://localhost/existing')

    def test_hidden_input_is_mapped_to_both_services(self):
        with tempfile.TemporaryDirectory() as folder:
            api = Path(folder) / 'api'
            rag = Path(folder) / 'rag'
            api.write_text('OPENAI_TOKEN=\nOTHER=present\n', encoding='utf-8')
            rag.write_text('GEMINI_KEY=previous\nMONGODB_URI=mongodb://localhost\n', encoding='utf-8')
            with patch.multiple(setup, API=api, RAG=rag, ROOT=Path(folder)), \
                    patch.object(sys, 'argv', ['configure-ai.py']), \
                    patch.object(sys.stdin, 'isatty', return_value=True), \
                    patch.object(setup, 'getpass', side_effect=['openai-test-value', '']), \
                    patch('builtins.print') as logs:
                setup.main()
                self.assertNotIn('openai-test-value', str(logs.call_args_list))
            self.assertEqual(dotenv_values(api)['OTHER'], 'present')
            self.assertEqual(dotenv_values(api)['OPENAI_TOKEN'], 'openai-test-value')
            self.assertEqual(dotenv_values(rag)['OPEN_AI_KEY'], 'openai-test-value')
            self.assertEqual(dotenv_values(rag)['GEMINI_KEY'], 'previous')
            self.assertEqual(dotenv_values(rag)['MONGODB_URI'], 'mongodb://localhost')

    def test_title_match_beats_other_similar_capacity(self):
        from rag.core import rank_matches
        rows = [{'title':'Điện thoại Demo C 512GB', 'score':.96},
                {'title':'Điện thoại Demo A 128GB', 'score':.81}]
        actual = rank_matches('Giá điện thoại demo A 128GB?', rows)
        self.assertEqual(actual[0], rows[1])
        self.assertEqual(rank_matches('Cho tôi xem các mẫu', rows), rows)

    def test_product_prompt_preserves_colors_and_missing_price(self):
        from rag.core import RAG
        rag = RAG.__new__(RAG)
        rag.vector_search = lambda query, limit: [
            {'title': 'Mẫu A', 'current_price': '200 đ', 'color_options': ['Đỏ', 'Cam']},
            {'title': 'Mẫu B', 'color_options': 'Đen', 'product_promotion': 'Quà tặng'},
            {'current_price': '300 đ'},
        ]
        self.assertEqual(rag.enhance_prompt('Màu nào?'),
                         '1) Tên: Mẫu A, Giá: 200 đ, Màu: Đỏ, Cam\n'
                         '2) Tên: Mẫu B, Màu: Đen, Ưu đãi: Quà tặng')
