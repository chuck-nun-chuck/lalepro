import copy
import tempfile
import unittest
from pathlib import Path
import backup_v2 as b
from backup_e45 import assess
from test_backup_v2 import source, append, PROFILE, KEY

class RecoveryAssessment(unittest.TestCase):
    def test_exact_and_local_difference(self):
        x = source()
        self.assertTrue(assess(x, x, PROFILE)['exact'])
        y = copy.deepcopy(x)
        y['local'] = dict(draft=None, pending=None, last=None, archive=[])
        r = assess(x, y, PROFILE)
        self.assertEqual(r['relation'], 'same')
        self.assertFalse(r['local_equal'])
        self.assertEqual(r['decision'], 'manual_review_only')

    def test_history_directions(self):
        x = source()
        y = append(copy.deepcopy(x))
        z = append(copy.deepcopy(x), rating='hard')
        for a, c, expected in [(x,y,'older'), (y,x,'newer'), (y,z,'divergent')]:
            r = assess(a,c,PROFILE)
            self.assertEqual(r['relation'],expected)
            self.assertFalse(r['live_write'])
            self.assertEqual(r['decision'],'manual_review_only')

    def test_restore_assess_and_no_overwrite(self):
        x = append(source(), cap=100)
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)/'isolated'
            envelope = b.encrypt(x, KEY, PROFILE)
            restored = b.restore(envelope, KEY, PROFILE, out)
            self.assertTrue(assess(restored,x,PROFILE)['exact'])
            before = (out/'restored-source.json').read_bytes()
            with self.assertRaises(FileExistsError):
                b.restore(envelope, KEY, PROFILE, out)
            self.assertEqual(before,(out/'restored-source.json').read_bytes())

    def test_profile_mismatch(self):
        with self.assertRaises(ValueError):
            assess(source(),source(),'b'*64)
