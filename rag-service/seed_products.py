"""Seed explicitly fictional demo products into a dedicated MongoDB collection."""
import json
import os
from pathlib import Path
from dotenv import load_dotenv
from pymongo import MongoClient
from embeddings.local_model import load_embedding

load_dotenv()
if __name__ == '__main__':
    from argparse import ArgumentParser
    parser = ArgumentParser()
    parser.add_argument('--yes', action='store_true', help='Confirm inserting demo products')
    args = parser.parse_args()
    if not args.yes:
        parser.error('Use --yes only on a demo database/collection')
    products = json.loads((Path(__file__).parent / 'data/products.sample.json').read_text(encoding='utf-8'))
    model = load_embedding(os.getenv('EMBEDDING_MODEL', 'keepitreal/vietnamese-sbert'))
    client = MongoClient(os.environ['MONGODB_URI'], serverSelectionTimeoutMS=10000)
    collection = client[os.environ['DB_NAME']][os.environ['DB_COLLECTION']]
    dimension = None
    for product in products:
        text = f"{product['title']}; Giá: {product['current_price']}; Màu: {', '.join(product['color_options'])}; {product['product_promotion']}"
        product['embedding'] = model.encode(text).tolist()
        product['is_demo'] = True
        dimension = len(product['embedding'])
        collection.update_one({'sku': product['sku'], 'is_demo': True}, {'$set': product}, upsert=True)
    print(f'Seeded {len(products)} fictional products. Vector dimension: {dimension}')
    print(json.dumps({'fields': [{'type': 'vector', 'path': 'embedding', 'numDimensions': dimension, 'similarity': 'cosine'}]}, indent=2))
    if os.getenv('VECTOR_SEARCH_MODE', 'atlas') == 'atlas':
        print('Create an Atlas Vector Search index named vector_index using the definition above.')
    else:
        print('Local cosine search is enabled. No Atlas index is required.')
    client.close()
