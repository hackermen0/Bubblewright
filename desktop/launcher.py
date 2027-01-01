"""The window of the installed app on macOS and Linux. It runs the local server for as long as it is open.

Launcher.cs is the same window for Windows. The build puts this file next to the app's own Python.
"""

import fcntl
import os
import signal
import subprocess
import sys
import threading
import time
import tkinter as tk
import webbrowser
from pathlib import Path
from tkinter import ttk

ROOT = Path(__file__).resolve().parent
APP = (ROOT / "name.txt").read_text(encoding="utf-8").strip()
MAC = sys.platform == "darwin"
if MAC:
    DATA = Path.home() / "Library" / "Application Support" / APP
else:
    DATA = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / APP
LOG = DATA / "logs" / "editor.log"
# The port is kept, because the browser stores the editor's preferences for each address.
PORT_FILE = DATA / "port.txt"
START_SECONDS = 120
STOP_SECONDS = 10  # the server ends itself after 5, see desktop.py

# Tk would look for its files next to the program that started, which is elsewhere in the Mac app.
os.environ["TCL_LIBRARY"] = str(ROOT / "python" / "lib" / "tcl8.6")
os.environ["TK_LIBRARY"] = str(ROOT / "python" / "lib" / "tk8.6")

INK, MUTED, ACCENT = "#242239", "#5d5a72", "#523fbf"
# macOS always draws its buttons on a box in its own light grey, which would show on white.
PAPER = "#ececec" if MAC else "#ffffff"


def saved_port() -> int:
    try:
        port = int(PORT_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return 0
    return port if 1024 <= port <= 65535 else 0


def address(port: int) -> str:
    return f"http://127.0.0.1:{port}/"


def show(target: str, *options: str) -> None:
    """Open an address or a file with the program the user has chosen for it."""
    if MAC:
        subprocess.run(["open", *options, target], check=False)
    else:
        webbrowser.open(target)


def server_environment() -> dict[str, str]:
    # Another Python or an API key on this computer must not change how the app works.
    foreign = ("PYTHON", "TCL_", "TK_", "VIRTUAL_ENV", "CONDA", "GEMINI_API_KEY", "GOOGLE_API_KEY", "BUBBLEWRIGHT_")
    env = {name: value for name, value in os.environ.items() if not name.startswith(foreign)}
    env.update(
        PYTHONNOUSERSITE="1",
        PYTHONUTF8="1",
        PYTHONDONTWRITEBYTECODE="1",  # new files would break the app's signature on macOS
        BUBBLEWRIGHT_DATA_DIR=str(DATA),
        BUBBLEWRIGHT_CONFIG_DIR=str(DATA / "settings"),
    )
    # The app's Python doesn't know where each system keeps its certificates.
    for certificates in ROOT.glob("python/lib/python3*/site-packages/certifi/cacert.pem"):
        env.setdefault("SSL_CERT_FILE", str(certificates))
    return env


class Words:
    """Text for a label or a button.

    Tk draws text with the system's own fonts on macOS. On Linux, the Tk in the app only knows
    very old fonts, so there the text is drawn as a picture in the font of the desktop.
    """

    def __init__(self, window: tk.Tk):
        self.scale = 1 if MAC else max(1.0, window.winfo_fpixels("1i") / 96)
        self.files = {} if MAC else {bold: self._font_file(bold) for bold in (False, True)}

    @staticmethod
    def _font_file(bold: bool) -> str:
        pattern = "sans-serif:bold" if bold else "sans-serif"
        try:
            found = subprocess.run(["fc-match", "-f", "%{file}", pattern],
                                   capture_output=True, text=True, timeout=10).stdout
        except (OSError, subprocess.TimeoutExpired):
            found = ""
        if found.endswith((".ttf", ".otf", ".ttc")):
            return found
        return str(ROOT / "editor" / "fonts" / f"ComicNeue-{'Bold' if bold else 'Regular'}.ttf")

    def put(self, widget: tk.Widget, text: str, size: int, colour: str, paper: str,
            bold: bool = False, width: int = 0) -> None:
        """`size` and `width` are in pixels on a normal screen."""
        if MAC:
            weight = "bold" if bold else "normal"
            widget.configure(text=text, font=("TkDefaultFont", -size, weight), wraplength=width)
            return
        from PIL import Image, ImageDraw, ImageFont, ImageTk

        font = ImageFont.truetype(self.files[bold], round(size * self.scale))
        lines = [""]
        for word in text.split():
            longer = f"{lines[-1]} {word}".strip()
            if width and lines[-1] and font.getlength(longer) > width * self.scale:
                lines.append(word)
            else:
                lines[-1] = longer
        ascent, descent = font.getmetrics()
        height = ascent + descent
        picture = Image.new("RGB", (max(1, round(max(map(font.getlength, lines)))) + 2,
                                    height * len(lines)), paper)
        draw = ImageDraw.Draw(picture)
        for number, line in enumerate(lines):
            draw.text((0, number * height), line, font=font, fill=colour)
        widget.picture = ImageTk.PhotoImage(picture)  # Tk doesn't keep it by itself
        widget.configure(image=widget.picture)


class Launcher:
    def __init__(self, opens_browser: bool):
        self.opens_browser = opens_browser
        self.server: subprocess.Popen | None = None
        self.port = 0  # of the running server
        self.answer: int | None = None  # what the server says, from another thread
        self.deadline = 0.0

        self.window = window = tk.Tk(className=APP)
        self.words = Words(window)
        window.title(APP)
        window.configure(bg=PAPER)
        window.resizable(False, False)
        if MAC:  # the window is always light, so its buttons must be too
            window.tk.call("::tk::unsupported::MacWindowStyle", "appearance", window, "aqua")
        else:  # on macOS, the icon comes from the app itself
            window.iconphoto(True, tk.PhotoImage(file=ROOT / "icon.png"))
        self._lay_out()

        window.protocol("WM_DELETE_WINDOW", self.quit)
        if MAC:
            window.createcommand("::tk::mac::Quit", self.quit)
            window.createcommand("::tk::mac::ReopenApplication", self.open_editor)
        for number in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            signal.signal(number, lambda *_: self.quit())

    def _lay_out(self) -> None:
        def px(size: int) -> int:
            return round(size * self.words.scale)

        window = self.window
        width, height = px(470), px(220)
        left = (window.winfo_screenwidth() - width) // 2
        top = (window.winfo_screenheight() - height) // 3
        window.geometry(f"{width}x{height}+{left}+{top}")
        label = {"bg": PAPER, "fg": INK, "bd": 0, "justify": "left", "anchor": "nw"}
        self.title = tk.Label(window, **label)
        self.note = tk.Label(window, **label)
        self.title.place(x=px(28), y=px(24))
        self.note.place(x=px(28), y=px(68))
        if not MAC:
            style = ttk.Style(window)
            style.theme_use("clam")
            style.configure("TProgressbar", background=ACCENT, troughcolor="#e9e7f2", borderwidth=0,
                            bordercolor="#e9e7f2", lightcolor=ACCENT, darkcolor=ACCENT)
        self.progress = ttk.Progressbar(window, mode="indeterminate")
        self.log = self._button("Show the log", lambda: show(str(LOG), *(["-t"] if MAC else [])))
        self.leave = self._button("Quit", self.quit)
        self.open = self._button("Open editor", self.open_or_retry, main=True)
        self.leave.place(x=px(196), y=px(160), width=px(110), height=px(38))
        self.px = px

    def _button(self, text: str, command, main: bool = False) -> tk.Widget:
        if MAC:
            return ttk.Button(self.window, text=text, command=command,
                              default="active" if main else "normal")
        paper = ACCENT if main else PAPER
        button = tk.Button(self.window, command=command, bg=paper, activebackground=paper,
                           relief="flat", bd=0, highlightthickness=1,
                           highlightbackground=ACCENT if main else "#c9c6d6",
                           highlightcolor=INK)
        self._name(button, text, main)
        return button

    def _name(self, button: tk.Widget, text: str, main: bool = False) -> None:
        if MAC:
            button.configure(text=text)
        else:
            self.words.put(button, text, 14, PAPER if main else INK, ACCENT if main else PAPER)

    def say(self, title: str, note: str) -> None:
        self.words.put(self.title, title, 24, INK, PAPER, bold=True)
        self.words.put(self.note, note, 14, MUTED, PAPER, width=414)

    def begin(self) -> None:
        self.say(f"Starting {APP}", "The editor opens in your browser.")
        self.open.place_forget()
        self.log.place_forget()
        self.progress.place(x=self.px(28), y=self.px(136), width=self.px(414), height=self.px(6))
        self.progress.start(15)
        self.port, self.answer = 0, None
        self.deadline = time.monotonic() + START_SECONDS
        try:
            self._start_server()
        except OSError as error:
            self.failed(f"The editor could not start. {error.strerror or error}.")

    def _start_server(self) -> None:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with open(LOG, "w", encoding="utf-8") as log:
            self.server = subprocess.Popen(
                [ROOT / "python" / "bin" / "python3", "desktop.py", "--port", str(saved_port()),
                 "--editor", ROOT / "editor"],
                cwd=ROOT / "Backend" / "Server", env=server_environment(),
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log,
                start_new_session=True,  # Ctrl+C in a terminal is for this window
            )
        threading.Thread(target=self._listen, args=(self.server,), daemon=True).start()

    def _listen(self, server: subprocess.Popen) -> None:
        for line in server.stdout:
            if line.startswith(b"READY ") and server is self.server:
                self.answer = int(line[6:])

    def watch(self) -> None:
        """Runs a few times a second, which also lets Python notice signals."""
        if self.server:
            if self.server.poll() is not None:
                started, self.server = self.port, None
                self.failed("The editor stopped unexpectedly." if started
                            else "The editor could not start.")
            elif not self.port and self.answer:
                self.ready(self.answer)
            elif not self.port and time.monotonic() > self.deadline:
                self.stop()
                self.failed("The editor took too long to start.")
        self.window.after(200, self.watch)

    def ready(self, port: int) -> None:
        self.port = port
        self._rest("Open editor")
        self.say(f"{APP} is running",
                 "Keep this window open while you work. You can minimise it. "
                 "When you are done, close the editor's tab and quit here.")
        PORT_FILE.write_text(str(port), encoding="utf-8")
        if self.opens_browser:
            self.open_editor()

    def failed(self, reason: str) -> None:
        self.port = 0
        self._rest("Try again")
        self.say(f"{APP} has stopped", reason + " Your saved pages are safe.")
        self.log.place(x=self.px(28), y=self.px(160), width=self.px(124), height=self.px(38))

    def _rest(self, action: str) -> None:
        self.progress.stop()
        self.progress.place_forget()
        self._name(self.open, action, main=True)
        self.open.place(x=self.px(318), y=self.px(160), width=self.px(124), height=self.px(38))

    def open_or_retry(self) -> None:
        if self.port:
            self.open_editor()
        else:
            self.begin()

    def open_editor(self) -> None:
        if self.port:
            show(address(self.port))

    def stop(self) -> None:
        """Waits for the server, so that nothing is lost while a page is being saved."""
        server, self.server = self.server, None
        if not server:
            return
        server.stdin.close()
        try:
            server.wait(STOP_SECONDS)
        except subprocess.TimeoutExpired:
            server.kill()

    def quit(self) -> None:
        self.window.withdraw()
        self.window.update_idletasks()
        self.stop()
        self.window.destroy()


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    with open(DATA / "running.lock", "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            # It is open already.
            if saved_port():
                show(address(saved_port()))
            return
        launcher = Launcher(opens_browser="--no-browser" not in sys.argv)
        launcher.begin()
        launcher.watch()
        launcher.window.mainloop()


if __name__ == "__main__":
    main()
