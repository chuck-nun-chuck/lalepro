import copy
import json
import tempfile
import unittest
from pathlib import Path
import backup_v044d as b


class BackupTest(unittest.TestCase):
    def setUp(self):
        self.f = b.fixture()
        self.x = dict(schema_version=1, collection=self.f['cards'], settings=self.f['settings'],
                      progress=self.f['progress'], draft=None, pending=None, last=None, archive=[])

    def pending(self, p, sid='synthetic-a', rating='hard'):
        f = self.f
        d = b.draft_for(f, p, sid, '2026-12-09', [])
        e = dict(d['queue'][0], rating=rating)
        t = dict(session_id=sid, date=d['day'], base_revision=p['revision'], events=[e])
        return dict(request=dict(p_collection='DEV-041', p_catalog_version=1, p_settings_revision=0,
                                 p_session=t, p_cap=None),
                    candidate=b.engine.apply(f['cards'], f['settings'], p, t), conflict=None)

    def committed(self, p, sid='synthetic-a', rating='hard'):
        packet = self.pending(p, sid, rating)
        last = dict(request=packet['request'], candidate=packet['candidate'], receipt='applied')
        return dict(self.x, progress=packet['candidate'], last=last)

    def resign(self, backup):
        backup['sha256'] = b.sha(backup['body'])
        return backup

    def test_roundtrip(self):
        x = self.committed(self.x['progress'])
        p = self.pending(x['progress'], 'synthetic-b')
        x['pending'] = p
        a = self.pending(self.x['progress'], 'synthetic-conflict', 'unknown')
        a['conflict'] = dict(kind='conflict', code='40001', message='STALE_REVISION')
        x['archive'] = [a]
        envelope = b.pack(x)
        self.assertTrue(b.equal(x, b.verify(envelope)))
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / 'sandbox'
            b.restore(envelope, out)
            self.assertTrue(b.equal(x, b.read_json(out / 'restored-export.json')))
            self.assertEqual(b.read_json(out / 'restored-backup.json'), envelope)
            before = (out / 'restored-export.json').read_bytes()
            with self.assertRaises(FileExistsError):
                b.restore(envelope, out)
            self.assertEqual(before, (out / 'restored-export.json').read_bytes())

    def test_draft(self):
        d = b.draft_for(self.f, self.x['progress'], 'draft', '2026-12-09', [])
        d = b.draft_for(self.f, self.x['progress'], 'draft', '2026-12-09', [dict(d['queue'][0], rating='hard')])
        x = dict(self.x, draft=d)
        self.assertEqual(b.verify(b.pack(x)), x)
        d['cap'] += 1
        with self.assertRaises(ValueError):
            b.pack(x)

    def test_digest_and_metadata(self):
        e = b.pack(self.x)
        e['body']['created_at'] = '2026-01-01T00:00:00+00:00'
        with self.assertRaisesRegex(ValueError, 'SHA-256'):
            b.verify(e)
        for field, value in [('version', 2), ('environment', 'production'), ('catalog_version', True)]:
            e = b.pack(self.x); e['body'][field] = value
            with self.assertRaises(ValueError):
                b.verify(self.resign(e))

    def test_recomputed_digest_does_not_bypass_replay(self):
        e = b.pack(self.committed(self.x['progress']))
        e['body']['payload']['progress']['states']['DEV-001:es-ru']['stage'] = 7
        with self.assertRaisesRegex(ValueError, 'replay'):
            b.verify(self.resign(e))

    def test_wrong_catalog_settings_and_credentials(self):
        for change in (lambda x: x['collection']['cards'][0].update(text='real'),
                       lambda x: x['settings'].update(revision=1),
                       lambda x: x.update(access_token='synthetic-secret')):
            x = copy.deepcopy(self.x); change(x)
            with self.assertRaises(ValueError):
                b.pack(x)

    def test_pending_archive_and_last_tamper(self):
        for field in ('pending', 'archive', 'last'):
            x = self.committed(self.x['progress'])
            if field == 'pending':
                x[field] = self.pending(x['progress'], 'synthetic-b'); target = x[field]
            elif field == 'archive':
                target = self.pending(self.x['progress'], 'synthetic-c'); target['conflict'] = dict(kind='conflict', message='STALE_REVISION'); x[field] = [target]
            else:
                target = x[field]
            target['candidate']['note'] = 'tampered'
            with self.assertRaises(ValueError):
                b.pack(x)
        p = self.pending(self.x['progress']); p['conflict'] = dict(kind='blocked', message='opaque upstream text')
        with self.assertRaises(ValueError):
            b.pack(dict(self.x, pending=p))

    def test_conflict_pending_and_compare(self):
        a = self.committed(self.x['progress'])
        other = self.committed(self.x['progress'], 'different', 'known')
        self.assertEqual(b.compare(b.pack(self.x), a), 'older')
        self.assertEqual(b.compare(b.pack(a), self.x), 'newer')
        self.assertEqual(b.compare(b.pack(a), a), 'same')
        self.assertEqual(b.compare(b.pack(a), other), 'divergent')
        p = self.pending(self.x['progress']); p['conflict'] = dict(kind='conflict', code='40001', message='STALE_REVISION')
        x = dict(self.x, pending=p)
        self.assertEqual(b.verify(b.pack(x)), x)
        with self.assertRaises(ValueError):
            b.pack(dict(a, pending=p))

    def test_no_overwrite_and_invalid_restore(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); active = root / 'progress.json'; active.write_bytes(b'active')
            e = b.pack(self.x)
            with self.assertRaises(FileExistsError):
                b.exact_write(active, e)
            with self.assertRaises(FileExistsError):
                b.restore(e, root)
            link = root / 'alias'; link.symlink_to(active)
            with self.assertRaises(FileExistsError):
                b.exact_write(link, e)
            self.assertEqual(active.read_bytes(), b'active')
            e['sha256'] = '0' * 64
            with self.assertRaises(ValueError):
                b.restore(e, root / 'bad')
            self.assertFalse((root / 'bad').exists())

    def test_json_duplicate_and_nonfinite(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / 'input.json'
            for raw in ('{"a":1,"a":2}', '{"x":NaN}'):
                p.write_text(raw)
                with self.assertRaises(ValueError):
                    b.read_json(p)


if __name__ == '__main__':
    unittest.main()
