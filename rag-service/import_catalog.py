"""Validate a bounded JSON product catalog before creating embeddings and upserting by SKU."""
import json
import os
import sys
import math
from pymongo import MongoClient, UpdateOne


def validate(raw):
    products = json.loads(raw)
    if not isinstance(products, list) or not 1 <= len(products) <= 5000:
        raise ValueError('Expected 1 to 5000 products')
    seen = set()
    clean = []
    for item in products:
        if not isinstance(item, dict) or item.get('is_demo'):
            raise ValueError('Expected production products')
        record = {}
        for field in ['sku', 'title', 'current_price', 'product_promotion']:
            value = item.get(field, '' if field == 'product_promotion' else None)
            if field == 'current_price' and type(value) in (int, float) and value >= 0 and math.isfinite(value):
                value = str(value)
            if not isinstance(value, str) or len(value) > 500 or (field != 'product_promotion' and not value.strip()):
                raise ValueError('Invalid ' + field)
            record[field] = value.strip()
        sku = record['sku']
        if sku in seen or sku.startswith('DEMO-'):
            raise ValueError('Duplicate or demo SKU')
        seen.add(sku)
        colors = item.get('color_options', [])
        if not isinstance(colors, list) or len(colors) > 50 or any(not isinstance(c, str) or len(c) > 100 for c in colors):
            raise ValueError('Invalid color options')
        record['color_options'] = colors
        clean.append(record)
    return clean


def main():
    raw = sys.stdin.buffer.read(16 * 1024 * 1024 + 1)
    if len(raw) > 16 * 1024 * 1024:
        raise ValueError('Catalog exceeds 16 MiB')
    products = validate(raw.decode('utf-8-sig'))
    from embeddings.local_model import load_embedding, DEFAULT
    model = load_embedding(os.getenv('EMBEDDING_MODEL', DEFAULT))
    with MongoClient(os.environ['MONGODB_URI'], serverSelectionTimeoutMS=5000) as client:
        collection = client[os.environ['DB_NAME']][os.environ['DB_COLLECTION']]
        existing = set(collection.distinct('sku'))
        if collection.estimated_document_count() + sum(p['sku'] not in existing for p in products) > 5000:
            raise ValueError('Local vector search supports at most 5000 products')
        for index in range(0, len(products), 32):
            batch = products[index:index + 32]
            vectors = model.encode([' '.join([p['title'], p['current_price'], *p['color_options'],
                                              p['product_promotion']]) for p in batch])
            operations = [UpdateOne({'sku': p['sku']}, {'$set': {**p, 'embedding': v.tolist()}}, upsert=True)
                          for p, v in zip(batch, vectors, strict=True)]
            collection.bulk_write(operations)
    print('Imported', len(products), 'products')


if __name__ == '__main__':
    main()
