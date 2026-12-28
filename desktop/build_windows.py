"""Build the per-user Windows installer from a clean, tracked frontend and runtime files."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "dist" / "Bubblewright-Setup.exe"


def tracked(folder):
    paths = subprocess.check_output(["git", "ls-files", "-z", folder], cwd=ROOT)
    return [Path(p.decode()) for p in paths.split(b"\0") if p]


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
    # Both halves run on one loopback origin. Never use the developer's port.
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


def payload(editor, archive):
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as package:
        for file in backend_files():
            package.write(ROOT / file, file)
        for name in ("desktop/requirements.lock", "LICENSE", "THIRD_PARTY_NOTICES.md"):
            package.write(ROOT / name, Path(name).name)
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
            package.write(source, Path("editor") / file)
        for item in ("editor/index.html", "editor/series.html", "editor/editor.html",
                     "Backend/Server/desktop.py", "Backend/download_models.py"):
            package.getinfo(item)


def compile_installer(editor, folder):
    archive = folder / "app.zip"
    payload(editor, archive)
    compiler = Path(os.environ["SystemRoot"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    OUTPUT.parent.mkdir(exist_ok=True)
    subprocess.run([str(compiler), "/nologo", "/target:winexe", "/platform:x64", "/optimize+",
                    "/reference:System.IO.Compression.dll", "/reference:System.IO.Compression.FileSystem.dll",
                    "/reference:System.Windows.Forms.dll", "/reference:System.Drawing.dll",
                    "/resource:app.zip,Bubblewright.zip", "/out:" + str(OUTPUT),
                    str(ROOT / "desktop/Windows.cs")], cwd=folder, check=True)
    print(f"Built {OUTPUT} ({OUTPUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="bw-") as work:
        folder = Path(work)
        compile_installer(build_editor(folder / "Frontend"), folder)
