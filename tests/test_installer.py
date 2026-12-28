"""Check what the Windows installer would include, without installing anything."""
import runpy
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
payload = runpy.run_path(str(ROOT / "desktop/build_windows.py"))["payload"]


class InstallerTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.editor = Path(folder.name) / "editor"
        self.editor.mkdir()
        self.output = Path(folder.name) / "app.zip"
        for name in ("index.html", "editor.html", "series.html"):
            (self.editor / name).write_text("Test")

    def test_only_runtime_files(self):
        payload(self.editor, self.output)
        with zipfile.ZipFile(self.output) as archive:
            names = set(archive.namelist())
        self.assertTrue({
            "Backend/Server/main.py", "Backend/Server/desktop.py", "Backend/download_models.py",
            "Backend/ocr/reader.py", "Backend/translation/settings.py", "requirements.lock",
            "LICENSE", "THIRD_PARTY_NOTICES.md", "editor/index.html",
        } <= names)
        self.assertEqual({n for n in names if n.endswith(".onnx")},
                         {"Backend/characters/looks.onnx", "Backend/characters/page.onnx"})
        for name in names:
            self.assertFalse(set(Path(name).parts) & {
                ".env", "workspaces", "models", "translation.json", "node_modules", "__pycache__"
            })
            self.assertFalse(name.endswith((".bin", ".pt", ".pth")))

    def test_rejects_unexpected_files(self):
        (self.editor / "unexpected.txt").write_text("Do not package")
        with self.assertRaisesRegex(RuntimeError, "Unexpected editor file"):
            payload(self.editor, self.output)

    def test_rejects_development_backend(self):
        (self.editor / "_app").mkdir()
        (self.editor / "_app/config.js").write_text("http://127.0.0.1:8000")
        with self.assertRaisesRegex(RuntimeError, "VITE_BACKEND_URL"):
            payload(self.editor, self.output)
