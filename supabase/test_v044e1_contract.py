"""Synthetic shared matrix, also valid under python -O (unittest checks)."""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine

HERE = Path(__file__).parent
F = engine.read(HERE / 'v041_fixture.json')
CASES = engine.read(HERE / 'v044e1_cases.json')


def request(case):
    s = copy.deepcopy(F['session1'])
    for path, value in case['patch']:
        parts = path.split('.')
        x = s
        for k in parts[:-1]:
            x = x[int(k)] if isinstance(x, list) else x[k]
        x[parts[-1]] = value
    if case.get('reorder'):
        s = dict(reversed(list(s.items())))
        s['events'] = [dict(reversed(list(e.items()))) for e in s['events']]
    return s


class Contract(unittest.TestCase):
    def test_matrix(self):
        c,s,p = (F[k] for k in ('cards','settings','progress'))
        first = engine.apply(c,s,p,F['session1'])
        for case in CASES:
            with self.subTest(case=case['name']):
                before = copy.deepcopy([p,first])
                if case['ok']:
                    self.assertEqual(engine.apply(c,s,[p,first][case['base']],request(case)), first)
                else:
                    with self.assertRaises((ValueError,TypeError,OverflowError)):
                        engine.apply(c,s,[p,first][case['base']],request(case))
                self.assertEqual([p,first],before)

    def test_history(self):
        c,s,p = (F[k] for k in ('cards','settings','progress'))
        p = engine.apply(c,s,p,F['session1'])
        for path,value in [('stage',7),('due','2027-01-01'),('reviews',2),('lapses',1),('last_rating','unknown')]:
            q=copy.deepcopy(p);q['states']['DEV-001:es-ru'][path]=value
            with self.subTest(field=path),self.assertRaises(ValueError):
                engine.validate(c,s,q)
        q=copy.deepcopy(p);q['review_log'][0]['rating']='hard'
        with self.assertRaises(ValueError): engine.validate(c,s,q)
        q=copy.deepcopy(p);q['sessions'][0]['first_pass_counts']['known']=999
        with self.assertRaises(ValueError): engine.validate(c,s,q)

    def test_files(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'candidate.json';engine.write_new(p,{'x':1})
            with self.assertRaises(FileExistsError): engine.write_new(p,{'x':2})
            link=Path(d)/'alias';link.symlink_to(p)
            with self.assertRaises(ValueError): engine.write_new(link,{},[p])
            with self.assertRaises(FileExistsError): engine.write_new(link,{})
            self.assertEqual(engine.read(p),{'x':1})
            malformed=Path(d)/'bad.json';malformed.write_text('{"x":1,"x":2}')
            with self.assertRaises(ValueError): engine.read(malformed)

if __name__=='__main__': unittest.main()
