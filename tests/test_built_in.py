"""The built-in translator: downloading its models, and running them without leaving anything behind."""

import hashlib
import io
import re
import sys
import threading
import time
import zipfile
from dataclasses import replace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import download_models
import httpx
import pytest
from services import computer, model_downloads, translator_download
from translation import built_in, llama_files, llama_server, settings
from translation.llama_files import File
from translation.patience import Patience, Stopped
from translation.translate import TranslationError

URL = "/api/settings/translation"
MODEL = llama_files.MODELS[0].id

# Does what the app needs of llama.cpp. Its first argument says how it behaves.
FAKE_LLAMA = """
import json, os, sys, time
from http.server import BaseHTTPRequestHandler, HTTPServer

how, port = sys.argv[1], int(sys.argv[2])
if how == "broken" or how == "graphics" and "none" not in sys.argv:
    sys.exit("E llama_model_load: error loading model: no such architecture")
if how == "slow":
    time.sleep(60)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        self.reply(200, {"status": "ok"})
    def do_POST(self):
        self.rfile.read(int(self.headers["Content-Length"]))
        if self.headers.get("Authorization") != "Bearer " + os.environ["LLAMA_API_KEY"]:
            return self.reply(401, {"error": "wrong key"})
        if how == "crash":
            os._exit(1)
        text = " ".join(sys.argv[3:])
        self.reply(200, {"choices": [{"message": {"content": text}}], "usage": {"total_tokens": 9}})

HTTPServer(("127.0.0.1", port), Handler).serve_forever()
"""


@pytest.fixture
def website():
    """Serves files, and can lose the connection after some bytes."""
    files: dict[str, bytes] = {}
    asked: list[str | None] = []
    drops: list[int] = []

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            wanted = self.headers.get("Range")
            asked.append(wanted)
            start = int(re.search(r"\d+", wanted)[0]) if wanted else 0
            data = files[self.path][start:]
            self.send_response(206 if wanted else 200)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data[: drops.pop(0)] if drops else data)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
    server.files, server.asked, server.drops = files, asked, drops
    server.address = f"http://127.0.0.1:{server.server_port}"
    yield server
    server.shutdown()


@pytest.fixture
def models(website, tmp_path, monkeypatch):
    """One small model and a small program, which come from this computer."""

    def file(name: str, content: bytes) -> File:
        website.files[f"/{name}"] = content
        return File(f"{website.address}/{name}", hashlib.sha256(content).hexdigest(), len(content))

    packed = io.BytesIO()
    with zipfile.ZipFile(packed, "w") as archive:
        archive.writestr("build/llama-server.exe", "program")
        archive.writestr("build/llama-server", "program")
    program = file("llama.zip", packed.getvalue())
    small = replace(
        llama_files.MODELS[0], model=file("m.gguf", b"GGUF" + b"m" * 5000), eyes=file("e.gguf", b"GGUFe")
    )
    monkeypatch.setattr(download_models, "MODELS_DIR", tmp_path / "models")
    monkeypatch.setattr(llama_files, "MODELS", [small, *llama_files.MODELS[1:]])
    monkeypatch.setattr(llama_files, "program_file", lambda: program)
    monkeypatch.setattr(model_downloads, "SPARE_BYTES", 0)
    monkeypatch.setattr(translator_download, "PAUSE_SECONDS", 0)
    monkeypatch.setattr(translator_download, "_worker", None)
    monkeypatch.setattr(translator_download, "_problem", ("", ""))
    return small


@pytest.fixture
def llama(models, tmp_path, monkeypatch):
    """A downloaded model, and a program that stands in for llama.cpp and behaves as told."""
    for path, file in llama_files.files_of(models).items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"GGUF" + b"x" * (file.size - 4))
    script = tmp_path / "llama.py"
    script.write_text(FAKE_LLAMA, encoding="utf-8")
    how = ["works"]
    real = llama_server._arguments

    def arguments(model, eyes, context, port):
        return [str(script), how[0], str(port), *real(model, eyes, context, port)]

    monkeypatch.setattr(llama_files, "program", lambda: sys.executable)
    monkeypatch.setattr(llama_server, "_arguments", arguments)
    monkeypatch.setattr(llama_server, "_without_graphics", False)
    yield how
    llama_server.stop()


def finish():
    translator_download._worker.join(timeout=20)


def in_list(client):
    return client.get(f"{URL}/built-in").json()["models"][0]


def test_every_download_names_a_version_and_a_checksum():
    files = [f for m in llama_files.MODELS for f in (m.model, m.eyes)] + list(llama_files.PROGRAMS.values())
    assert len({f.sha256 for f in files}) == len(files)
    for file in files:
        assert re.fullmatch("[0-9a-f]{64}", file.sha256) and file.size > 10**7
        assert re.search(r"/resolve/[0-9a-f]{40}/|/download/b\d+/", file.url)


def test_a_model_is_downloaded_and_then_chosen(client, models):
    assert (in_list(client)["state"], in_list(client)["done"]) == ("missing", 0)
    client.put(f"{URL}/translators", json={"translators": ["gemini", "built_in"], "translator": "built_in"})
    assert client.get(URL).json()["built_in"]["is_ready"] is False
    assert client.post(f"{URL}/built-in/{MODEL}/download").status_code == 200
    finish()
    shown = in_list(client)
    assert shown["state"] == "ready" and shown["done"] == shown["total"]
    chosen = client.get(URL).json()["built_in"]
    assert (chosen["model"], chosen["name"], chosen["is_ready"]) == (MODEL, models.name, True)
    now = settings.load()
    assert (now.is_local, now.model_in_use, now.model_name) == (True, MODEL, models.name)
    assert now.shows_page and not now.at_half_price
    # Neither the archive nor half a file is left.
    assert not [p for p in llama_files.folder().rglob("*") if p.suffix in (".part", ".zip", ".new")]


def test_a_lost_connection_goes_on_where_it_stopped(client, models, website):
    size = len(website.files["/llama.zip"])
    website.drops += [size, 1000]  # the program arrives, the model does not
    client.post(f"{URL}/built-in/{MODEL}/download")
    finish()
    assert in_list(client)["state"] == "ready"
    assert website.asked[:3] == [None, None, "bytes=1000-"]


def test_a_damaged_file_is_never_used(client, models, website):
    website.files["/m.gguf"] = b"x" * len(website.files["/m.gguf"])
    client.post(f"{URL}/built-in/{MODEL}/download")
    finish()
    shown = in_list(client)
    assert shown["state"] == "failed" and "damaged" in shown["problem"]
    assert not (llama_files.folder() / MODEL / "model.gguf").exists()
    website.files["/m.gguf"] = b"GGUF" + b"m" * 5000
    client.post(f"{URL}/built-in/{MODEL}/download")
    finish()
    assert in_list(client)["state"] == "ready"


def test_a_download_can_be_stopped_and_only_one_runs(client, models, monkeypatch):
    began, real = threading.Event(), translator_download._fetch

    def slow(file, part):
        if not file.url.endswith("m.gguf"):
            return real(file, part)
        part.write_bytes(b"GGUF" + b"m" * 96)
        began.set()
        assert translator_download._wants_to_stop.wait(10)
        raise translator_download._Stopped

    monkeypatch.setattr(translator_download, "_fetch", slow)
    client.post(f"{URL}/built-in/{MODEL}/download")
    assert began.wait(10) and in_list(client)["state"] == "downloading"
    other = client.post(f"{URL}/built-in/{llama_files.MODELS[1].id}/download")
    assert other.status_code == 400 and "Another model" in other.json()["detail"]
    assert client.delete(f"{URL}/built-in/{MODEL}").status_code == 400
    stopped = client.delete(f"{URL}/built-in/{MODEL}/download").json()["models"][0]
    assert stopped["state"] == "missing" and stopped["done"] > 100
    monkeypatch.setattr(translator_download, "_fetch", real)
    client.post(f"{URL}/built-in/{MODEL}/download")
    finish()
    assert in_list(client)["state"] == "ready"


def test_a_full_drive_is_noticed_first(client, models, website, monkeypatch):
    monkeypatch.setattr(model_downloads, "SPARE_BYTES", 10**18)
    client.post(f"{URL}/built-in/{MODEL}/download")
    finish()
    assert "free space" in in_list(client)["problem"] and not website.asked


def test_a_deleted_model_is_no_longer_ready(client, llama, models):
    client.put(f"{URL}/built-in", json={"model": MODEL})
    assert client.get(URL).json()["built_in"]["is_ready"] is True
    assert client.delete(f"{URL}/built-in/{MODEL}").status_code == 200
    assert client.get(URL).json()["built_in"]["is_ready"] is False
    with pytest.raises(TranslationError, match="Download a model"):
        built_in.BuiltInTranslator(MODEL, "", False)


def test_computers_without_a_program_are_told(client, monkeypatch):
    monkeypatch.setattr(llama_files, "program_file", lambda: None)
    assert client.get(f"{URL}/built-in").json()["works_here"] is False
    assert client.post(f"{URL}/built-in/{MODEL}/download").status_code == 400


def test_an_own_model_is_checked(client, llama, tmp_path):
    own, eyes = tmp_path / "my model.gguf", tmp_path / "mmproj.gguf"
    for wrong in (str(own), "model.gguf", str(tmp_path), ""):
        assert client.put(f"{URL}/built-in", json={"model": "own", "file": wrong}).status_code == 400
    own.write_bytes(b"PK..")
    assert client.put(f"{URL}/built-in", json={"model": "own", "file": str(own)}).status_code == 400
    own.write_bytes(b"GGUF")
    chosen = client.put(f"{URL}/built-in", json={"model": "own", "file": f'"{own}"'}).json()["built_in"]
    assert (chosen["name"], chosen["is_ready"], chosen["sees_page"]) == ("my model", True, False)
    eyes.write_bytes(b"GGUF")
    assert client.get(URL).json()["built_in"]["sees_page"] is True
    assert client.get(f"{URL}/built-in").json()["own"]["sees_images"] is True
    assert client.put(f"{URL}/built-in", json={"model": "own", "file": str(eyes)}).status_code == 400


def test_the_model_stays_loaded_until_something_else_is_needed(llama, models):
    def ask(sees, text="Hi"):
        return built_in.BuiltInTranslator(MODEL, "", sees).ask("Say something.", text, 10)[0]

    assert "--mmproj" not in ask(False)
    first = llama_server._running.guard
    ask(False)
    assert llama_server._running.guard is first
    assert "--mmproj" in ask(True)
    assert first.poll() is not None
    # A long chapter needs more room.
    assert "-c 32768" in ask(True, "word " * 14000)


def test_the_memory_is_freed_after_a_rest(llama, monkeypatch):
    monkeypatch.setattr(llama_server, "REST_SECONDS", 0.1)
    built_in.BuiltInTranslator(MODEL, "", False).ask("Say something.", "Hi", 10)
    for _ in range(100):
        if not llama_server._running:
            return
        time.sleep(0.1)
    raise AssertionError("The model is still loaded")


def test_the_processor_takes_over_when_the_graphics_chip_fails(llama):
    llama[0] = "graphics"
    reply, _ = built_in.BuiltInTranslator(MODEL, "", False).ask("Say something.", "Hi", 10)
    assert "--device none" in reply


def test_a_model_that_does_not_start_says_why(llama):
    llama[0] = "broken"
    with pytest.raises(TranslationError, match="could not be started.*no such architecture"):
        built_in.BuiltInTranslator(MODEL, "", False).check()
    assert llama_server._running is None and llama_server._without_graphics is False


def test_a_crash_is_explained_and_the_next_page_starts_it_again(llama):
    llama[0] = "crash"
    with pytest.raises(TranslationError, match="not be enough free memory"):
        built_in.BuiltInTranslator(MODEL, "", False).ask("Say something.", "Hi", 10)
    llama[0] = "works"
    assert built_in.BuiltInTranslator(MODEL, "", False).ask("Say something.", "Hi", 10)[0]


def test_loading_can_be_stopped(llama):
    llama[0] = "slow"
    patience = Patience()
    threading.Timer(0.5, patience.stop).start()
    began = time.monotonic()
    with pytest.raises(Stopped):
        built_in.BuiltInTranslator(MODEL, "", False).ask("Say something.", "Hi", 10, patience)
    assert time.monotonic() - began < 10 and llama_server._running is None


def test_other_programs_cannot_use_the_model(llama):
    built_in.BuiltInTranslator(MODEL, "", False).ask("Say something.", "Hi", 10)
    address = llama_server._running.server.address
    assert httpx.post(f"{address}/v1/chat/completions", json={}, trust_env=False).status_code == 401


def test_nothing_is_left_when_the_app_goes(llama):
    built_in.BuiltInTranslator(MODEL, "", False).ask("Say something.", "Hi", 10)
    now = llama_server._running
    now.guard.stdin.close()  # what the system does when the app crashes
    now.guard.wait(10)
    with pytest.raises(httpx.TransportError):
        httpx.get(f"{now.server.address}/health", trust_env=False)


def test_the_memory_of_this_computer_is_known():
    memory = computer.memory()
    assert memory and 0 < memory["free"] <= memory["total"]
