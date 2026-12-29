"""Build the app for the Mac or Linux computer this runs on, with its own Python, into dist.

macOS: Bubblewright-Mac-Apple-Silicon.dmg or Bubblewright-Mac-Intel.dmg. Needs Xcode's command line
tools. Linux: Bubblewright-Linux-x86_64.AppImage or Bubblewright-Linux-aarch64.AppImage.
Both need Git and Node.js. .github/workflows/packages.yml builds all four on GitHub.
"""

import argparse
import os
import platform
import plistlib
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from build_app import (
    MAC, OUTPUT, PYTHON, ROOT, add_editor_licences, add_python, build_editor, check_nothing_is_new,
    check_server, compile_python, copy_app, download, version,
)

DESKTOP = ROOT / "desktop"
# What the packages need: onnxruntime for Apple chips, OpenCV for Intel.
OLDEST_MACOS = "14.0"

APPIMAGE = "https://github.com/AppImage/"
APPIMAGE_TOOLS = {
    "x86_64": (
        (APPIMAGE + "appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage",
         "ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0"),
        (APPIMAGE + "type2-runtime/releases/download/20251108/runtime-x86_64",
         "2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d"),
    ),
    "aarch64": (
        (APPIMAGE + "appimagetool/releases/download/1.9.1/appimagetool-aarch64.AppImage",
         "f0837e7448a0c1e4e650a93bb3e85802546e60654ef287576f46c71c126a9158"),
        (APPIMAGE + "type2-runtime/releases/download/20251108/runtime-aarch64",
         "00cbdfcf917cc6c0ff6d3347d59e0ca1f7f45a6df1a428a0d6d8a78664d87444"),
    ),
}

APP_RUN = """#!/bin/sh
here="$(dirname "$(readlink -f "$0")")"
exec "$here/app/python/bin/python3" -I "$here/app/launcher.py" "$@"
"""


def add_launcher(stage, name):
    shutil.copyfile(DESKTOP / "launcher.py", stage / "launcher.py")
    (stage / "name.txt").write_text(name + "\n", encoding="utf-8")


def compile_mac_launcher(app, name, work):
    python = next((work / "pythons").glob(f"cpython-{PYTHON}-*"))
    program = app / "Contents" / "MacOS" / name
    program.parent.mkdir()
    library = app / "Contents" / "Resources" / "python" / "lib" / "libpython3.12.dylib"
    # uv writes the build folder into it. The app looks next to itself instead.
    subprocess.run(["install_name_tool", "-id", "@rpath/libpython3.12.dylib", library], check=True)
    subprocess.run(
        ["cc", "-O2", "-Wall", "-Werror", f"-mmacosx-version-min={OLDEST_MACOS}",
         f"-I{python / 'include' / 'python3.12'}", DESKTOP / "launcher.c", library,
         "-Wl,-rpath,@executable_path/../Resources/python/lib", "-o", program],
        check=True,
    )


def sign(app):
    """Without a paid Apple account, this only proves that nothing is damaged.

    Macs with an Apple chip run nothing without it. macOS still asks before the first start.
    """
    programs = [f for f in app.rglob("*") if f.is_file() and not f.is_symlink() and is_program(f)]
    for start in range(0, len(programs), 100):
        subprocess.run(["codesign", "--force", "--sign", "-", *programs[start:start + 100]],
                       check=True, stderr=subprocess.DEVNULL)
    subprocess.run(["codesign", "--force", "--sign", "-", app], check=True)
    subprocess.run(["codesign", "--verify", "--strict", app], check=True)


def is_program(file):
    with open(file, "rb") as content:
        return content.read(4) in (b"\xcf\xfa\xed\xfe", b"\xca\xfe\xba\xbe")


def pack_mac(stage, work, name):
    disk = work / "disk"
    app = disk / f"{name}.app"
    resources = app / "Contents" / "Resources"
    resources.parent.mkdir(parents=True)
    stage.rename(resources)
    shutil.copyfile(DESKTOP / "icon.icns", resources / "icon.icns")
    with open(app / "Contents" / "Info.plist", "wb") as details:
        plistlib.dump({
            "CFBundleName": name,
            "CFBundleDisplayName": name,
            "CFBundleExecutable": name,
            "CFBundleIdentifier": "io.github.hackermen0." + name.replace(" ", "-"),
            "CFBundleIconFile": "icon",
            "CFBundlePackageType": "APPL",
            "CFBundleShortVersionString": version(),
            "CFBundleVersion": version(),
            "LSApplicationCategoryType": "public.app-category.graphics-design",
            "LSMinimumSystemVersion": OLDEST_MACOS,
            "NSHighResolutionCapable": True,
        }, details)
    compile_mac_launcher(app, name, work)
    sign(app)
    os.symlink("/Applications", disk / "Applications")

    chip = "Apple-Silicon" if platform.machine() == "arm64" else "Intel"
    file = OUTPUT / f"{name.replace(' ', '-')}-Mac-{chip}.dmg"
    command = ["hdiutil", "create", "-volname", name, "-srcfolder", disk, "-fs", "HFS+",
               "-format", "UDZO", "-ov", file]
    for attempt in range(3):
        if subprocess.run(command).returncode == 0:
            return file
        time.sleep(5)  # it is sometimes busy, for no reason of ours
    raise RuntimeError("The disk image could not be made.")


def pack_linux(stage, work, name):
    folder = work / "AppDir"
    folder.mkdir()
    shutil.copyfile(DESKTOP / "icon.png", stage / "icon.png")
    stage.rename(folder / "app")
    run = folder / "AppRun"
    run.write_text(APP_RUN, encoding="utf-8")
    run.chmod(0o755)
    shutil.copyfile(DESKTOP / "icon.png", folder / "bubblewright.png")
    (folder / "bubblewright.desktop").write_text(
        f"[Desktop Entry]\nType=Application\nName={name}\n"
        "Comment=Translate, clean and letter manga pages\nExec=AppRun\nIcon=bubblewright\n"
        # Tk makes the first letter of a window's class a capital one
        f"Categories=Graphics;\nStartupWMClass={name[0].upper() + name[1:]}\n",
        encoding="utf-8",
    )
    machine = platform.machine()
    tool, runtime = (download(*file) for file in APPIMAGE_TOOLS[machine])
    tool.chmod(0o755)
    file = OUTPUT / f"{name.replace(' ', '-')}-Linux-{machine}.AppImage"
    subprocess.run([tool, "--appimage-extract-and-run", "--no-appstream", "--runtime-file", runtime,
                    folder, file], check=True, env=dict(os.environ, ARCH=machine))
    return file


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", default="Bubblewright",
                        help="another name keeps its data apart from the real app's")
    name = parser.parse_args().name
    check_nothing_is_new()
    OUTPUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="bw-") as folder:
        work = Path(folder).resolve()
        stage = work / "stage"
        copy_app(build_editor(work / "Frontend"), stage)
        add_editor_licences(work / "Frontend", stage)
        add_launcher(stage, name)
        add_python(stage, work)
        check_server(stage, work)
        compile_python(stage)
        file = (pack_mac if MAC else pack_linux)(stage, work, name)
    print(f"Built {file} ({file.stat().st_size / 1e6:.0f} MB)")


if __name__ == "__main__":
    main()
