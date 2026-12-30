import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
venv_python = root / 'rag-service' / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
python_exe = str(venv_python) if venv_python.exists() else sys.executable
raise SystemExit(subprocess.call([python_exe, '-m', 'unittest', 'discover', '-s', 'tests', '-v'], cwd=root / 'rag-service'))
