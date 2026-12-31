"""Local models: finding the programs that run them, asking them, and reading what they answer."""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import cv2
import numpy as np
import pytest

import dependencies
from translation import local, local_servers, settings, usage
from translation.local import LocalTranslator, names_in, tidy
from translation.patience import Patience, Stopped
from translation.translate import TranslationError

URL = "/api/settings/translation"
MODEL = "gemma"


def bubble(id=1, ja="竜児", box=(0, 0, 100, 100), **more):
    x1, y1, x2, y2 = box
    points = [{"x": x1, "y": y1}, {"x": x2, "y": y2}]
    return {"id": id, "ja_text": ja, "en_text": "", "points": points, **more}


class FakeServer:
    """Answers like Ollama, LM Studio or llama.cpp do, and keeps what it was asked."""

    def __init__(self, kind, *answers, vision=True):
        self.kind, self.answers, self.vision = kind, list(answers), vision
        self.questions: list[dict] = []
        self.delay = 0.0
        self.hung_up = threading.Event()
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def _reply(self, status, body):
                data = json.dumps(body).encode()
                try:
                    self.send_response(status)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                except OSError:
                    outer.hung_up.set()

            def do_GET(self):
                self._reply(*outer.look_up(self.path))

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if self.path == "/api/show":
                    return self._reply(*outer.show(body["model"]))
                outer.questions.append({"path": self.path, **body})
                if outer.delay:
                    self.connection.settimeout(outer.delay)
                    try:  # A client that hangs up ends this wait with nothing.
                        if self.connection.recv(1) == b"":
                            outer.hung_up.set()
                            return
                    except TimeoutError:
                        pass
                self._reply(*outer.answer())

        self.http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.address = f"http://127.0.0.1:{self.http.server_port}"
        threading.Thread(target=self.http.serve_forever, args=(0.01,), daemon=True).start()

    def look_up(self, path):
        pages = {
            "ollama": {
                "/api/version": {"version": "0.40.5"},
                "/api/tags": {"models": [
                    {"name": MODEL}, {"name": "embedder"}, {"name": "big:cloud", "remote_host": "x"},
                ]},
            },
            "lmstudio": {
                "/api/v1/models": {"models": [
                    {
                        "type": "llm", "key": MODEL, "display_name": "Gemma",
                        "max_context_length": 262144,
                        "loaded_instances": [{"id": MODEL, "config": {"context_length": 4096}}],
                        "capabilities": {
                            "vision": self.vision,
                            "reasoning": {"allowed_options": ["off", "on"], "default": "on"},
                        },
                    },
                    {"type": "embedding", "key": "embedder"},
                ]},
            },
            "other": {
                "/v1/models": {"data": [{"id": MODEL}]},
                "/props": {"modalities": {"vision": self.vision}} if self.vision is not None else {},
            },
        }[self.kind]
        # LM Studio says 200 to everything.
        return (200 if path in pages or self.kind == "lmstudio" else 404), pages.get(path, {"error": "Unexpected"})

    def show(self, name):
        skills = {MODEL: ["completion", "thinking"] + ["vision"] * bool(self.vision),
                  "embedder": ["embedding"], "big:cloud": ["completion"]}
        return 200, {"capabilities": skills[name], "model_info": {"gemma4.context_length": 131072}}

    def answer(self):
        text = self.answers.pop(0)
        if isinstance(text, tuple):
            return text
        return 200, {
            "ollama": {"message": {"content": text}, "prompt_eval_count": 90, "eval_count": 10},
            "lmstudio": {
                "output": [{"type": "reasoning", "content": "hm"}, {"type": "message", "content": text}],
                "stats": {"input_tokens": 90, "total_output_tokens": 10},
            },
            "other": {"choices": [{"message": {"content": text}}], "usage": {"total_tokens": 100}},
        }[self.kind]

    def text_of(self, number=0):
        question = self.questions[number]
        if self.kind == "lmstudio":
            return question["input"][-1]["content"]
        content = question["messages"][1]["content"]
        return content if isinstance(content, str) else content[-1]["text"]


@pytest.fixture
def serve():
    started = []

    def start(*args, **more):
        started.append(FakeServer(*args, **more))
        return started[-1]

    yield start
    for server in started:
        server.http.shutdown()
        server.http.server_close()


@pytest.fixture
def page(tmp_path):
    path = tmp_path / "page.png"
    cv2.imwrite(str(path), np.full((3000, 2000, 3), 255, np.uint8))
    return path


KINDS = ("ollama", "lmstudio", "other")


@pytest.mark.parametrize("kind", KINDS)
def test_a_page_is_translated_without_costs(serve, kind):
    server = serve(kind, "1|Ryuuji\n2|Hello")
    texts, spent = LocalTranslator(server.address, MODEL).translate_page(
        [bubble(1), bubble(2, "やあ")], [{"source": "竜児", "target": "Ryuuji"}]
    )
    assert texts == {1: "Ryuuji", 2: "Hello"}
    assert spent == {"tokens": 100, "dollars": 0, "half_price": False, "seconds": 0, "refused": 0}
    assert server.text_of() == "1|bubble|竜児\n2|bubble|やあ"
    assert "竜児 = Ryuuji" in json.dumps(server.questions[0], ensure_ascii=False)
    assert usage.this_month()["requests"] == 0  # that is what Google charges for


def test_ollama_is_told_how_much_text_fits_and_not_to_think(serve):
    server = serve("ollama", "1|Ryuuji", "Fine")
    translator = LocalTranslator(server.address, MODEL)
    translator.translate_page([bubble()])
    translator.ask("Tell me who is who.", "竜児と大河" * 4000, 3000)
    first, second = server.questions
    assert first["think"] is False and first["stream"] is False
    assert first["options"]["num_ctx"] == 8192
    assert second["options"]["num_ctx"] == 32768


def test_lm_studio_gets_more_room_than_it_was_loaded_with(serve):
    server = serve("lmstudio", "1|Ryuuji")
    LocalTranslator(server.address, MODEL).translate_page([bubble()])
    question = server.questions[0]
    assert question["context_length"] == 8192 and question["reasoning"] == "off"
    assert question["store"] is False


@pytest.mark.parametrize("kind", KINDS)
def test_the_page_is_sent_small_enough_as_a_jpeg(serve, page, kind):
    import base64

    server = serve(kind, "1|Ryuuji")
    entry = bubble(box=(0, 0, 2000, 3000))
    LocalTranslator(server.address, MODEL).translate_page([entry], image_path=page)
    question = server.questions[0]
    sent = {
        "ollama": lambda: question["messages"][1]["images"][0],
        "lmstudio": lambda: question["input"][0]["data_url"],
        "other": lambda: question["messages"][1]["content"][0]["image_url"]["url"],
    }[kind]()
    data = base64.b64decode(sent.split(",")[-1])
    height, width = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR).shape[:2]
    assert data[:2] == b"\xff\xd8" and width * height <= 1_610_000
    assert round(height / width, 2) == 1.5
    assert server.text_of() == "1|0 0 1000 1000|bubble|竜児"


@pytest.mark.parametrize("kind", KINDS)
def test_a_model_without_eyes_never_gets_the_page(serve, page, kind):
    server = serve(kind, vision=False)
    with pytest.raises(TranslationError, match="can't see images"):
        LocalTranslator(server.address, MODEL).translate_page([bubble()], image_path=page)
    assert server.questions == []


def test_what_is_missing_is_asked_for_once_more(serve):
    server = serve("other", "1|Ryuuji\n2|行こ！\n3|", "2|Let's go!\n3|I'm full...")
    entries = [bubble(1), bubble(2, "行こ！"), bubble(3, "お腹いっぱい")]
    texts, spent = LocalTranslator(server.address, MODEL).translate_page(entries)
    assert texts == {1: "Ryuuji", 2: "Let's go!", 3: "I'm full..."}
    assert server.text_of(1) == "done|竜児|Ryuuji\n2|bubble|行こ！\n3|bubble|お腹いっぱい"
    assert server.questions[1]["temperature"] > 0 and spent["tokens"] == 200


def test_what_is_still_missing_stays_out(serve):
    server = serve("other", "1|Ryuuji\n2|紗那, got trash?\n4|", "2|紗那, trash?\n3|行こ")
    entries = [bubble(1), bubble(2), bubble(3), bubble(4, is_sfx=True)]
    texts, _ = LocalTranslator(server.address, MODEL).translate_page(entries)
    # Mostly English is better than nothing, and a sound effect may need no translation.
    assert texts == {1: "Ryuuji", 2: "紗那, trash?", 4: ""}
    assert len(server.questions) == 2


def test_refusals_are_counted_and_never_used(serve):
    no = "I'm sorry, but I can't translate that."
    server = serve("other", f"1|Ryuuji\n2|{no}", f"2|{no}", no, no)
    translator = LocalTranslator(server.address, MODEL)
    texts, spent = translator.translate_page([bubble(1), bubble(2)])
    assert texts == {1: "Ryuuji"} and spent["refused"] == 1
    with pytest.raises(TranslationError, match="refused"):
        translator.translate_page([bubble(1)])


def test_someone_in_the_story_may_refuse_something(serve):
    line = "I can't help you. I won't go!"
    server = serve("other", f"1|{line}")
    assert LocalTranslator(server.address, MODEL).translate_page([bubble()])[0] == {1: line}


@pytest.mark.parametrize("said, kept", [
    ("Ritsu|No, wait", "No, wait"),
    ("by Someone|No, wait", "No, wait"),
    ("Ritsu: No, wait", "No, wait"),
    ("Sana Tsuzura: Hi|", "Hi"),
    ("Attention: doors closing", "Attention: doors closing"),
    ("Yes|No", "Yes|No"),
    ("|", ""),
])
def test_what_small_models_add_is_taken_off(said, kept):
    background = ["The main people in the story:", "- Ritsu Osanai (長内律), he/him: serious",
                  "- Sana Tsuzura, she/her"]
    assert tidy(said, names_in([], background)) == kept


def test_thoughts_are_left_out(serve):
    server = serve("other", "<think>1|Maybe Ryuji?</think>\n1|Ryuuji")
    assert LocalTranslator(server.address, MODEL).translate_page([bubble()])[0] == {1: "Ryuuji"}


@pytest.mark.parametrize("problem, message", [
    ("non-causal attention requires n_ubatch >= n_tokens", "Batch Size to 2048"),
    ("model requires more system memory (9 GiB) than is available", "enough free memory"),
    ("the request exceeds the available context size", "context length"),
    ("this model does not support image input", "can't see images"),
    ("something odd", "something odd"),
])
@pytest.mark.parametrize("nested", (True, False))
def test_problems_are_explained(serve, problem, message, nested):
    server = serve("other", (500, {"error": {"message": problem} if nested else problem}))
    with pytest.raises(TranslationError, match=message):
        LocalTranslator(server.address, MODEL).translate_page([bubble()])


def test_a_missing_program_or_model_is_explained(serve):
    server = serve("ollama")
    with pytest.raises(TranslationError, match="Ollama no longer has other"):
        LocalTranslator(server.address, "other").translate_page([bubble()])
    with pytest.raises(TranslationError, match="Choose a local model"):
        LocalTranslator("", "")
    with pytest.raises(TranslationError, match="Nothing answers"):
        LocalTranslator("http://127.0.0.1:9", MODEL).translate_page([bubble()])


def test_stopping_hangs_up_and_lets_the_next_page_start(serve):
    server = serve("other", "1|Ryuuji", "1|Ryuuji")
    server.delay = 5
    translator = LocalTranslator(server.address, MODEL)
    first, second = Patience(), Patience()
    results = []

    def run(patience):
        try:
            results.append(translator.translate_page([bubble()], patience=patience)[0])
        except Stopped:
            results.append("stopped")

    threads = [threading.Thread(target=run, args=(p,)) for p in (first, second)]
    threads[0].start()
    while not server.questions:
        time.sleep(0.01)
    threads[1].start()
    time.sleep(0.3)
    assert len(server.questions) == 1  # the second page waits for its turn
    server.delay = 0
    first.stop()
    for thread in threads:
        thread.join(10)
    assert results == ["stopped", {1: "Ryuuji"}]
    assert server.hung_up.wait(5)


def test_the_check_says_whether_the_model_really_sees(serve):
    server = serve("other", "OK", "Tiger.", "A white square", vision=None)
    assert "works" in LocalTranslator(server.address, MODEL).check()
    assert "can see images" in LocalTranslator(server.address, MODEL, send_image=True).check()
    with pytest.raises(TranslationError, match="could not read a word"):
        LocalTranslator(server.address, MODEL, send_image=True).check()


@pytest.mark.parametrize("typed, address", [
    ("192.168.1.20:11434", "http://192.168.1.20:11434"),
    (" http://localhost:1234/v1/ ", "http://localhost:1234"),
    ("https://[::1]:80", "https://[::1]:80"),
])
def test_addresses_are_cleaned(typed, address):
    assert local_servers.clean_address(typed) == address


def test_the_folders_of_a_model_file_are_kept_private(serve):
    path = r"C:\Users\Me\models\gemma-4-12b.gguf"
    chosen = settings.TranslationSettings(translator="local", local_model=path)
    assert chosen.model_in_use == chosen.model_name == "gemma-4-12b"
    assert local_servers.short_name("/home/me/x.GGUF") == "x"
    assert local_servers.short_name("google/gemma-4-12b") == "google/gemma-4-12b"
    with pytest.raises(TranslationError) as failure:
        LocalTranslator(serve("other").address, path).translate_page([bubble()])
    assert "gemma-4-12b" in str(failure.value) and "Me" not in str(failure.value)


def test_certificates_are_checked_wherever_they_are_used():
    assert local_servers.connection("https://192.168.1.20")["verify"] is True
    assert local_servers.connection("http://192.168.1.20")["verify"] is False


@pytest.mark.parametrize("typed", ["", "ftp://x", "http://", "a:b", "http://me:secret@x", "http://[x"])
def test_nonsense_addresses_are_refused(client, typed):
    body = {"address": typed, "model": MODEL}
    assert client.put(f"{URL}/local", json=body).status_code == 400
    assert settings.load() == settings.TranslationSettings()


def test_the_settings_list_models_and_what_they_can_do(client, serve, monkeypatch):
    ollama, studio = serve("ollama"), serve("lmstudio", vision=False)
    places = (ollama.address, studio.address, "http://127.0.0.1:9")
    monkeypatch.setattr(local_servers, "USUAL_PLACES", places)
    found = client.post(f"{URL}/local/servers", json={}).json()["servers"]
    assert [s["name"] for s in found] == ["Ollama", "LM Studio"]
    assert found[0]["on_this_computer"] is True
    assert found[0]["models"] == [
        {"id": MODEL, "name": MODEL, "sees_images": True, "in_the_cloud": False},
        {"id": "big:cloud", "name": "big:cloud", "sees_images": False, "in_the_cloud": True},
    ]
    assert found[1]["models"] == [
        {"id": MODEL, "name": "Gemma", "sees_images": False, "in_the_cloud": False},
    ]
    unknown = serve("other", vision=None)
    reply = client.post(f"{URL}/local/servers", json={"address": unknown.address + "/v1"})
    assert reply.json()["servers"][0]["models"][0]["sees_images"] is None
    reply = client.post(f"{URL}/local/servers", json={"address": "127.0.0.1:9"})
    assert reply.status_code == 400 and "answers there" in reply.json()["detail"]


def test_several_translators_can_be_set_up_and_switched(client):
    gemini = {"model": "gemini-4-neon", "send_image": True}
    assert client.put(URL, json=gemini).json()["translators"] == ["gemini"]
    chosen = {"address": "localhost:11434", "model": MODEL, "send_image": False}
    client.put(f"{URL}/local", json=chosen)
    both = client.put(f"{URL}/translators", json={"translators": ["local", "gemini"], "translator": "local"})
    assert both.json()["translators"] == ["gemini", "local"] and both.json()["translator"] == "local"
    assert both.json()["local"] == chosen | {"address": "http://localhost:11434", "name": MODEL}
    now = settings.load()
    assert (now.model_in_use, now.shows_page, now.at_half_price) == (MODEL, False, False)
    assert isinstance(dependencies.get_manga_translator(), LocalTranslator)

    client.put(f"{URL}/translators", json={"translators": ["gemini", "local"], "translator": "gemini"})
    now = settings.load()
    assert (now.model_in_use, now.shows_page, now.at_half_price) == ("gemini-4-neon", True, True)


@pytest.mark.parametrize("body", [
    {"translators": [], "translator": "gemini"},
    {"translators": ["gemini"], "translator": "local"},
    {"translators": ["gemini", "other"], "translator": "gemini"},
])
def test_a_choice_that_makes_no_sense_is_refused(client, body):
    assert client.put(f"{URL}/translators", json=body).status_code == 400
    assert settings.load() == settings.TranslationSettings()


def test_settings_of_an_older_version_still_mean_gemini(client):
    path = settings.settings_file()
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps({"model": "gemini-4-neon", "translators": ["gone", 3], "translator": "gone"}))
    now = settings.load()
    assert (now.translators, now.translator, now.model_in_use) == (["gemini"], "gemini", "gemini-4-neon")


def use_local(client, server, send_image=False):
    client.put(f"{URL}/local", json={"address": server.address, "model": MODEL, "send_image": send_image})
    client.put(f"{URL}/translators", json={"translators": ["gemini", "local"], "translator": "local"})


def test_a_chapter_keeps_its_lines_when_the_translator_changes(client, serve, workspace, read_state):
    state = json.loads(workspace.read_text(encoding="utf-8"))
    done = bubble(1, "一") | {"en_text": "One"}
    state["pages"][0] |= {"detected": True, "bubbles": [done, bubble(2, "二", (0, 150, 90, 190))]}
    workspace.write_text(json.dumps(state), encoding="utf-8")
    server = serve("ollama", "2|Two")
    use_local(client, server)

    url = f"/api/workspace/{state['workspace_id']}/page/1/translate"
    shown = client.get(f"{url}/preview").json()
    assert (shown["model"], shown["dollars"], shown["half_price"]) == (MODEL, 0, False)
    reply = client.post(url).json()
    assert reply["status"] == "success" and reply["spent"]["dollars"] == 0
    assert [b["en_text"] for b in read_state()["pages"][0]["bubbles"]] == ["One", "Two"]
    assert "done|一|One" in server.text_of() and len(server.questions) == 1
    logged = client.get(f"{URL}/usage").json()
    assert logged["month"]["requests"] == 0
    assert logged["recent"][0]["model"] == MODEL and "seconds" in logged["recent"][0]


def test_a_failed_local_page_never_goes_to_gemini(client, serve, workspace, monkeypatch):
    from translation import translate

    def forbidden(*_):
        raise AssertionError("Gemini must not be asked")

    monkeypatch.setattr(translate, "MangaTranslationEngine", forbidden)
    state = json.loads(workspace.read_text(encoding="utf-8"))
    state["pages"][0] |= {"detected": True, "bubbles": [bubble(1)]}
    workspace.write_text(json.dumps(state), encoding="utf-8")
    use_local(client, serve("ollama", (500, {"error": "something odd"})))
    reply = client.post(f"/api/workspace/{state['workspace_id']}/page/1/translate")
    assert reply.status_code == 500 and "something odd" in reply.json()["detail"]


def test_the_model_can_be_tried_in_the_settings(client, serve):
    use_local(client, serve("lmstudio", "OK"))
    reply = client.post(f"{URL}/test").json()
    assert reply["ok"] is True and reply["message"].startswith(f"{MODEL} works")
    # Also one that is not in use, here without a key.
    reply = client.post(f"{URL}/test", json={"translator": "gemini"}).json()
    assert reply["ok"] is False and "API key" in reply["message"]
