"""End-to-end CUDA probe for the pinned local models. Run with npm run test:gpu."""
import base64
import io
import json

import numpy as np
from PIL import Image, ImageDraw
import torch

import inference
import media
from embeddings.local_model import DEFAULT, load_embedding
from evaluate import evaluate


def check():
    if not torch.cuda.is_available() or inference.device() != 'cuda':
        raise RuntimeError('CUDA unavailable. Check the GPU runtime and PyTorch build.')
    print('CUDA', torch.version.cuda, 'PyTorch', torch.__version__,
          torch.cuda.get_device_name(), torch.cuda.get_device_capability())
    # Enumerating a device alone does not mean this build contains compatible kernels.
    matrix = torch.eye(8, device='cuda')
    assert torch.equal(matrix @ matrix, matrix)
    print('PASS CUDA matrix multiplication')
    model = load_embedding(DEFAULT)
    assert model.device.type == 'cuda'
    encoder = inference.Embeddings(model)
    vector = encoder.encode('Điện thoại màu xanh')
    assert vector.shape == (768,) and np.isfinite(vector).all()
    assert np.array_equal(vector, encoder.encode('Điện thoại màu xanh'))
    assert inference.metrics()['embedding']['cacheHits'] >= 1
    assert evaluate()
    print('PASS CUDA SBERT, vector cache and bilingual retrieval')

    _, sam = media.load_sam()
    assert sam.device.type == 'cuda'
    image = Image.new('RGB', (320, 240), 'white')
    ImageDraw.Draw(image).ellipse((80, 40, 240, 200), fill='red')
    result = media.segment(image, (0.5, 0.5))
    mask = Image.open(io.BytesIO(base64.b64decode(result)))
    assert mask.size == image.size
    assert mask.getpixel((160, 120))[3] == 0 and mask.getpixel((0, 0))[3] == 255
    torch.cuda.synchronize()
    print('PASS CUDA SlimSAM, peak allocated MiB', round(torch.cuda.max_memory_allocated() / 2**20))
    print(json.dumps(inference.metrics()))


if __name__ == '__main__':
    check()
