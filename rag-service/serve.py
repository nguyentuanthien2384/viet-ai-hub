import os
import httpx
from functools import lru_cache
from pymongo import MongoClient
from threading import Lock
from flask import Flask, g, request, jsonify
import observability
from dotenv import load_dotenv
from flask_cors import CORS
from access import check_access, shared_collection, valid_service
from contracts import normalize_history
import knowledge
import inference
import hashlib
import media
import storyboard

load_dotenv()
app = Flask(__name__)
observability.install(app)
app.config['MAX_CONTENT_LENGTH'] = 20 * 1024 * 1024


@app.before_request
def request_bounds():
    if request.path not in ('/api/knowledge', '/api/video') and (request.content_length or 0) > 2 * 1024 * 1024:
        return jsonify(error='Payload too large'), 413


@app.after_request
def usage_headers(response):
    if request.path == '/api/search':
        response.headers['X-AI-Provider'] = os.getenv('RAG_PROVIDER', 'gemini')
    if request.path == '/api/video':
        response.headers['X-AI-Provider'] = os.getenv('VIDEO_PROVIDER', 'gemini')
    return response


CORS(app, origins=[os.getenv('CORS_ORIGIN', 'http://localhost:3000')])
_lock = Lock()
_video_lock = Lock()
_services = None
def search_requirements():
    provider = os.getenv('RAG_PROVIDER', 'gemini')
    keys = {'gemini': 'GEMINI_KEY', 'anthropic': 'ANTHROPIC_API_KEY', 'gwai': 'GWAI_API_KEY'}
    required = ('MONGODB_URI', 'DB_NAME', 'DB_COLLECTION', keys.get(provider, 'RAG_PROVIDER'))
    if os.getenv('RAG_ROUTER', 'openai') != 'local':
        required += ('OPEN_AI_KEY',)
    return required


def missing_for_search():
    missing = [key for key in search_requirements() if not os.getenv(key, '').strip()]
    if os.getenv('RAG_PROVIDER', 'gemini') not in ('anthropic', 'gemini', 'gwai'):
        missing.append('RAG_PROVIDER')
    if os.getenv('RAG_ROUTER', 'openai') not in ('openai', 'local'):
        missing.append('RAG_ROUTER')
    return sorted(set(missing))


# Used by isolated test fixtures to construct valid configurations.
REQUIRED = search_requirements()


def local_query(history):
    # Keep the named product for short follow-up questions without a remote rewrite.
    questions = [' '.join(p['text'] for p in m['parts']) for m in history if m['role'] == 'user']
    return ' '.join(q[:600] for q in reversed(questions[-2:]))


def provider_failure(exc, fallback):
    # Some SDK wrappers preserve the provider status only on their chained cause.
    cause = exc
    while cause.__cause__ is not None and not getattr(cause, 'status_code', None):
        cause = cause.__cause__
    resp = getattr(cause, 'response', None)
    status = getattr(cause, 'status_code', None) or getattr(resp, 'status_code', None) or getattr(cause, 'code', None)
    gateway = isinstance(cause, httpx.HTTPStatusError) and cause.request.url.host == '1gw.gwai.cloud'
    if gateway and status == 402:
        return jsonify(error='Gateway credit unavailable', code='GWAI_BILLING'), 402
    if status == 402 or (status == 400 and resp is not None and
                         'credit balance' in resp.text.lower()):
        return jsonify(error='Provider billing unavailable', code='ANTHROPIC_BILLING'), 402
    if status == 529:
        return jsonify(error='Provider overloaded', code='PROVIDER_BUSY'), 502
    if status == 404:
        return jsonify(error='Model unavailable', code='PROVIDER_MODEL'), 502
    if status == 429:
        body = getattr(cause, 'body', None) or {}
        if resp is not None:
            try:
                body = resp.json()
            except (ValueError, TypeError):
                pass
        error = body.get('error', body) if isinstance(body, dict) else {}
        error = error if isinstance(error, dict) else {}
        code = 'PROVIDER_RATE_LIMIT'
        if error.get('code') == 'cost_limit_exceeded':
            code = 'GWAI_COST_LIMIT'
        elif error.get('type') == 'insufficient_quota' or error.get('code') in ('insufficient_quota', 'credit_balance_exhausted'):
            code = 'GWAI_BILLING' if gateway else 'OPENAI_CREDIT_EXHAUSTED'
        elif 'limit: 0' in str(error.get('message', '')).lower():
            code = 'GEMINI_QUOTA_UNAVAILABLE'
        return jsonify(error='Provider quota or rate limit reached', code=code), 429
    if status in (401, 403):
        return jsonify(error='Provider authorization failed', code='PROVIDER_ACCESS'), 502
    return jsonify(error=fallback), 502


class GeminiAdapter:
    def __init__(self):
        from google import genai
        self.client = genai.Client(api_key=os.environ['GEMINI_KEY'])
        self.model = os.getenv('GEMINI_MODEL', 'gemini-3.5-flash-lite')

    def generate_content(self, contents):
        return self.client.models.generate_content(model=self.model, contents=contents)

def get_services():
    global _services
    with _lock:
        if _services is None:
            from rag.core import RAG
            from semantic_router import SemanticRouter, Route
            from semantic_router.samples import productsSample, chitchatSample
            if os.getenv('RAG_PROVIDER', 'gemini') in ('anthropic', 'gwai'):
                from claude import ClaudeAdapter
                llm = ClaudeAdapter()
            else:
                llm = GeminiAdapter()
            rag = RAG(mongodbUri=os.environ['MONGODB_URI'], dbName=os.environ['DB_NAME'],
                      dbCollection=os.environ['DB_COLLECTION'],
                      embeddingName=os.getenv('EMBEDDING_MODEL', 'keepitreal/vietnamese-sbert'), llm=llm)
            try:
                if os.getenv('RAG_ROUTER', 'openai') == 'local':
                    embedding = rag.embedding_model
                    reflection = local_query
                elif os.getenv('RAG_ROUTER', 'openai') == 'openai':
                    from embeddings import OpenAIEmbedding
                    from openai import OpenAI
                    from reflection import Reflection
                    embedding = OpenAIEmbedding(apiKey=os.environ['OPEN_AI_KEY'], dimensions=1024,
                                                name=os.getenv('OPEN_AI_EMBEDDING_MODEL', 'text-embedding-3-small'))
                    reflection = Reflection(llm=OpenAI(api_key=os.environ['OPEN_AI_KEY']))
                else:
                    raise ValueError('Invalid RAG_ROUTER')
                router = SemanticRouter(embedding, routes=[Route(name='products', samples=productsSample),
                                                          Route(name='chitchat', samples=chitchatSample)])
            except Exception:
                rag.client.close()
                raise
            _services = (router, reflection, rag, llm)
        return _services

@app.get('/')
def root():
    return jsonify(status='ok', service='rag', message='Viet AI Hub RAG Service is online!')

@lru_cache(maxsize=1)
def catalog_probe():
    return MongoClient(os.environ['MONGODB_URI'], serverSelectionTimeoutMS=3000,
                       timeoutMS=3500, maxPoolSize=2)


@app.get('/ready')
def ready():
    if not valid_service():
        return jsonify(ready=False), 401
    try:
        uri = os.environ.get('HUB_STATE_MONGODB_URI')
        if not uri or missing_for_search() or storyboard.missing():
            return jsonify(ready=False), 503
        shared_collection(uri).database.command('ping')
        catalog = catalog_probe()[os.environ['DB_NAME']][os.environ['DB_COLLECTION']]
        if catalog.find_one({'embedding.0': {'$exists': True}}, {'_id': 1}) is None:
            return jsonify(ready=False), 503
        return jsonify(ready=True)
    except Exception:
        return jsonify(ready=False), 503


@app.get('/health')
@app.get('/api/health')
def health():
    if not valid_service():
        return jsonify(status='ok', service='rag')
    search_missing = missing_for_search()
    video_missing = storyboard.missing()
    missing = sorted(set(search_missing + video_missing))
    if len(os.getenv('HUB_SERVICE_TOKEN', '')) < 32:
        missing.append('HUB_SERVICE_TOKEN')
    return jsonify(
        status='ok',
        service='rag',
        configured=len(missing) == 0,
        missing=missing,
        search_missing=search_missing,
        video_missing=video_missing,
        video_provider=os.getenv('VIDEO_PROVIDER', 'gemini'),
        provider=os.getenv('RAG_PROVIDER', 'gemini'),
        initialized=_services is not None,
        capabilities=['search', 'segment-data', 'video'],
        router=os.getenv('RAG_ROUTER', 'openai'),
        sam_loaded=bool(media.load_sam.cache_info().currsize),
    )

@app.post('/api/segment-data')
def handle_segment():
    denied = check_access()
    if denied is not None:
        return denied
    try:
        image, point = media.read_input(request.get_json(silent=True))
    except ValueError:
        return jsonify(error='Provide a valid image and point'), 400
    try:
        return jsonify(mask=media.segment(image, point))
    except media.SegmentBusy:
        return jsonify(error='Segmentation at capacity', code='SERVICE_BUSY'), 503, {'Retry-After': '2'}
    except Exception:
        g.outcome = 'segmentation_error'
        return jsonify(error='Segmentation failed'), 502


@app.post('/api/video')
def handle_video():
    denied = check_access()
    if denied is not None:
        return denied
    body = request.get_json(silent=True)
    prompt = body.get('prompt') if isinstance(body, dict) else None
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 1000:
        return jsonify(error='Invalid video prompt'), 400
    language = body.get('language', 'vi')
    if language not in ('vi', 'en'):
        return jsonify(error='Invalid video language'), 400
    if storyboard.missing():
        return jsonify(error='Video not configured'), 503
    if not _video_lock.acquire(blocking=False):
        return jsonify(error='Video in progress', code='VIDEO_BUSY'), 409, {'Retry-After': '10'}
    try:
        if os.getenv('VIDEO_PROVIDER') == 'storyboard':
            if 'scenes' in body:
                return jsonify(storyboard.edit(body['scenes'], body.get('music')))
            return jsonify(storyboard.generate(prompt.strip(), language))
        return jsonify(video=media.generate_video(prompt.strip(), os.environ['GEMINI_KEY']))
    except storyboard.InvalidEdit:
        return jsonify(error='Invalid storyboard edits'), 400
    except storyboard.RenderError:
        g.outcome = 'render_error'
        return jsonify(error='Video export failed', code='VIDEO_RENDER_FAILED'), 502
    except Exception as exc:
        g.outcome = 'provider_error'
        return provider_failure(exc, 'Video provider unavailable')
    finally:
        _video_lock.release()


@app.get('/api/knowledge/access')
def knowledge_access():
    # Server-only lookup for filtering stored RAG conversations, outside AI request quotas.
    if not valid_service():
        return jsonify(error='Authentication required'), 401
    try:
        db = catalog_probe()[os.environ['DB_NAME']]
        return jsonify(groups=knowledge.allowed_groups(db, request.headers.get('X-Hub-User')))
    except Exception:
        return jsonify(error='Access unavailable'), 503


@app.post('/api/knowledge')
def handle_knowledge():
    denied = check_access()
    if denied is not None:
        return denied
    body = request.get_json(silent=True)
    admin = request.headers.get('X-Hub-Admin') == '1'
    if not isinstance(body, dict):
        return jsonify(error='Invalid request'), 400
    action = body.get('action')
    if action in ('upload', 'toggle', 'restore', 'reindex', 'save-team', 'delete-team'):
        target = [body.get(key, '') for key in ('group', 'name', 'id')]
        g.audit = dict(actor=request.headers.get('X-Hub-User'), action='knowledge.' + action,
                       target=hashlib.sha256(str(target).encode()).hexdigest())
    if not admin and body.get('action') != 'list':
        return jsonify(error='Admin required'), 403
    try:
        db = catalog_probe()[os.environ['DB_NAME']]
        return jsonify(knowledge.manage(db, body, admin, lambda: get_services()[2],
                                        request.headers.get('X-Hub-User')))
    except knowledge.TeamConflict:
        return jsonify(error='Team changed or duplicate name', code='TEAM_CONFLICT'), 409
    except inference.Busy:
        return jsonify(error='Inference at capacity', code='SERVICE_BUSY'), 503, {'Retry-After': '2'}
    except ValueError:
        return jsonify(error='Invalid document or action'), 400
    except Exception:
        return jsonify(error='Knowledge storage unavailable'), 503


@app.post('/api/search')
def handle_query():
    denied = check_access()
    if denied is not None:
        return denied
    try:
        body = request.get_json(silent=True)
        options = body if isinstance(body, dict) else {}
        group = options.get('collection', '')
        if group != '' and not knowledge.valid_group(group):
            raise ValueError('Invalid collection')
        history = normalize_history(options.get('history', body))
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    if group and request.headers.get('X-Hub-Admin') != '1':
        try:
            db = catalog_probe()[os.environ['DB_NAME']]
            if group not in knowledge.allowed_groups(db, request.headers.get('X-Hub-User')):
                return jsonify(error='Access denied', code='KNOWLEDGE_DENIED'), 403
        except Exception:
            return jsonify(error='Access unavailable'), 503
    if missing_for_search():
        return jsonify(error='RAG credentials or database configuration missing'), 503
    try:
        router, reflection, rag, llm = get_services()
        query = ' '.join(part['text'] for part in history[-1]['parts'])
        lang = knowledge.language(query, options.get('language'))
        refs = []
        product = not group and (router.guide(query.lower())[1] == 'products' or
                                (lang == 'en' and knowledge.catalog_query(query) != query))
        if group or product:
            if group:
                refs = knowledge.retrieve(rag, group, local_query(history))
            else:
                lookup = (knowledge.catalog_query(local_query(history)) if lang == 'en'
                          else reflection(history) or query)
                source = rag.enhance_prompt(lookup).replace('<br>', '\n')
                refs = [line[:1500] for line in source.splitlines() if line.strip()][:10]
            text = 'NO_ANSWER'
            if refs:
                prompt = knowledge.prompt(query, refs, lang)
                text = rag.generate_content(history[:-1] + [{'role': 'user', 'parts': [{'text': prompt}]}]).text
        else:
            if options or lang == 'en':
                instruction = 'Reply in English.' if lang == 'en' else 'Trả lời bằng tiếng Việt.'
                history = history[:-1] + [{'role': 'user', 'parts': [{'text': instruction + '\n' + query}]}]
            text = llm.generate_content(history).text
        if not text or not text.strip():
            g.outcome = 'provider_error'
            return jsonify(error='AI provider returned no answer'), 502
        unanswered = text.strip() == 'NO_ANSWER'
        if unanswered:
            text = ('I could not find a matching answer in this knowledge base.' if lang == 'en'
                    else ('Tôi chưa tìm thấy thông tin phù hợp trong bộ tri thức này.' if group else
                          'Tôi chưa tìm thấy sản phẩm phù hợp trong dữ liệu của cửa hàng.'))
            refs = []
        result = jsonify(role='model', parts=[{'text': text}],
                         **({'citations': refs, 'unanswered': unanswered} if group or product else {}))
        result.headers['X-Output-Chars'] = str(len(text))
        return result
    except inference.Busy:
        return jsonify(error='Inference at capacity', code='SERVICE_BUSY'), 503, {'Retry-After': '2'}
    except Exception as exc:
        g.outcome = 'provider_error'
        return provider_failure(exc, 'RAG request failed')

if __name__ == '__main__':
    app.run(host=os.getenv('HOST', '127.0.0.1'), port=int(os.getenv('PORT', '5002')), debug=False)
