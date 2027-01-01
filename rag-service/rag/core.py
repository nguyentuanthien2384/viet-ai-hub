import pymongo
import os
import re
import numpy as np
try:
    from IPython.display import Markdown
except ImportError:
    Markdown = str
import textwrap
from embeddings import SentenceTransformerEmbedding, EmbeddingConfig

def rank_matches(query, matches):
    """Prioritize an explicit product name over similar models or capacities."""
    def clean(text):
        return ' '.join(re.findall(r'\w+', text.casefold()))
    normalized = ' ' + clean(query) + ' '

    def key(match):
        title = clean(match.get('title') or '')
        explicit = bool(title) and (' ' + title + ' ') in normalized
        return explicit, match.get('score', 0)
    return sorted(matches, key=key, reverse=True)


class RAG():
    def __init__(self, 
            mongodbUri: str,
            dbName: str,
            dbCollection: str,
            llm,
            embeddingName: str ='keepitreal/vietnamese-sbert',
        ):
        self.client = pymongo.MongoClient(mongodbUri, serverSelectionTimeoutMS=5000,
                                         maxPoolSize=16, waitQueueTimeoutMS=5000, timeoutMS=20000)
        self.db = self.client[dbName] 
        self.collection = self.db[dbCollection]
        self.embedding_model = SentenceTransformerEmbedding(
            EmbeddingConfig(name=embeddingName)
        )
        self.llm = llm

    def get_embedding(self, text):
        if not text.strip():
            return []

        embedding = self.embedding_model.encode(text)
        return embedding.tolist()

    def vector_search(
            self, 
            user_query: str, 
            limit=4):
        """
        Perform a vector search in the MongoDB collection based on the user query.

        Args:
        user_query (str): The user's query string.

        Returns:
        list: A list of matching documents.
        """

        # Generate embedding for the user query
        query_embedding = self.get_embedding(user_query)

        if not query_embedding:
            return []

        mode = os.getenv('VECTOR_SEARCH_MODE', 'atlas')
        if mode == 'local':
            # Exact cosine search for bounded local datasets without an Atlas search process.
            query = np.asarray(query_embedding, dtype=float)
            qnorm = np.linalg.norm(query)
            matches = []
            fields = {'_id': 0, 'title': 1, 'color_options': 1, 'current_price': 1,
                      'product_promotion': 1, 'embedding': 1}
            for i, doc in enumerate(self.collection.find({'embedding': {'$type': 'array'}}, fields).limit(5001)):
                if i == 5000:
                    raise ValueError('Use Atlas search for collections above 5000 vectors')
                vec = np.asarray(doc.pop('embedding'), dtype=float)
                if vec.shape != query.shape:
                    raise ValueError('Product embedding dimensions differ from query')
                norm = np.linalg.norm(vec) * qnorm
                if norm > 0:
                    doc['score'] = float(np.dot(query, vec) / norm)
                    matches.append(doc)
            return rank_matches(user_query, matches)[:limit]
        if mode != 'atlas':
            raise ValueError('Invalid VECTOR_SEARCH_MODE')
        # Define the vector search pipeline
        vector_search_stage = {
            "$vectorSearch": {
                "index": "vector_index",
                "queryVector": query_embedding,
                "path": "embedding",
                "numCandidates": 400,
                "limit": limit,
            }
        }

        unset_stage = {
            "$unset": "embedding" 
        }

        project_stage = {
            "$project": {
                "_id": 0,  
                "title": 1, 
                # "product_specs": 1,
                "color_options": 1,
                "current_price": 1,
                "product_promotion": 1,
                "score": {
                    "$meta": "vectorSearchScore"
                }
            }
        }

        pipeline = [vector_search_stage, unset_stage, project_stage]

        # Execute the search
        results = self.collection.aggregate(pipeline)

        return rank_matches(user_query, list(results))

    def enhance_prompt(self, query):
        lines = []
        for product in self.vector_search(query, 10):
            if not product.get('title'):
                continue
            fields = [f"Tên: {product['title']}"]
            if product.get('current_price') is not None:
                fields.append(f"Giá: {product['current_price']}")
            colors = product.get('color_options')
            if isinstance(colors, list):
                colors = ', '.join(str(color) for color in colors if color)
            if colors:
                fields.append(f"Màu: {colors}")
            if product.get('product_promotion'):
                fields.append(f"Ưu đãi: {product['product_promotion']}")
            lines.append(f"{len(lines) + 1}) " + ', '.join(fields))
        return '\n'.join(lines)

    def generate_content(self, prompt):
        return self.llm.generate_content(prompt)

    @staticmethod
    def _to_markdown(text):
        text = text.replace('•', '  *')
        return Markdown(textwrap.indent(text, '> ', predicate=lambda _: True))
