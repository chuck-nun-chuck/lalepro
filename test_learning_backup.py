import copy
import json
from pathlib import Path
import tempfile
import unittest
import engine
import learning_backup as b

ROOT = Path(__file__).resolve().parent


class LocalBackupTests(unittest.TestCase):
    def setUp(self):
        self.cards = engine.read(ROOT / "cards.json")
        self.settings = engine.read(ROOT / "settings.json")
        self.empty = engine.read(ROOT / "progress.example.json")
        plan = engine.plan(self.cards, self.settings, self.empty, "2026-12-09", "v050-test")
        e = dict(plan["first_pass"][0], rating="hard", **{"pass": 1})
        self.session = dict(session_id="v050-test", date="2026-12-09",
                            base_revision=0, events=[e])
        self.progress = engine.apply(self.cards, self.settings, self.empty, self.session)

    def test_roundtrip_exact_and_retry(self):
        for p in (self.empty, self.progress):
            a = b.pack(self.cards, self.settings, p)
            r = b.verify(a, self.cards, self.settings)
            self.assertTrue(engine.same(p, r))
        self.assertTrue(engine.same(r, engine.apply(self.cards, self.settings, r, self.session)))
        self.assertEqual(r["revision"], 1)

    def test_accepted_catalog_v2(self):
        cards = engine.read(ROOT / "content/accepted/f4-v2/catalog_candidate_v2.json")
        self.assertEqual(len(cards["cards"]), 600)
        self.assertEqual(cards["cards"][:50], self.cards["cards"])
        a = b.pack(cards, self.settings, self.progress)
        self.assertEqual(b.verify(a, cards, self.settings), self.progress)
        with self.assertRaises(engine.ContractError):
            b.verify(a, self.cards, self.settings)

    def test_tamper_and_invalid_ledger_even_with_new_checksum(self):
        a = b.pack(self.cards, self.settings, copy.deepcopy(self.progress))
        a["payload"]["progress"]["revision"] = 9
        with self.assertRaises(engine.ContractError):
            b.verify(a, self.cards, self.settings)
        a["sha256"] = b.digest(a["payload"])
        with self.assertRaises(engine.ContractError):
            b.verify(a, self.cards, self.settings)

    def test_settings_binding(self):
        a = b.pack(self.cards, self.settings, self.progress)
        changed = dict(self.settings, cards_per_session=5)
        with self.assertRaises(engine.ContractError):
            b.verify(a, self.cards, changed)

    def test_cli_no_overwrite_and_reject_duplicate_keys(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            source, backup, restored = (root / n for n in ("source.json", "backup.json", "restored.json"))
            source.write_text(json.dumps(self.progress), encoding="utf-8")
            original = source.read_bytes()
            base = ["--cards", str(ROOT / "cards.json"), "--settings", str(ROOT / "settings.json")]
            def run(command, src, dest=None):
                args = [command, *base, "--input", str(src)]
                return b.main(args + (["--output", str(dest)] if dest is not None else []))
            self.assertEqual(run("pack", source, backup), 0)
            self.assertEqual(run("verify", backup), 0)
            self.assertEqual(run("restore", backup, restored), 0)
            self.assertEqual(b.read(restored), self.progress)
            self.assertEqual(run("restore", backup, source), 1)
            self.assertEqual(source.read_bytes(), original)
            self.assertEqual(run("pack", source, backup), 1)
            bad = root / "bad.json"
            bad.write_text('{"payload":{},"payload":{},"sha256":""}', encoding="utf-8")
            absent = root / "absent.json"
            self.assertEqual(run("restore", bad, absent), 1)
            self.assertFalse(absent.exists())


if __name__ == "__main__":
    unittest.main()
