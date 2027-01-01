"""Build dist/Bubblewright-Setup.exe, which installs the app with its own Python.

Needs Windows x64, Git, Node.js and the .NET Framework that comes with Windows. The other tools are
downloaded into dist/build-tools and checked against their hashes.
"""

import argparse
import os
import subprocess
import tempfile
from pathlib import Path

from build_app import (
    OUTPUT, ROOT, TOOLS, add_editor_licences, add_python, build_editor, check_nothing_is_new,
    check_server, compile_python, copy_app, download, version,
)

INNO_SETUP = (
    "https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe",
    "a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c",
)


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


def compile_launcher(stage, work, name):
    details = work / "details.cs"
    details.write_text(
        "using System.Reflection;\n"
        f'[assembly: AssemblyTitle("{name}")]\n[assembly: AssemblyProduct("{name}")]\n'
        f'[assembly: AssemblyVersion("{version()}.0")]\n',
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
    with tempfile.TemporaryDirectory(prefix="bw-") as folder:
        work = Path(folder).resolve()
        stage = work / "stage"
        copy_app(build_editor(work / "Frontend"), stage)
        add_editor_licences(work / "Frontend", stage)
        add_python(stage, work)
        check_server(stage, work)
        compile_python(stage)
        compile_launcher(stage, work, name)
        subprocess.run([inno_compiler(), "/Qp", f"/DName={name}", f"/DVersion={version()}",
                        f"/DStage={stage}", f"/DOutput={OUTPUT}",
                        ROOT / "desktop" / "installer.iss"], check=True)
    file = OUTPUT / f"{name}-Setup.exe"
    print(f"Built {file} ({file.stat().st_size / 1e6:.0f} MB)")


if __name__ == "__main__":
    main()
