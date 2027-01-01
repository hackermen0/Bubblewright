"""Use a finished package like a person would: open it, download the models, and work on a page.

    python desktop/try_package.py dist/Bubblewright-Linux-x86_64.AppImage pictures

It uses the folder where the app keeps its data, so run it on a build machine, not on a computer
with real projects. The page and the pictures it leaves are free art, by David Revoy (CC BY 4.0).
"""

import hashlib
import json
import os
import platform
import signal
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "huggingface" / "demo" / "examples" / "E34P05.jpg"
MAC = sys.platform == "darwin"
if MAC:
    DATA = Path.home() / "Library" / "Application Support" / "Bubblewright"
else:
    DATA = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "Bubblewright"
# Far too small to translate, but it shows that llama.cpp runs here. Apache-2.0.
TINY_MODEL = (
    "https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/"
    "09816acd5d99df7be770d85ea30822623dab342c/SmolLM2-135M-Instruct-Q4_K_M.gguf",
    "2e8040ceae7815abe0dcb3540b9995eaa1fa0d2ca9e797d0a635ae4433c68c2d",
)


def wait_for(what, find, seconds):
    start = time.monotonic()
    while time.monotonic() - start < seconds:
        if found := find():
            print(f"{what}: {time.monotonic() - start:.0f} s", flush=True)
            return found
        time.sleep(0.5)
    log = DATA / "logs" / "editor.log"
    raise SystemExit(f"{what}: not within {seconds} s\n{log.read_text() if log.exists() else ''}")


class Server:
    def __init__(self, port):
        self.address = f"http://127.0.0.1:{port}"

    def ask(self, path, body=None, kind="application/json", method=None):
        request = urllib.request.Request(self.address + path, body, {"Content-Type": kind},
                                         method=method)
        try:
            with urllib.request.urlopen(request, timeout=600) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            raise SystemExit(f"{path}: {error.code} {error.read()[:500]}")

    def do(self, path, **values):
        start = time.monotonic()
        answer = json.loads(self.ask(path, json.dumps(values).encode(), method="POST"))
        print(f"{path.rsplit('/', 1)[1]}: {time.monotonic() - start:.1f} s", flush=True)
        return answer

    def is_there(self):
        try:
            urllib.request.urlopen(self.address, timeout=5).close()
            return True
        except OSError:
            return False


def add_chapter(server):
    line = uuid.uuid4().hex
    head = (f'--{line}\r\nContent-Disposition: form-data; name="files"; filename="{PAGE.name}"\r\n'
            "Content-Type: image/jpeg\r\n\r\n")
    body = head.encode() + PAGE.read_bytes() + f"\r\n--{line}--\r\n".encode()
    kind = f"multipart/form-data; boundary={line}"
    return json.loads(server.ask("/api/workspace/create", body, kind))["workspace"]["workspace_id"]


def work_on_a_page(server, pictures):
    chapter = add_chapter(server)
    page = f"/api/workspace/{chapter}/page/1"
    server.do(page + "/detect-sfx")
    bubbles = server.do(page + "/ocr")["bubbles"]
    texts = [bubble["ja_text"] for bubble in bubbles]
    print(f"{len(bubbles)} texts: {' / '.join(texts)}", flush=True)
    if len(bubbles) < 3 or not any(texts):
        raise SystemExit("Hardly anything was found on the page.")
    server.do(page + "/inpaint", bubbles=bubbles)
    server.do(page + "/inpaint-sfx", bubbles=bubbles)
    for file in (DATA / "workspaces" / chapter / "inpainted").iterdir():
        (pictures / f"cleaned{file.suffix}").write_bytes(file.read_bytes())


def try_built_in_translator(server, folder):
    """Let the app download llama.cpp and run a tiny model with it, as the user's own file."""
    path = "/api/settings/translation/built-in"
    info = json.loads(server.ask(path))
    if MAC and platform.machine() == "x86_64":
        if info["works_here"]:
            raise SystemExit("The built-in translator is offered, but llama.cpp has nothing for Intel Macs.")
        return
    if not info["memory"]:
        raise SystemExit("The app could not find out how much memory there is.")
    print(f"Memory: {info['memory']['free'] / 1e9:.1f} of {info['memory']['total'] / 1e9:.1f} GB free")

    url, checksum = TINY_MODEL
    model = folder / "tiny.gguf"
    with urllib.request.urlopen(url, timeout=60) as response:
        model.write_bytes(response.read())
    if hashlib.sha256(model.read_bytes()).hexdigest() != checksum:
        raise SystemExit("The tiny model is damaged.")
    server.ask(path + "/own/download", b"", method="POST")

    def is_downloaded():
        own = json.loads(server.ask(path))["own"]
        if own["state"] == "failed":
            raise SystemExit("llama.cpp: " + own["problem"])
        return own["state"] == "ready"

    wait_for("llama.cpp", is_downloaded, 300)
    choice = {"model": "own", "file": str(model), "send_image": False}
    server.ask(path, json.dumps(choice).encode(), method="PUT")
    answer = server.do("/api/settings/translation/test", translator="built_in")
    print(answer["message"], flush=True)
    if not answer["ok"]:
        raise SystemExit("The built-in translator does not work.")


def is_llama_running():
    return subprocess.run(["pgrep", "-f", "llama-server"], stdout=subprocess.DEVNULL).returncode == 0


def take_picture(file):
    command = ["screencapture", "-x", file] if MAC else ["import", "-window", "root", file]
    if subprocess.run(command, check=False).returncode:
        print("No picture of the window could be taken.")


def main():
    package, pictures = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
    if DATA.exists():
        raise SystemExit(f"{DATA} exists already. This test needs a computer without the app.")
    pictures.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as disk:
        if MAC:
            subprocess.run(["hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", disk,
                            package], check=True, stdout=subprocess.DEVNULL)
            program = next(Path(disk).glob("*.app/Contents/MacOS/*"))
        else:
            package.chmod(0o755)
            program = package
        try:
            use(program, pictures)
        finally:
            if MAC:
                subprocess.run(["hdiutil", "detach", "-force", disk], check=False)
    print("Everything works.")


def use(program, pictures):
    app = subprocess.Popen([program, "--no-browser"])
    try:
        port_file = DATA / "port.txt"
        wait_for("Start", lambda: port_file.exists() and port_file.read_text(), 150)
        server = Server(port_file.read_text())
        time.sleep(1)
        take_picture(pictures / "window.png")
        for screen in ("/", "/series", "/editor"):
            if b"<html" not in server.ask(screen):
                raise SystemExit(f"{screen} is not a page.")
        server.do("/api/models/download")

        def is_downloaded():
            status = json.loads(server.ask("/api/models"))
            if status["state"] == "failed":
                raise SystemExit("Download: " + status["problem"])
            return status["state"] == "ready"

        wait_for("Models", is_downloaded, 900)
        work_on_a_page(server, pictures)
        with tempfile.TemporaryDirectory() as folder:
            try_built_in_translator(server, Path(folder))
    finally:
        app.send_signal(signal.SIGTERM)
        app.wait(30)
    if server.is_there():
        raise SystemExit("The server is still running after the app was closed.")
    time.sleep(1)
    if is_llama_running():
        raise SystemExit("The translator is still in memory after the app was closed.")


if __name__ == "__main__":
    main()
