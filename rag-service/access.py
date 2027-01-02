import hmac
import math
import os
import re
import time
from datetime import datetime, timezone
from pymongo import MongoClient, ReturnDocument
from threading import Lock

from flask import g, jsonify, request

_lock = Lock()
_windows = {}


_shared = None


def shared_collection(uri):
    global _shared
    with _lock:
        if _shared is None:
            client = MongoClient(uri, serverSelectionTimeoutMS=4000, maxPoolSize=10,
                                 waitQueueTimeoutMS=4000, socketTimeoutMS=10000)
            try:
                collection = client.get_default_database()['rag_limits']
                collection.create_index('expiresAt', expireAfterSeconds=0)
                _shared = collection
            except Exception:
                client.close()
                raise
        return _shared


def shared_limit(uri, user, limit):
    collection = shared_collection(uri)
    now = time.time()
    minute = int(now // 60)
    until = (minute + 1) * 60
    row = collection.find_one_and_update(
        {'_id': f'{user}:{minute}'},
        {'$inc': {'count': 1}, '$setOnInsert': {'expiresAt': datetime.fromtimestamp(until, timezone.utc)}},
        upsert=True, return_document=ReturnDocument.AFTER)
    if row['count'] > limit:
        g.outcome = 'quota'
        return jsonify(error='Request limit reached'), 429, {'Retry-After': str(math.ceil(until - now))}
    return None


def valid_service():
    secret = os.getenv('HUB_SERVICE_TOKEN', '')
    supplied = request.headers.get('X-Hub-Service', '')
    return len(secret) >= 32 and hmac.compare_digest(secret.encode(), supplied.encode())


def check_access():
    secret = os.getenv('HUB_SERVICE_TOKEN', '')
    if len(secret) < 32:
        return jsonify(error='Service authentication is not configured'), 503
    user = request.headers.get('X-Hub-User', '')
    if not valid_service() or not re.fullmatch('[a-f0-9]{64}', user):
        return jsonify(error='Authentication required'), 401
    try:
        limit = int(os.getenv('AI_REQUESTS_PER_MINUTE', '30'))
        if limit < 1:
            raise ValueError()
    except ValueError:
        return jsonify(error='Invalid rate limit'), 503

    uri = os.getenv('HUB_STATE_MONGODB_URI')
    if uri:
        try:
            return shared_limit(uri, user, limit)
        except Exception:
            return jsonify(error='State database unavailable'), 503
    with _lock:
        now = time.monotonic()
        for uid in [uid for uid, (_, expiry) in _windows.items() if expiry <= now]:
            del _windows[uid]
        count, expiry = _windows.get(user, (0, now + 60))
        if count >= limit:
            g.outcome = 'quota'
            return jsonify(error='Request limit reached'), 429, {'Retry-After': str(math.ceil(expiry - now))}
        _windows[user] = count + 1, expiry
    return None
