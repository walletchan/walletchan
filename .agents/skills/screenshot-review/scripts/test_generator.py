"""Run with python3 scripts/test_generator.py from the skill directory."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SKILL = Path(__file__).resolve().parents[1]
EXAMPLE = SKILL / "examples/example-manifest.json"


class GeneratorTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.out = root / "report.html"
        self.manifest = root / "manifest.json"
        example = json.loads(EXAMPLE.read_text(encoding="utf-8"))
        source = example["sections"][0]["scenarios"][0]["shots"][0]["path"]
        self.png = root / "test.png"
        self.png.write_bytes((EXAMPLE.parent / source).read_bytes())
        self.row = {"id": "one", "title": "A & B", "shots": [{"path": "test.png"}]}
        self.doc = {"title": "</script><b>Review", "sections": [{"title": "UI", "scenarios": [self.row]}]}

    def build(self, *args, error=None):
        self.manifest.write_text(json.dumps(self.doc), encoding="utf-8")
        proc = subprocess.run([sys.executable, SKILL / "scripts/generate-report.py",
                               self.manifest, self.out, *args], capture_output=True, text=True)
        if error:
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn(error, proc.stderr)
        else:
            self.assertEqual(proc.returncode, 0, proc.stderr)
            return self.out.read_text(encoding="utf-8")

    def test_portable_deterministic_comparison(self):
        self.png.with_name("copy.png").write_bytes(self.png.read_bytes())
        self.row["shots"][0]["side"] = "before"
        self.row["shots"].append({"path": "copy.png", "side": "after"})
        html = self.build()
        self.assertEqual(html, self.build("--replace"))
        self.assertEqual(html.count("data:image/png;base64,"), 1)
        self.assertNotIn("test.png", html)
        self.assertNotIn(self.doc["title"], html)
        self.assertIn('"mode":"comparison"', html)

    def test_assets(self):
        self.png.write_bytes(self.png.read_bytes()[:-30])
        self.build(error="invalid or unsupported image")
        self.png.unlink()
        self.build(error="missing screenshot")
        self.assertFalse(self.out.exists())

    def test_validation(self):
        self.row["links"] = ["missing"]
        self.build(error="unknown links")
        self.row.pop("links")
        self.row["shots"][0]["side"] = "after"
        self.build(error="one before and one after")

    def test_no_clobber(self):
        self.out.write_text("unrelated", encoding="utf-8")
        self.build(error="output exists")
        self.build("--replace", error="unrelated")
        self.assertEqual(self.out.read_text(encoding="utf-8"), "unrelated")


if __name__ == "__main__":
    unittest.main()
