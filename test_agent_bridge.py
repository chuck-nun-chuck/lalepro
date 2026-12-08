import copy
import tempfile
import unittest
from pathlib import Path
import agent_bridge as b
import engine


class BridgeTests(unittest.TestCase):
    def setUp(self):
        root = Path(__file__).parent
        self.c = engine.read(root / 'cards.json')
        self.s = engine.read(root / 'settings.json')
        self.p = engine.read(root / 'progress.example.json')
        self.q = b.prepare(self.c, self.s, self.p, '2026-12-08', 5, 'test-agent')
        a, z = self.q['plan']['first_pass']
        self.events = [dict(a, rating='unknown', **{'pass': 1}),
                       dict(z, rating='known', **{'pass': 1}),
                       dict(a, rating='known', **{'pass': 2})]

    def apply(self, p=None, q=None, events=None, s=None):
        return b.candidate(self.c, self.s if s is None else s, self.p if p is None else p,
                           self.q if q is None else q, self.events if events is None else events)

    def test_plan_and_audio(self):
        self.assertEqual(len(self.q['items']), 2)
        self.assertEqual(self.q['plan']['attempt_cap'], 5)
        self.assertEqual(self.s['cards_per_session'], 20)
        self.assertEqual(self.q['items'][0]['speech_locale'], 'es-ES')
        self.assertTrue(self.q['items'][0]['speech_before_reveal'])

    def test_reverse_audio_hidden(self):
        s = dict(self.s, direction='reverse')
        q = b.prepare(self.c, s, self.p, '2026-12-08', 5)
        self.assertFalse(q['items'][0]['speech_before_reveal'])
        self.assertEqual(q['items'][0]['speech_text'], q['items'][0]['back'])

    def test_actual_ratings(self):
        old = copy.deepcopy(self.p)
        p = self.apply()
        self.assertEqual(self.p, old)
        self.assertEqual(p['revision'], 1)
        self.assertEqual(len(p['review_log']), 3)
        self.assertEqual(p['states']['ES-CAFE-001:es-ru']['stage'], 0)
        self.assertEqual(p['states']['ES-CAFE-002:es-ru']['stage'], 1)

    def test_partial(self):
        self.assertEqual(len(self.apply(events=self.events[:1])['review_log']), 1)

    def test_retry_and_conflict(self):
        p = self.apply()
        self.assertEqual(self.apply(p=p), p)
        with self.assertRaises(AssertionError):
            self.apply(p=p, events=self.events[:1])

    def test_stale_snapshot(self):
        p = copy.deepcopy(self.p)
        p['revision'] += 1
        with self.assertRaises(ValueError):
            self.apply(p=p)
        with self.assertRaises(ValueError):
            self.apply(s=dict(self.s, show_examples=False))

    def test_tampered_packet(self):
        q = copy.deepcopy(self.q)
        q['plan']['attempt_cap'] = 100
        with self.assertRaises(ValueError):
            self.apply(q=q)

    def test_empty_and_bad_pass(self):
        for events in ([], [dict(self.events[0], **{'pass': True})]):
            with self.assertRaises(ValueError):
                self.apply(events=events)

    def test_invalid_remedial(self):
        with self.assertRaises(AssertionError):
            self.apply(events=[self.events[2]])

    def test_protected_output(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / 'progress.json'
            with self.assertRaises(ValueError):
                b.write_new(path, {}, [path])
            b.write_new(path, {'revision': 0}, [])
            with self.assertRaises(FileExistsError):
                b.write_new(path, {'revision': 1}, [])
            self.assertEqual(engine.read(path), {'revision': 0})


if __name__ == '__main__':
    unittest.main()
