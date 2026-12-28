"""The server of the installed app must never outlive its window."""

import subprocess
import sys
from pathlib import Path

SERVER = Path(__file__).resolve().parent.parent / "Backend" / "Server"

# A thread that goes on for a minute stands for a model that is still working.
BUSY_SERVER = """
import threading, time, types
import desktop

desktop.SECONDS_TO_FINISH = 0.5
threading.Thread(target=time.sleep, args=(60,)).start()
desktop.stop_with_the_app(types.SimpleNamespace())
"""


def test_closing_the_app_ends_a_busy_server():
    done = subprocess.run(
        [sys.executable, "-c", BUSY_SERVER], cwd=SERVER, stdin=subprocess.DEVNULL, timeout=30
    )
    assert done.returncode == 0
