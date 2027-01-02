from inference import Embeddings
from embeddings import BaseEmbedding, EmbeddingConfig
from .local_model import load_embedding

class SentenceTransformerEmbedding(BaseEmbedding):
    def __init__(self, config: EmbeddingConfig):
        super().__init__(config.name)
        self.config = config
        self.embedding_model = Embeddings(load_embedding(self.config.name))

    def encode(self, text: str):
        return self.embedding_model.encode(text)
