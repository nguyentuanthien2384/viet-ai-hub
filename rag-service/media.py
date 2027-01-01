import base64
import binascii
from functools import lru_cache
from io import BytesIO
import math
import os
from threading import BoundedSemaphore, Lock

import httpx
from PIL import Image, UnidentifiedImageError

SAM_MODEL = 'Zigeng/SlimSAM-uniform-77'
REVISION = '79c09c1ce6b4ae51f00634ed171d9b8e888f6911'
_sam_lock = Lock()
_sam_slots = BoundedSemaphore(2)


class SegmentBusy(Exception):
    pass


@lru_cache(maxsize=1)
def load_sam():
    from huggingface_hub import snapshot_download
    from transformers import SamModel, SamProcessor
    from huggingface_hub.errors import LocalEntryNotFoundError
    options = dict(repo_id=SAM_MODEL, revision=REVISION, allow_patterns=['*.json', '*.safetensors'])
    try:
        path = snapshot_download(**options, local_files_only=True)
        if not os.path.isfile(os.path.join(path, 'model.safetensors')):
            path = snapshot_download(**options)
    except LocalEntryNotFoundError:
        path = snapshot_download(**options)
    return SamProcessor.from_pretrained(path), SamModel.from_pretrained(path).eval()


def read_input(body):
    if not isinstance(body, dict):
        raise ValueError()
    raw = body.get('image')
    point = (body.get('x'), body.get('y'))
    if not isinstance(raw, str) or len(raw) > 1900000 or not all(
        type(v) in (int, float) and 0 <= v <= 1 and math.isfinite(v) for v in point
    ):
        raise ValueError()
    try:
        data = base64.b64decode(raw, validate=True)
        with Image.open(BytesIO(data), formats=['JPEG', 'PNG', 'WEBP']) as image:
            if not 16 <= min(image.size) or max(image.size) > 2048:
                raise ValueError()
            return image.convert('RGB'), point
    except (binascii.Error, UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise ValueError() from error


def segment(image, point):
    # One active inference and one waiter leave WSGI workers free for search and health.
    if not _sam_slots.acquire(blocking=False):
        raise SegmentBusy()
    try:
        return _infer_mask(image, point)
    finally:
        _sam_slots.release()


def _infer_mask(image, point):
    import torch
    with _sam_lock, torch.inference_mode():
        processor, model = load_sam()
        x, y = (v * (size - 1) for v, size in zip(point, image.size))
        inputs = processor(images=image, input_points=[[[[x, y]]]], return_tensors='pt')
        output = model(**inputs)
        masks = processor.post_process_masks(output.pred_masks.cpu(), inputs['original_sizes'],
                                             inputs['reshaped_input_sizes'])[0][0]
        index = output.iou_scores[0, 0].argmax().item()
        selected = masks[index].numpy().astype('uint8') * 255
        if not selected.any():
            raise RuntimeError('Empty mask')
        # Transparent pixels are the region to edit, opaque pixels are preserved.
        mask = Image.new('RGBA', image.size, 'black')
        mask.putalpha(Image.fromarray(255 - selected))
        buf = BytesIO()
        mask.save(buf, 'PNG')
        return base64.b64encode(buf.getvalue()).decode('ascii')


def generate_video(prompt, key):
    response = httpx.post(
        'https://generativelanguage.googleapis.com/v1beta/interactions',
        headers={'x-goog-api-key': key},
        json={'model': os.getenv('GEMINI_VIDEO_MODEL', 'gemini-omni-1.2-flash'),
              'input': prompt, 'response_format': {'type': 'video', 'duration': '3s'}},
        timeout=240,
    )
    response.raise_for_status()
    data = response.json()
    for step in data.get('steps', []):
        if step.get('type') == 'model_output':
            for part in step.get('content', []):
                if part.get('type') == 'video' and part.get('mime_type') == 'video/mp4':
                    raw = part.get('data', '')
                    if 0 < len(raw) <= 24000000 and base64.b64decode(raw, validate=True)[4:8] == b'ftyp':
                        return raw
    raise RuntimeError('Missing MP4')
