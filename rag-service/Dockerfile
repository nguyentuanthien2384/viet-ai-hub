ARG RAG_RUNTIME=cpu
FROM python:3.15-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    HF_HOME=/models OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false \
    HOST=0.0.0.0 PORT=5002
WORKDIR /app
RUN groupadd -g 10001 hub && useradd -m -u 10001 -g hub hub && mkdir /models && chown hub:hub /models
COPY requirements.txt ./

FROM base AS gpu
ARG TORCH_INDEX_URL=https://download.pytorch.org/whl/cu118
ENV RAG_DEVICE=cuda PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
# Keep the CUDA 11.8 wheels that still provide Maxwell kernels. Install the
# largest dependencies separately to bound temporary space during the build.
RUN if [ "${TORCH_INDEX_URL%/}" = https://download.pytorch.org/whl/cu118 ]; then \
    pip install --no-compile --index-url "$TORCH_INDEX_URL" \
      nvidia-cudnn-cu11==9.1.0.70 nvidia-cublas-cu11==11.11.3.6; fi
RUN if [ "${TORCH_INDEX_URL%/}" = https://download.pytorch.org/whl/cu118 ]; then \
    torch_spec='torch==2.7.1+cu118'; else torch_spec='torch>=2.6,<3'; fi \
    && pip install --no-compile --index-url "$TORCH_INDEX_URL" "$torch_spec" \
    && python -c "import torch; assert torch.version.cuda, 'Expected a CUDA wheel'"
RUN pip install --no-compile -r requirements.txt && pip check

FROM base AS cpu
ARG TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir --index-url "$TORCH_INDEX_URL" "torch>=2.6,<3" \
    && pip install --no-cache-dir -r requirements.txt && pip check

FROM ${RAG_RUNTIME} AS runtime
COPY . .
USER hub
RUN python -c "import serve, server, video_render; assert video_render.executable()"
EXPOSE 5002
CMD ["python", "server.py"]
