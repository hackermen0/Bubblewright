"""Runs a program that ends together with Bubblewright: python llama_guard.py LOG PROGRAM ARGUMENTS...

Bubblewright holds the input of this process open. When it closes, even by crashing, the input
ends and the program goes with it, so no model is ever left behind in memory.
"""

import os
import signal
import subprocess
import sys
import threading


def main(log: str, command: list[str]) -> None:
    signal.signal(signal.SIGINT, signal.SIG_IGN)  # Ctrl+C is for Bubblewright, which then ends this
    with open(log, "wb") as output:
        program = subprocess.Popen(
            command, stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )

    def end_with_bubblewright() -> None:
        sys.stdin.buffer.read()
        program.kill()

    threading.Thread(target=end_with_bubblewright, daemon=True).start()
    program.wait()
    os._exit(1)  # the thread may still be reading


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
