"""Run the Flask API behind a bounded production WSGI thread pool."""
import os
from waitress import serve


def run(app):
    threads = int(os.getenv('RAG_THREADS', '12'))
    if not 2 <= threads <= 64:
        raise ValueError('RAG_THREADS must be between 2 and 64')
    serve(app, host=os.getenv('HOST', '127.0.0.1'), port=int(os.getenv('PORT', '5002')),
          threads=threads, connection_limit=192, backlog=128, channel_timeout=320,
          max_request_body_size=20 * 1024 * 1024 + 1, expose_tracebacks=False,
          clear_untrusted_proxy_headers=True, ident='VietAIHub')


if __name__ == '__main__':
    from serve import app, get_services
    if os.getenv('HUB_WARM_MODELS') == '1':
        from media import load_sam
        from inference import warm
        warm('services', get_services)
        load_sam()
    run(app)
