import os
import sys
import threading
import time

sys.path.insert(0, os.getcwd())
from serve import app
from media import load_sam
from server import run


def stop_with_runner():
    # Blocking reads on redirected stdin can deadlock native model imports on
    # Windows. The runner owns this unique directory and removes it on exit.
    folder = os.environ['HUB_USERS_DIR']
    while os.path.isdir(folder):
        time.sleep(0.5)
    os._exit(0)


load_sam()
threading.Thread(target=stop_with_runner, daemon=True).start()
run(app)
