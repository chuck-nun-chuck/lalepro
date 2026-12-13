"""Offline synthetic recovery drill; no network, accounts or real data."""
import tempfile
import unittest
from pathlib import Path
import backup_v2 as b
from backup_e45 import assess
from test_backup_v2 import source, append, PROFILE

class DisasterRecovery(unittest.TestCase):
    def test_loss_of_source_and_primary_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            original = append(source(), cap=100)
            b.write_private(root/'source.json', b.canon(original))
            b.keygen(root/'primary.key')
            key = b.load_key(root/'primary.key')
            b.write_private(root/'spare.key', key)
            envelope = b.encrypt(b.read_json(root/'source.json'), key, PROFILE)
            b.write_private(root/'backup.json', b.canon(envelope))
            (root/'source.json').unlink()
            (root/'primary.key').unlink()
            del key
            del envelope
            restored = b.restore(b.read_json(root/'backup.json', b.WIRE),
                                 b.load_key(root/'spare.key'), PROFILE, root/'restored')
            self.assertTrue(assess(restored, original, PROFILE)['exact'])
            self.assertEqual(restored['receipts'], original['receipts'])
            self.assertEqual(restored['snapshot'], original['snapshot'])
            self.assertFalse((root/'source.json').exists())
            self.assertFalse((root/'primary.key').exists())
            self.assertEqual((root/'restored'/'restored-source.json').stat().st_mode & 0o777, 0o600)
