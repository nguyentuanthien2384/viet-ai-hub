import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
venv_python = root / 'rag-service' / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
python_exe = str(venv_python) if venv_python.exists() else sys.executable
test_env = {
    **os.environ, 'RAG_ROUTER': 'openai', 'RAG_PROVIDER': 'gemini', 'VIDEO_PROVIDER': 'gemini',
    'ANTHROPIC_API_KEY': '', 'GWAI_API_KEY': '', 'HUB_STATE_MONGODB_URI': '',
}
raise SystemExit(subprocess.call([python_exe, '-m', 'unittest', 'discover', '-s', 'tests', '-v'],
                                 cwd=root / 'rag-service', env=test_env))
