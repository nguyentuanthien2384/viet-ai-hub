"""Local setup. Keep secrets out of stdout, command arguments and shell history."""
import argparse
from getpass import getpass
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / 'backend/.env'
RAG = ROOT / 'rag-service/.env'
LOCAL = 'mongodb://127.0.0.1:27017'
STATE = LOCAL + '/viet_ai_hub_state'


def update(path, values):
    source = path if path.exists() else path.with_name('.env.example')
    original = source.read_text(encoding='utf-8-sig')
    text = original
    for name, value in values.items():
        if not value:
            continue
        if not re.fullmatch(r'[A-Za-z0-9_./:@%?=+&,-]+', value):
            raise ValueError('Invalid characters in ' + name + '. Use URL encoding for database credentials.')
        pattern = rf'(?m)^[ \t]*(?:export[ \t]+)?{name}[ \t]*=.*$'
        entry = name + '=' + value
        if re.search(pattern, text):
            text = re.sub(pattern, lambda _: entry, text)
        else:
            text = text.rstrip() + '\n' + entry + '\n'
    if source.read_text(encoding='utf-8-sig') != original:
        raise RuntimeError('Configuration changed during setup. Re-run the command.')
    if original != text or not path.exists():
        path.write_text(text, encoding='utf-8', newline='\n')
        print('Updated', path.relative_to(ROOT))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--local-mongo', action='store_true', help='Use the local demo and state databases')
    parser.add_argument('--atlas', action='store_true', help='Prompt for Atlas URI')
    provider = parser.add_mutually_exclusive_group()
    provider.add_argument('--claude', action='store_true', help='Select Anthropic for chat and RAG')
    provider.add_argument('--gwai', action='store_true', help='Select UniversalAI for chat and RAG')
    args = parser.parse_args()
    if args.claude or args.gwai:
        engine = 'gwai' if args.gwai else 'anthropic'
        update(API, {'CHAT_PROVIDER': engine, 'IMAGE_PROVIDER': 'gwai' if args.gwai else 'openai',
                     'TTS_PROVIDER': 'gemini', 'STT_PROVIDER': 'gemini'})
        update(RAG, {'RAG_PROVIDER': engine, 'RAG_ROUTER': 'local',
                     'VIDEO_PROVIDER': 'storyboard' if args.gwai else 'gemini'})
        return
    if args.local_mongo:
        if args.atlas:
            parser.error('Choose local MongoDB or Atlas')
        # Never replace a configured identity database with an empty demo database.
        ui = ROOT / 'frontend' / '.env.local'
        source = ui if ui.exists() else ui.with_name('.env.example')
        if not re.search(r'(?m)^\s*(?:export\s+)?HUB_AUTH_MONGODB_URI\s*=[ \t]*\S',
                         source.read_text(encoding='utf-8-sig')):
            update(ui, {'HUB_AUTH_MONGODB_URI': LOCAL + '/viet_ai_hub_auth'})
        update(API, {'HUB_STATE_MONGODB_URI': STATE})
        update(RAG, {'HUB_STATE_MONGODB_URI': STATE, 'MONGODB_URI': LOCAL,
                     'DB_NAME': 'viet_ai_hub_demo', 'DB_COLLECTION': 'products',
                     'VECTOR_SEARCH_MODE': 'local'})
        return
    if not sys.stdin.isatty():
        parser.error('Use an interactive terminal for hidden input.')
    if args.atlas:
        uri = getpass('Atlas connection URI (hidden): ').strip()
        if not uri.startswith('mongodb+srv://') or '<' in uri or '>' in uri:
            parser.error('Use an Atlas URI with credentials filled in.')
        db = input('Database name: ').strip()
        col = input('Collection name: ').strip()
        if not db or not col:
            parser.error('A database and a collection are required.')
        update(RAG, {'MONGODB_URI': uri, 'DB_NAME': db, 'DB_COLLECTION': col, 'VECTOR_SEARCH_MODE': 'atlas'})
        return
    print('Input is hidden. Leave a key blank to keep its existing value.')
    ai = getpass('OpenAI project key for Express and RAG: ').strip()
    gemini = getpass('Gemini API key from Google AI Studio: ').strip()
    for val in (ai, gemini):
        if val and not re.fullmatch(r'[a-zA-Z0-9_.=-]{16,}', val):
            parser.error('Paste a valid key value without the variable name or quotes.')
    update(API, {'OPENAI_TOKEN': ai, 'GEMINI_KEY': gemini})
    update(RAG, {'OPEN_AI_KEY': ai, 'GEMINI_KEY': gemini})


if __name__ == '__main__':
    main()
