from functools import lru_cache
from pathlib import Path
from inference import device, warm

DEFAULT = 'keepitreal/vietnamese-sbert'
REVISION = 'a9467ef2ef47caa6448edeabfd8e5e5ce0fa2a23'


@lru_cache(maxsize=1)
def load_embedding(name):
    return warm('embedding', lambda: _load(name))


def _load(name):
    from huggingface_hub import snapshot_download
    from huggingface_hub.errors import LocalEntryNotFoundError
    from sentence_transformers import SentenceTransformer
    if name != DEFAULT:
        return SentenceTransformer(name, device=device())
    try:
        path = snapshot_download(DEFAULT, revision=REVISION, local_files_only=True)
        if not (Path(path) / 'pytorch_model.bin').is_file():
            path = snapshot_download(DEFAULT, revision=REVISION)
    except LocalEntryNotFoundError:
        path = snapshot_download(DEFAULT, revision=REVISION)
    return SentenceTransformer(path, local_files_only=True, device=device())
