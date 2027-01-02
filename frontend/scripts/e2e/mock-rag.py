import os
import sys
import threading
from types import SimpleNamespace

sys.path.insert(0, os.getcwd())
import serve

for key in serve.REQUIRED:
    os.environ[key] = 'test-only' if os.environ['E2E_MODE'] == 'mock' else ''


class Router:
    def guide(self, text):
        return 1, 'products' if 'điện thoại' in text else 'chitchat'


class Products:
    def enhance_prompt(self, query):
        return 'Tên: Máy QA, Giá: 1234' if 'trống' not in query else ''

    def generate_content(self, history):
        assert '1234' in history[-1]['parts'][0]['text']
        return SimpleNamespace(text='QA điện thoại 1234')


class Chat:
    def generate_content(self, history):
        assert history[0]['role'] == 'user'
        return SimpleNamespace(text='QA general chat ' + str(len(history)))


if os.getenv('RAG_PROVIDER') in ('anthropic', 'gwai'):
    import httpx
    from claude import ClaudeAdapter

    def fake_messages(url, *, json, headers, **options):
        if os.getenv('RAG_PROVIDER') == 'gwai':
            assert url == 'https://1gw.gwai.cloud/v1/messages'
            assert headers['authorization'] == 'Bearer test-only'
            assert 'x-api-key' not in headers
        else:
            assert url == 'https://api.anthropic.com/v1/messages'
            assert headers['x-api-key'] == 'test-only'
        turns = json['messages']
        text = 'QA điện thoại 1234' if '1234' in turns[-1]['content'] else 'QA general chat ' + str(len(turns))
        return httpx.Response(200, request=httpx.Request('POST', url),
                              json={'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': text}]})

    httpx.post = fake_messages
    Products.generate_content = ClaudeAdapter.generate_content
    Chat = ClaudeAdapter


from pathlib import Path
import base64

# Keep routine E2E independent of model downloads and paid API calls.
serve.media.generate_video = lambda prompt, key: base64.b64encode(Path(__file__).with_name('fixture.mp4').read_bytes()).decode()
def segment(image, point):
    from io import BytesIO
    from PIL import Image
    buf = BytesIO()
    Image.new('RGBA', image.size, (0, 0, 0, 0)).save(buf, 'PNG')
    return base64.b64encode(buf.getvalue()).decode()


serve.media.segment = segment
if os.getenv('P1_FIXTURES') == '1':
    import numpy as np
    os.environ['MONGODB_URI'] = 'mongodb://127.0.0.1:27017'
    os.environ['DB_NAME'] = os.environ['P1_STATE']
    Products.db = serve.catalog_probe()[os.environ['DB_NAME']]
    Products.embedding_model = SimpleNamespace(encode=lambda parts: np.ones((len(parts), 2)))
    Products.get_embedding = lambda self, query: [1, 1]
else:
    serve.knowledge.manage = lambda *args: {'groups': []}
    serve.catalog_probe = lambda: {os.environ['DB_NAME']: None}
serve._services = (Router(), lambda h: h[-1]['parts'][0]['text'], Products(), Chat())
# The Windows virtual environment launcher may run Python as a child process.
threading.Thread(target=lambda: (sys.stdin.read(), os._exit(0)), daemon=True).start()
serve.app.run(host='127.0.0.1', port=int(os.environ['PORT']), debug=False, use_reloader=False)
