"""Bound work submitted to the local models independently of Waitress threads."""
import hashlib
import json
import os
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore, Lock
from time import monotonic

import numpy as np


class Busy(Exception):
    pass


def setting(name, default, minimum, maximum):
    n = int(os.getenv(name, str(default)))
    if not minimum <= n <= maximum:
        raise ValueError(f'{name} outside range {minimum}..{maximum}')
    return n


def device():
    value = os.getenv('RAG_DEVICE', 'cpu')
    if value not in ('cpu', 'cuda', 'auto'):
        raise ValueError('Invalid RAG_DEVICE')
    if value != 'cpu':
        import torch
        if torch.cuda.is_available():
            return 'cuda'
        if value == 'cuda':
            raise RuntimeError('CUDA requested but unavailable')
    return 'cpu'


class Workers:
    def __init__(self, name, workers, queued):
        self.executor = ThreadPoolExecutor(max_workers=workers, thread_name_prefix=name)
        self.slots = BoundedSemaphore(workers + queued)
        self.lock = Lock()
        self.stats = dict(workers=workers, capacity=workers + queued, pending=0, rejected=0, completed=0)

    def _done(self, _future):
        with self.lock:
            self.stats['pending'] -= 1
            self.stats['completed'] += 1
        self.slots.release()

    def run(self, fn, *args):
        timeout = setting('RAG_JOB_TIMEOUT_SECONDS', 90, 1, 300)
        if not self.slots.acquire(blocking=False):
            with self.lock:
                self.stats['rejected'] += 1
            raise Busy()
        with self.lock:
            self.stats['pending'] += 1
        try:
            job = self.executor.submit(fn, *args)
        except Exception:
            self._done(None)
            raise
        job.add_done_callback(self._done)
        try:
            return job.result(timeout=timeout)
        except TimeoutError as error:
            # Running native code cannot safely be interrupted. Keep its slot
            # until the future actually finishes.
            job.cancel()
            raise Busy() from error


_guard = Lock()
_pools = {}
_warm = {}


def pool(name):
    with _guard:
        if name not in _pools:
            prefix = 'RAG_' + name.upper()
            _pools[name] = Workers(name, setting(prefix + '_WORKERS', 1, 1, 16),
                                   setting(prefix + '_QUEUE', 1 if name == 'sam' else 3, 0, 64))
        return _pools[name]


def warm(name, load):
    started = monotonic()
    result = load()
    elapsed = round(1000 * (monotonic() - started))
    with _guard:
        _warm[name] = elapsed
    print(json.dumps(dict(service='rag', event='model_warm', model=name, durationMs=elapsed)), flush=True)
    return result


def metrics():
    with _guard:
        result = {'warmMs': dict(_warm)}
        for name, workers in _pools.items():
            with workers.lock:
                result[name] = dict(workers.stats)
        return result


class Embeddings:
    """Per-model LRU for single queries. Large ingestion batches bypass the cache."""
    def __init__(self, model):
        self.model = model
        self.workers = pool('embedding')
        self.limit = setting('RAG_EMBEDDING_CACHE', 256, 0, 8192)
        self.cache = OrderedDict()
        self.lock = Lock()

    def encode(self, docs):
        single = isinstance(docs, str)
        if not self.limit or (not single and len(docs) != 1):
            return self.workers.run(self.model.encode, docs)
        text = docs if single else docs[0]
        key = hashlib.sha256(text.encode('utf-8')).digest()
        with self.lock:
            vector = self.cache.get(key)
            if vector is not None:
                self.cache.move_to_end(key)
        if vector is None:
            vector = np.asarray(self.workers.run(self.model.encode, text))
            with self.lock:
                self.cache[key] = vector
                if len(self.cache) > self.limit:
                    self.cache.popitem(last=False)
        else:
            with self.workers.lock:
                stats = self.workers.stats
                stats['cacheHits'] = stats.get('cacheHits', 0) + 1
        return vector.copy() if single else vector[None, :].copy()
