"""Claude Messages API adapter for Gemini-style RAG turns."""
import os
import re
from types import SimpleNamespace

import httpx


class ClaudeAdapter:
    def generate_content(self, contents, *, provider=None, schema=None, system=None, timeout=100):
        gateway = (provider or os.getenv('RAG_PROVIDER')) == 'gwai'
        if gateway:
            url = 'https://1gw.gwai.cloud/v1/messages'
            model = os.getenv('GWAI_MODEL') or 'claude-opus-4-7'
            headers = {'authorization': 'Bearer ' + os.environ['GWAI_API_KEY'].strip(),
                       'anthropic-version': '2023-06-01', 'user-agent': 'curl/8.7.1'}
        else:
            url = 'https://api.anthropic.com/v1/messages'
            model = os.getenv('ANTHROPIC_MODEL') or 'claude-haiku-5-5'
            headers = {'x-api-key': os.environ['ANTHROPIC_API_KEY'].strip(),
                       'anthropic-version': '2026-10-21'}
            if workspace := os.getenv('ANTHROPIC_WORKSPACE_ID', '').strip():
                headers['anthropic-workspace-id'] = workspace
        turns = []
        for message in contents:
            role = 'assistant' if message['role'] == 'model' else 'user'
            text = '\n'.join(part['text'] for part in message['parts'])
            turns.append({'role': role, 'content': text})
        payload = {'model': model, 'max_tokens': 2048, 'messages': turns}
        if system:
            payload['system'] = system
        if schema:
            payload['output_config'] = {'format': {'type': 'json_schema', 'schema': schema}}
        response = httpx.post(url, headers=headers, json=payload, timeout=timeout, follow_redirects=False)
        response.raise_for_status()
        data = response.json()
        if data.get('stop_reason') != 'end_turn':
            raise ValueError('Incomplete Claude response')
        text = '\n'.join(block['text'] for block in data.get('content', [])
                         if block.get('type') == 'text' and isinstance(block.get('text'), str)).strip()
        if not text:
            raise ValueError('Empty Claude response')
        if os.getenv('E2E_MODE') == 'live':
            reported = str(data.get('model', ''))
            print('Video Claude response' if schema else 'RAG Claude response', 'gwai' if gateway else 'anthropic',
                  reported if re.fullmatch(r'claude-[a-z0-9.-]{3,40}', reported) else 'unspecified', flush=True)
        return SimpleNamespace(text=text)
