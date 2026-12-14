"""t12, AC-21 и AC-22: qa/v065-release.py на ZIP личной сборки."""
import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OAUTH = ("oauth-consent.html", "oauth-guards.js", "oauth-consent.js")


def run(*args):
    return subprocess.run(args, cwd=ROOT, capture_output=True, encoding="utf-8", errors="replace")


class ReleaseZipTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        out = Path(self.tmp.name) / "site"
        built = run("node", "personal/learning/build.mjs", str(out), "--personal")
        self.assertEqual(built.returncode, 0, built.stderr)
        self.files = {p.name: p.read_bytes() for p in out.iterdir()}
        self.version = json.loads(self.files["release.json"])["version"]
        self.commit = run("git", "rev-parse", "HEAD").stdout.strip()

    def check(self, files):
        path = Path(self.tmp.name) / "release.zip"
        with zipfile.ZipFile(path, "w") as archive:
            for name, data in files.items():
                archive.writestr(name, data)
        return run(sys.executable, "qa/v065-release.py", str(path), self.commit, self.version)

    def assert_full_release_passes(self):
        result = self.check(self.files)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_ac21_personal_release_accepted(self):
        report = self.assert_full_release_passes()
        self.assertEqual(report["files"], 16)
        self.assertEqual(report["worker_assets"], 9)

    def test_ac22_release_without_consent_script_rejected(self):
        self.assert_full_release_passes()
        files = dict(self.files)
        del files["oauth-consent.js"]
        self.assertNotEqual(self.check(files).returncode, 0)

    def test_ac22_old_13_file_release_rejected(self):
        self.assert_full_release_passes()
        # Внутренне согласованный релиз прежнего состава: отличается только набор файлов.
        old = {n: d for n, d in self.files.items() if n not in OAUTH}
        release = json.loads(old["release.json"])
        for name in OAUTH:
            del release["assets_sha256"][name]
        old["release.json"] = (json.dumps(release, indent=2) + "\n").encode()
        old["SHA256SUMS"] = "".join(
            f"{hashlib.sha256(old[n]).hexdigest()}  {n}\n" for n in sorted(old) if n != "SHA256SUMS"
        ).encode()
        self.assertEqual(len(old), 13)
        self.assertNotEqual(self.check(old).returncode, 0)


if __name__ == "__main__":
    unittest.main()
