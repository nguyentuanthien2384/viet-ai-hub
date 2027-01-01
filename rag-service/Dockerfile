FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    HF_HOME=/models OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false \
    HOST=0.0.0.0 PORT=5002
WORKDIR /app
RUN groupadd -g 10001 hub && useradd -m -u 10001 -g hub hub && mkdir /models && chown hub:hub /models
COPY requirements.txt ./
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu "torch>=2.6,<3" \
    && pip install --no-cache-dir -r requirements.txt && pip check
COPY . .
USER hub
RUN python -c "import serve, server, video_render; assert video_render.executable()"
EXPOSE 5002
CMD ["python", "server.py"]
