import tempfile
import unittest
from pathlib import Path
from cryptography.exceptions import InvalidTag
import backup_v2 as b
import rotate_backup_v2 as r
from test_backup_v2 import source, append, PROFILE


class Rotation(unittest.TestCase):
    def test_roundtrip(self):
        x = append(source(), cap=100)
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp); a = d/'old.lpkey'; z = d/'new.lpkey'
            b.keygen(a); b.keygen(z)
            old, new = b.load_key(a), b.load_key(z)
            original = d/'original.lpbackup.json'
            envelope = b.encrypt(x, old, PROFILE)
            b.write_private(original, b.canon(envelope) + b'\n')
            before = [p.read_bytes() for p in (a, z, original)]
            target = d/'rotated.lpbackup.json'
            self.assertEqual(r.rotate(envelope, old, new, PROFILE, target)['ratings'], 12)
            updated = b.read_json(target, b.WIRE)
            self.assertEqual(b.decrypt(updated, new, PROFILE), x)
            with self.assertRaises(InvalidTag): b.decrypt(updated, old, PROFILE)
            self.assertNotEqual(updated['header']['backup_id'], envelope['header']['backup_id'])
            self.assertNotEqual(updated['header']['nonce'], envelope['header']['nonce'])
            self.assertEqual([p.read_bytes() for p in (a, z, original)], before)
            self.assertEqual(target.stat().st_mode & 0o777, 0o600)

    def test_refusals(self):
        x = source(); old = b'\x11'*32; new = b'\x22'*32
        envelope = b.encrypt(x, old, PROFILE)
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp); target = d/'new.json'
            with self.assertRaises(ValueError): r.rotate(envelope, old, old, PROFILE, target)
            with self.assertRaises(InvalidTag): r.rotate(envelope, new, old, PROFILE, target)
            with self.assertRaises(ValueError): r.rotate(envelope, old, new, 'b'*64, target)
            self.assertFalse(target.exists())
            target.write_bytes(b'preserve')
            with self.assertRaises(FileExistsError): r.rotate(envelope, old, new, PROFILE, target)
            link = d/'link'; link.symlink_to(target)
            with self.assertRaises(FileExistsError): r.rotate(envelope, old, new, PROFILE, link)
            self.assertEqual(target.read_bytes(), b'preserve')


if __name__ == '__main__': unittest.main()
