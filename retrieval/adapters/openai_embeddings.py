"""OpenAI embedding adapter — sole retrieval importer of the OpenAI SDK (§0.4)."""

import os
from collections.abc import Sequence
from typing import Any

from openai import OpenAI


class OpenAIEmbeddings:
    """Calls OpenAI embeddings API behind EmbeddingPort."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str = "text-embedding-3-small",
        dimension: int = 384,
        batch_size: int = 128,
        client: Any | None = None,
    ) -> None:
        self._model = model
        self._dimension = dimension
        self._batch_size = batch_size
        if client is not None:
            self._client = client
        else:
            key = api_key or os.getenv("OPENAI_API_KEY", "").strip()
            if not key:
                raise RuntimeError("OPENAI_API_KEY is required for OpenAIEmbeddings")
            self._client = OpenAI(api_key=key)

    @property
    def dimension(self) -> int:
        return self._dimension

    @property
    def model_id(self) -> str:
        return f"openai:{self._model}:{self._dimension}"

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        vectors: list[list[float]] = []
        for start in range(0, len(texts), self._batch_size):
            batch = list(texts[start : start + self._batch_size])
            response = self._client.embeddings.create(
                model=self._model,
                input=batch,
                dimensions=self._dimension,
            )
            ordered = sorted(response.data, key=lambda item: item.index)
            vectors.extend(list(item.embedding) for item in ordered)
        return vectors

    def embed_query(self, text: str) -> list[float]:
        return self.embed_texts([text])[0]
