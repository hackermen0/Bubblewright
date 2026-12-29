"""Build dist/Bubblewright-Setup.exe, which installs the app with its own Python.

Needs Windows x64, Git, Node.js and the .NET Framework that comes with Windows. The other tools are
downloaded into dist/build-tools and checked against the hashes below.
"""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "dist"
TOOLS = OUTPUT / "build-tools"
PYTHON = "3.12.12"

UV = (
    "https://files.pythonhosted.org/packages/af/14/0f07d0b2e561548b4e3006208480a5fce8cdaae5247d85efbfb56e8e596b/uv-0.9.5-py3-none-win_amd64.whl",
    "48a12390421f91af8a8993cf15c38297c0bb121936046286e287975b2fbf1789",
)
INNO_SETUP = (
    "https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe",
    "a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c",
)

# Parts of Python for making windows and other packages, which the app doesn't do.
UNUSED_PYTHON = [
    "include", "libs", "tcl", "Scripts",
    "Lib/ensurepip", "Lib/idlelib", "Lib/test", "Lib/tkinter", "Lib/turtledemo",
    "Lib/site-packages/pip",
]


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
    program = TOOLS / "uv.exe"
    if not program.exists():
        with zipfile.ZipFile(download(*UV)) as wheel:
            name = next(n for n in wheel.namelist() if n.endswith("/uv.exe"))
            program.write_bytes(wheel.read(name))
    return program


def inno_compiler():
    folder = TOOLS / "inno-setup"
    if not (folder / "ISCC.exe").exists():
        # Portable: it adds nothing to Windows.
        subprocess.run(
            [download(*INNO_SETUP), "/PORTABLE=1", "/CURRENTUSER", "/VERYSILENT",
             "/SUPPRESSMSGBOXES", "/NORESTART", f"/DIR={folder}"],
            check=True,
        )
    return folder / "ISCC.exe"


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
    npm = shutil.which("npm.cmd")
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
    installed = next((work / "pythons").glob(f"cpython-{PYTHON}-*/python.exe")).parent
    folder = stage / "python"
    shutil.copytree(installed, folder)
    subprocess.run(
        [uv(), "pip", "sync", "--system", "--break-system-packages", "--require-hashes",
         "--only-binary", ":all:", "--python", folder / "python.exe",
         ROOT / "desktop" / "requirements.lock"],
        check=True, env=env,
    )
    for name in UNUSED_PYTHON:
        shutil.rmtree(folder / name, ignore_errors=True)
    for cache in list(folder.rglob("__pycache__")):
        shutil.rmtree(cache)


def check_server(stage, work):
    """The packaged Python can load the whole server without anything from this computer."""
    env = {name: os.environ[name] for name in ("SystemRoot", "TEMP", "TMP", "LOCALAPPDATA")}
    env.update(BUBBLEWRIGHT_DATA_DIR=str(work / "data"), PYTHONDONTWRITEBYTECODE="1",
               BUBBLEWRIGHT_CONFIG_DIR=str(work / "settings"), PYTHONNOUSERSITE="1")
    subprocess.run([stage / "python" / "python.exe", "-c", "import desktop, main, onnxruntime, cv2"],
                   cwd=stage / "Backend" / "Server", check=True, env=env)


def compile_python(stage):
    """Python would do this on the first start, which then takes several times as long."""
    # Without -B and -s, the files would hold the path of the build folder, with the user's name.
    subprocess.run([stage / "python" / "python.exe", "-B", "-m", "compileall", "-q", "-j", "0",
                    "--invalidation-mode", "unchecked-hash", "-s", stage, stage / "python" / "Lib",
                    stage / "Backend"], check=True, stdout=subprocess.DEVNULL)
    if any(stage.parent.name.encode() in file.read_bytes() for file in stage.rglob("*.pyc")):
        raise RuntimeError("The compiled files hold the path of the build folder.")


def compile_launcher(stage, work, name, version):
    details = work / "details.cs"
    details.write_text(
        "using System.Reflection;\n"
        f'[assembly: AssemblyTitle("{name}")]\n[assembly: AssemblyProduct("{name}")]\n'
        f'[assembly: AssemblyVersion("{version}.0")]\n',
        encoding="utf-8",
    )
    compiler = Path(os.environ["SystemRoot"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    subprocess.run(
        [compiler, "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/warnaserror+",
         "/reference:System.Windows.Forms.dll", "/reference:System.Drawing.dll",
         f"/win32icon:{ROOT / 'desktop' / 'icon.ico'}", f"/out:{stage / 'Bubblewright.exe'}",
         str(details), str(ROOT / "desktop" / "Launcher.cs")],
        check=True,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", default="Bubblewright",
                        help="another name installs beside the real app, for trying the installer")
    name = parser.parse_args().name
    check_nothing_is_new()
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    with tempfile.TemporaryDirectory(prefix="bw-") as folder:
        work = Path(folder)
        stage = work / "stage"
        copy_app(build_editor(work / "Frontend"), stage)
        add_editor_licences(work / "Frontend", stage)
        add_python(stage, work)
        check_server(stage, work)
        compile_python(stage)
        compile_launcher(stage, work, name, version)
        subprocess.run([inno_compiler(), "/Qp", f"/DName={name}", f"/DVersion={version}",
                        f"/DStage={stage}", f"/DOutput={OUTPUT}",
                        ROOT / "desktop" / "installer.iss"], check=True)
    file = OUTPUT / f"{name}-Setup.exe"
    print(f"Built {file} ({file.stat().st_size / 1e6:.0f} MB)")


if __name__ == "__main__":
    main()
