"""Text embeddings for search, 384 numbers per text. Step 9 adds a real local model."""

import hashlib
import math
import random
from abc import ABC, abstractmethod

from app.config import get_settings
from app.models import EMBEDDING_DIM


class Embedder(ABC):
    @abstractmethod
    def embed(self, texts: list[str]) -> list[list[float]]:
        """One unit-length vector of EMBEDDING_DIM numbers per text."""


class StubEmbedder(Embedder):
    """Random but repeatable: the same text always gets the same vector."""

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors = []
        for text in texts:
            seed = int.from_bytes(hashlib.sha256(text.encode()).digest()[:8], "big")
            rng = random.Random(seed)
            vector = [rng.gauss(0, 1) for _ in range(EMBEDDING_DIM)]
            norm = math.sqrt(sum(v * v for v in vector)) or 1.0
            vectors.append([v / norm for v in vector])
        return vectors


def get_embedder() -> Embedder:
    if get_settings().use_stubs:
        return StubEmbedder()
    raise NotImplementedError("Real embeddings arrive in Step 9. Set USE_STUBS=true.")
