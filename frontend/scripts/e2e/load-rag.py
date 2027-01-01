"""Loopback-only load fixtures. No access to a provider or production database."""
import base64
import os
from pathlib import Path
import re
import sys
import threading
import time

sys.path.insert(0, os.getcwd())
name = os.environ['DB_NAME']
if (os.environ.get('HUB_LOAD_FIXTURES') != '1' or os.environ.get('HOST') != '127.0.0.1'
        or not re.fullmatch(r'viet_ai_load_[a-f0-9]{16}', name)
        or os.environ.get('HUB_STATE_MONGODB_URI') != 'mongodb://127.0.0.1:27017/' + name):
    raise RuntimeError('Only ephemeral local fixtures are supported')

import httpx
import serve
import server
from pymongo import MongoClient
from rag.core import RAG
from claude import ClaudeAdapter


def messages(url, **kw):
    assert url == 'https://1gw.gwai.cloud/v1/messages'
    assert 'QA Phone' in kw['json']['messages'][-1]['content']
    time.sleep(.035)
    return httpx.Response(200, request=httpx.Request('POST', url), json={
        'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': 'QA Phone 4990000'}]})


class Products(RAG):
    def __init__(self):
        self.client = MongoClient('mongodb://127.0.0.1:27017', serverSelectionTimeoutMS=3000)
        self.collection = self.client[name].products
        self.collection.insert_many({'title': f'QA Phone {i}', 'current_price': 4990000,
                                     'embedding': [1.0, float(i)] + [0.0] * 766} for i in range(12))
        self.llm = ClaudeAdapter()

    def get_embedding(self, text):
        return [1.0] + [0.0] * 767


class Router:
    def guide(self, _):
        return 1, 'products'


def segment(*args):
    time.sleep(.035)
    return 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='


clip = base64.b64encode(Path(__file__).with_name('fixture.mp4').read_bytes()).decode()


def video(prompt, language):
    time.sleep(.35 if prompt == 'burst' else .035)
    return dict(video=clip, provider='storyboard', narration='QA', captions='WEBVTT\n')


httpx.post = messages
serve.media.segment = segment
serve.storyboard.generate = video
serve._services = (Router(), serve.local_query, Products(), ClaudeAdapter())
threading.Thread(target=lambda: (sys.stdin.read(), os._exit(0)), daemon=True).start()
server.run(serve.app)
