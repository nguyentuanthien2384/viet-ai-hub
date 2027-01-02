import os
from dotenv import load_dotenv

load_dotenv()


def verify():
    from rag.core import RAG
    rag = RAG(os.environ['MONGODB_URI'], os.environ['DB_NAME'], os.environ['DB_COLLECTION'],
              None, os.getenv('EMBEDDING_MODEL', 'keepitreal/vietnamese-sbert'))
    try:
        rag.client.admin.command('ping')
        print('PASS MongoDB ping', flush=True)
        sample = rag.collection.find_one({'embedding': {'$type': 'array'}},
                                         {'title': 1, 'embedding': 1, '_id': 0})
        if not sample:
            print('BLOCKED missing product vectors. See rag-service/README.md.')
            return False
        results = rag.vector_search(sample['title'], 5)
        if not results or not any(d.get('title') == sample['title'] for d in results):
            print('FAIL vector search did not retrieve the reference title')
            return False
        if os.getenv('VERIFY_DEMO') == '1':
            demo = rag.vector_search('Điện thoại Demo A 128GB', 3)
            if not demo or 'Demo A' not in demo[0]['title'] or demo[0].get('current_price') != '4.990.000 đ':
                print('FAIL demo ranking or price')
                return False
            print('PASS demo A price and top result')
            from check_demo import verify_prompt
            if not verify_prompt():
                print('FAIL demo Flask and SDK prompt check')
                return False
            print('PASS Flask + SDKs: MongoDB price, colors and promotion (mocked cloud HTTP)')
        print('PASS MongoDB vector search', os.getenv('VECTOR_SEARCH_MODE', 'atlas'),
              'dimensions', len(sample['embedding']), 'results', len(results))
        return True
    finally:
        rag.client.close()


if __name__ == '__main__':
    try:
        ok = verify()
    except Exception as error:
        print('FAIL MongoDB or embedding model:', type(error).__name__)
        ok = False
    raise SystemExit(0 if ok else 1)
