import numpy as np

class SemanticRouter():
    def __init__(self, embedding, routes):
        self.routes = routes
        self.embedding = embedding
        self.routesEmbedding = {}

        for route in self.routes:
            self.routesEmbedding[
                route.name
            ] = np.asarray(self.embedding.encode(route.samples), dtype=float)

    def get_routes(self):
        return self.routes

    def guide(self, query):
        queryEmbedding = np.asarray(self.embedding.encode([query]), dtype=float)
        query_norm = np.maximum(np.linalg.norm(queryEmbedding, axis=1, keepdims=True), 1e-12)
        queryEmbedding = queryEmbedding / query_norm
        scores = []

        # Calculate the cosine similarity of the query embedding with each sample embedding row-wise.
        for route in self.routes:
            route_matrix = np.asarray(self.routesEmbedding[route.name], dtype=float)
            route_norms = np.maximum(np.linalg.norm(route_matrix, axis=1, keepdims=True), 1e-12)
            routesEmbedding = route_matrix / route_norms
            score = float(np.mean(np.dot(routesEmbedding, queryEmbedding.T).flatten()))
            scores.append((score, route.name))

        scores.sort(reverse=True)
        return scores[0]