"""Bilingual retrieval evaluation using the configured local SentenceTransformer, without paid calls."""
import argparse
import json
import re
import os
from pathlib import Path

from embeddings.local_model import DEFAULT, load_embedding
from knowledge import catalog_query, language, rank, prompt


def evaluate(answers=False):
    if answers:
        from dotenv import load_dotenv
        load_dotenv()
        if os.getenv('RAG_PROVIDER', 'gemini') == 'gemini':
            from serve import GeminiAdapter
            llm = GeminiAdapter()
        else:
            from claude import ClaudeAdapter
            llm = ClaudeAdapter()
    cases = json.loads((Path(__file__).parent/'tests/golden.json').read_text(encoding='utf8'))
    documents = ['Atlas giá 5 triệu', 'Nova màu xanh', 'Luna bảo hành 12 tháng']
    model = load_embedding(os.environ.get('EMBEDDING_MODEL') or DEFAULT)
    vectors = model.encode(documents)
    sources = [{'_id': 'golden', 'source': 'sample.csv', 'chunks': [
        {'text': text, 'vector': vector} for text, vector in zip(documents, vectors)]}]
    scores = {'en': [], 'vi': []}
    for case in cases:
        q = case['question']
        lookup = catalog_query(q)
        hits = rank(lookup, model.encode(lookup), sources)
        ok = case['expected'] in hits[0] if hits and case['expected'] else not hits and not case['expected']
        if answers and hits:
            instruction = prompt(q, hits, case['lang'])
            text = llm.generate_content([{'role':'user','parts':[{'text':instruction}]}]).text
            patterns = {'Atlas': r'5\s*(?:triệu|million|[., ]000[., ]000)', 'Nova':r'xanh|blue|green', 'Luna':r'12\s*(?:tháng|months)'}
            expected = patterns.get(case['expected'])
            ok = ok and expected and bool(re.search(expected, text, re.I)) and '[1]' in text
        scores[case['lang']].append(ok and language(q) == case['lang'])
        print('PASS' if scores[case['lang']][-1] else 'FAIL', q, '=>', hits[0].splitlines()[-1] if hits else 'no match')
    for lang, results in scores.items():
        print(lang, sum(results), '/', len(results))
    return all(all(results) for results in scores.values())


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--answers', action='store_true', help='Also call the configured answer provider (billable)')
    raise SystemExit(0 if evaluate(parser.parse_args().answers) else 1)
