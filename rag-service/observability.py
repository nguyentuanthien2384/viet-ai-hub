"""Log only fixed fields. Never serialize an exception, raw URL, body or credentials."""
import json
import logging
import re
import time
from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from flask import g, jsonify, request
from werkzeug.exceptions import HTTPException

from access import valid_service
import inference


def install(app):
    totals = {}
    guard = Lock()
    # The development access logger records query strings including untrusted input.
    logging.getLogger('werkzeug').setLevel(logging.ERROR)

    @app.before_request
    def start():
        g.started = time.monotonic()
        supplied = request.headers.get('X-Request-ID', '')
        trusted = re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}',
                               supplied, flags=re.I) and valid_service()
        g.request_id = supplied if trusted else str(uuid4())

    @app.after_request
    def finish(response):
        response.headers['X-Request-ID'] = g.request_id
        response.headers['Cache-Control'] = 'no-store'
        status = response.status_code
        route = request.url_rule.rule if request.url_rule else 'unmatched'
        duration = round(1000 * (time.monotonic() - g.started))
        outcome = g.get('outcome', 'error' if status >= 500 else 'http')
        if g.get('audit'):
            print(json.dumps(dict(timestamp=datetime.now(timezone.utc).isoformat(), service='rag',
                                  event='admin_audit', requestId=g.request_id, ok=status < 400,
                                  **g.audit)), flush=True)
        with guard:
            row = totals.setdefault(route, dict(requests=0, durationMs=0, errors=0, providerErrors=0, quota=0))
            row['requests'] += 1
            row['durationMs'] += duration
            row['errors'] += int(status >= 500)
            row['providerErrors'] += int(outcome == 'provider_error')
            row['quota'] += int(outcome == 'quota')
        print(json.dumps(dict(timestamp=datetime.now(timezone.utc).isoformat(), service='rag',
                              event='request', requestId=g.request_id, route=route, status=status,
                              durationMs=duration, outcome=outcome)), flush=True)
        return response

    @app.errorhandler(Exception)
    def unexpected(exc):
        if isinstance(exc, HTTPException):
            return exc
        return jsonify(error='Request failed'), 500

    @app.get('/metrics')
    def metrics():
        if not valid_service():
            return jsonify(error='Unauthorized'), 401
        with guard:
            return jsonify({**totals, 'inference': inference.metrics()})
