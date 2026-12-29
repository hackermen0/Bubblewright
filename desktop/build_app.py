"""The steps that are the same for every system: the editor, the server and a Python for them.

build_windows.py and build_unix.py put these into something people can install. They need Git and
Node.js. The other tools are downloaded into dist/build-tools and checked against their hashes.
"""

import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "dist"
TOOLS = OUTPUT / "build-tools"
PYTHON = "3.12.12"
WINDOWS = sys.platform == "win32"
MAC = sys.platform == "darwin"

PYPI = "https://files.pythonhosted.org/packages/"
UV = {
    ("win32", "AMD64"): (
        PYPI + "af/14/0f07d0b2e561548b4e3006208480a5fce8cdaae5247d85efbfb56e8e596b/uv-0.9.5-py3-none-win_amd64.whl",
        "48a12390421f91af8a8993cf15c38297c0bb121936046286e287975b2fbf1789",
    ),
    ("darwin", "arm64"): (
        PYPI + "b2/26/bd6438cf6d84a6b0b608bcbe9f353d8e424f8fe3b1b73a768984a76bf80b/uv-0.9.5-py3-none-macosx_11_0_arm64.whl",
        "8603bb902e578463c50c3ddd4ee376ba4172ccdf4979787f8948747d1bb0e18b",
    ),
    ("darwin", "x86_64"): (
        PYPI + "4e/6c/3508d67f80aac0ddb5806680a6735ff6cb5a14e9b697e5ae145b01050880/uv-0.9.5-py3-none-macosx_10_12_x86_64.whl",
        "922cd784cce36bbdc7754b590d28c276698c85791c18cd4c6a7e917db4480440",
    ),
    ("linux", "x86_64"): (
        PYPI + "9b/83/a0bdf4abf86ede79b427778fe27e2b4a022c98a7a8ea1745dcd6c6561f17/uv-0.9.5-py3-none-manylinux_2_17_x86_64.manylinux2014_x86_64.whl",
        "6507bbbcd788553ec4ad5a96fa19364dc0f58b023e31d79868773559a83ec181",
    ),
    ("linux", "aarch64"): (
        PYPI + "da/93/f61862a5cb34d3fd021352f4a46993950ba2b301f0fd0694a56c7a56b20b/uv-0.9.5-py3-none-manylinux_2_28_aarch64.whl",
        "6a046c2e833169bf26f461286aab58a2ba8d48ed2220bfcf119dcfaf87163116",
    ),
}

# Parts of Python that the app doesn't use. On macOS and Linux it draws its window with Tk.
if WINDOWS:
    UNUSED_PYTHON = [
        "include", "libs", "tcl", "Scripts",
        "Lib/ensurepip", "Lib/idlelib", "Lib/test", "Lib/tkinter", "Lib/turtledemo",
        "Lib/site-packages/pip",
    ]
else:
    UNUSED_PYTHON = [
        "include", "share", "lib/pkgconfig", "lib/itcl*", "lib/thread*",
        "lib/python3.12/ensurepip", "lib/python3.12/idlelib", "lib/python3.12/test",
        "lib/python3.12/turtledemo", "lib/python3.12/config-*", "lib/python3.12/site-packages/pip",
    ]
    if not MAC:  # there, the app's window runs in it
        UNUSED_PYTHON.append("lib/libpython*")


def download(url, checksum):
    file = TOOLS / url.rsplit("/", 1)[1]
    if not file.exists():
        TOOLS.mkdir(parents=True, exist_ok=True)
        draft = file.with_suffix(".part")
        with urllib.request.urlopen(url) as response, open(draft, "wb") as target:
            shutil.copyfileobj(response, target)
        os.replace(draft, file)
    if hashlib.sha256(file.read_bytes()).hexdigest() != checksum:
        file.unlink()
        raise RuntimeError(f"{file.name} did not match its checksum. Try again.")
    return file


def uv():
    program = TOOLS / ("uv.exe" if WINDOWS else "uv")
    if not program.exists():
        with zipfile.ZipFile(download(*UV[sys.platform, platform.machine()])) as wheel:
            name = next(n for n in wheel.namelist() if n.endswith("/" + program.name))
            program.write_bytes(wheel.read(name))
        program.chmod(0o755)
    return program


def version():
    return json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]


def python_in(folder):
    return folder / ("python.exe" if WINDOWS else "bin/python3")


def tracked(folder):
    paths = subprocess.check_output(["git", "ls-files", "-z", folder], cwd=ROOT)
    files = [Path(p.decode()) for p in paths.split(b"\0") if p]
    return [file for file in files if (ROOT / file).exists()]


def check_nothing_is_new():
    """Only files that Git has are packaged, so that nothing private gets in by accident."""
    new = subprocess.check_output(
        ["git", "ls-files", "--others", "--exclude-standard", "Frontend", "Backend"], cwd=ROOT, text=True
    )
    if new:
        raise RuntimeError("Commit these files or remove them, then build again:\n" + new)


def build_editor(folder):
    for source in tracked("Frontend"):
        target = folder / source.relative_to("Frontend")
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / source, target)
    npm = shutil.which("npm.cmd" if WINDOWS else "npm")
    if not npm:
        raise RuntimeError("Install Node.js and npm on the build machine.")
    # Concurrent directory creation can fail with EPERM in Windows build folders.
    env = dict(os.environ, UV_THREADPOOL_SIZE="1")
    subprocess.run([npm, "ci", "--no-audit", "--no-fund"], cwd=folder, check=True, env=env)
    subprocess.run([npm, "run", "check"], cwd=folder, check=True, env=env)
    # Both halves run on one address. Never use the developer's port.
    subprocess.run([npm, "run", "build"], cwd=folder, check=True,
                   env=dict(env, VITE_BACKEND_URL=""))
    return folder / "build"


def backend_files():
    # Only source modules. No workspace files, generated weights, settings or training data.
    modules = {"Server", "Server/routers", "Server/services", "characters", "inpainting",
               "inpainting/processors", "ocr", "sfx_detection", "sfx_style",
               "speech_bubble_detection", "translation"}
    for file in tracked("Backend"):
        relative = file.relative_to("Backend")
        if relative.as_posix() in {"download_models.py", "onnx_session.py", "yolo.py"}:
            yield file
        elif relative.parent.as_posix() in modules and file.suffix == ".py":
            if not file.name.startswith("test_") and file.name != "evaluate.py":
                yield file
    # Network layouts only. Character weights require the user's separate opt-in.
    for name in ("page.onnx", "looks.onnx", "weights.json"):
        file = Path("Backend/characters") / name
        if file.suffix == ".onnx":
            expected = subprocess.check_output(["git", "show", "HEAD:" + file.as_posix()], cwd=ROOT)
            if (ROOT / file).read_bytes() != expected:
                raise RuntimeError(f"Refusing to package modified character layout {file}")
        yield file


def editor_files(editor):
    public = {f.relative_to("Frontend/static") for f in tracked("Frontend/static")}
    for source in sorted(editor.rglob("*")):
        if not source.is_file():
            continue
        file = source.relative_to(editor)
        if file in public and file.as_posix() != "favicon.png":
            if file.parent != Path("fonts") or file.suffix not in {".ttf", ".txt"}:
                raise RuntimeError(f"Unexpected static file {file}")
        elif file not in public and file.as_posix() not in {"index.html", "series.html", "editor.html"}:
            if file.parts[0] != "_app" or file.suffix not in {".js", ".css", ".json"}:
                raise RuntimeError(f"Unexpected editor file {file}")
        if file.suffix == ".js" and b"127.0.0.1:8000" in source.read_bytes():
            raise RuntimeError("Build the editor with VITE_BACKEND_URL set to an empty string.")
        yield file


def copy_app(editor, stage):
    """The app's own files, as they will be in the installation folder."""
    def copy(source, name):
        target = stage / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)

    for file in backend_files():
        copy(ROOT / file, file)
    for name in ("LICENSE", "THIRD_PARTY_NOTICES.md"):
        copy(ROOT / name, name)
    for file in editor_files(editor):
        copy(editor / file, Path("editor") / file)
    for name in ("editor/index.html", "editor/series.html", "editor/editor.html",
                 "Backend/Server/desktop.py", "Backend/download_models.py"):
        if not (stage / name).is_file():
            raise RuntimeError(f"Missing {name}")


def add_editor_licences(frontend, stage):
    """The licences of the packages in the editor. Their code is merged, which drops these texts."""
    packages = json.loads((frontend / "package-lock.json").read_text(encoding="utf-8"))["packages"]
    parts = []
    for folder, package in sorted(packages.items()):
        name = folder.rpartition("node_modules/")[2]
        installed = frontend / folder
        # Development packages stay out of the editor, except for these.
        used = not package.get("dev") or name in {"@sveltejs/kit", "daisyui"}
        if not folder or not used or not installed.is_dir():
            continue
        texts = [f.read_text(encoding="utf-8").strip() for f in sorted(installed.iterdir())
                 if f.is_file() and f.name.lower().startswith(("licen", "notice"))]
        licence = package.get("license", "see its website")
        parts.append("\n\n".join([f"{name} {package['version']} ({licence})", *texts]))
    line = "\n\n" + "-" * 80 + "\n\n"
    (stage / "EDITOR_LICENCES.txt").write_text(line.join(parts) + "\n", encoding="utf-8")


def add_python(stage, work):
    """A whole Python with the app's packages. It can be moved to any folder."""
    env = dict(os.environ, UV_CACHE_DIR=str(TOOLS / "uv-cache"), UV_NO_CONFIG="1",
               UV_PYTHON_INSTALL_DIR=str(work / "pythons"), UV_LINK_MODE="copy",
               UV_PYTHON_INSTALL_REGISTRY="0", UV_PYTHON_INSTALL_BIN="0")
    subprocess.run([uv(), "python", "install", PYTHON], check=True, env=env)
    installed = next((work / "pythons").glob(f"cpython-{PYTHON}-*"))
    folder = stage / "python"
    shutil.copytree(installed, folder, symlinks=True)
    subprocess.run(
        [uv(), "pip", "sync", "--system", "--break-system-packages", "--require-hashes",
         "--only-binary", ":all:", "--python", python_in(folder),
         ROOT / "desktop" / "requirements.lock"],
        check=True, env=env,
    )
    for unused in [path for name in UNUSED_PYTHON for path in folder.glob(name)]:
        if unused.is_dir():
            shutil.rmtree(unused)
        else:
            unused.unlink()
    for program in folder.glob("bin/*"):
        if program.name not in {"python3", "python3.12"}:
            program.unlink()
    for settings in folder.glob("lib/python3.12/_sysconfigdata_*.py"):
        # uv writes the path of the build folder here.
        text = settings.read_text(encoding="utf-8")
        settings.write_text(text.replace(str(installed), "/python"), encoding="utf-8")
    for cache in list(folder.rglob("__pycache__")):
        shutil.rmtree(cache)


def check_server(stage, work):
    """The packaged Python can load the whole server without anything from this computer."""
    needed = ("SystemRoot", "TEMP", "TMP", "LOCALAPPDATA") if WINDOWS else ("HOME", "PATH")
    env = {name: os.environ[name] for name in needed}
    env.update(BUBBLEWRIGHT_DATA_DIR=str(work / "data"), PYTHONDONTWRITEBYTECODE="1",
               BUBBLEWRIGHT_CONFIG_DIR=str(work / "settings"), PYTHONNOUSERSITE="1")
    subprocess.run([python_in(stage / "python"), "-c", "import desktop, main, onnxruntime, cv2"],
                   cwd=stage / "Backend" / "Server", check=True, env=env)


def compile_python(stage):
    """Python would do this on the first start, which then takes several times as long."""
    # Without -B and -s, the files would hold the path of the build folder, with the user's name.
    subprocess.run([python_in(stage / "python"), "-B", "-m", "compileall", "-q", "-j", "0",
                    "--invalidation-mode", "unchecked-hash", "-s", stage,
                    stage / "python" / ("Lib" if WINDOWS else "lib"), stage / "Backend"], check=True, stdout=subprocess.DEVNULL)
    if any(stage.parent.name.encode() in file.read_bytes() for file in stage.rglob("*.pyc")):
        raise RuntimeError("The compiled files hold the path of the build folder.")
