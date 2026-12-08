"""Offline regression for DEV-only adapter; no network, credentials or live IDs."""
import copy
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import agent_supabase as adapter
import engine

ANCHOR = '00000000-0000-4000-8000-000000000002'
SID = '00000000-0000-4000-8000-000000000003'
SUFFIX = '00000001'


def event(i, rating, attempt=1, direction='es-ru'):
    return dict(card_id=f'DEV-{i:03}', direction=direction,
                rating=rating, **{'pass': attempt})


def fixture():
    f = json.loads((Path(__file__).parent / 'v041_fixture.json').read_text(encoding='utf-8'))
    c, s, p = (f[k] for k in ('cards', 'settings', 'progress'))
    a = dict(session_id='00000000-0000-4000-8000-000000000001', date='2026-12-08', base_revision=0,
             events=[event(1,'hard'),event(2,'unknown'),event(3,'known'),event(4,'known'),event(5,'known'),event(6,'unknown'),event(1,'known',2),event(2,'hard',2),event(6,'known',2)])
    b = dict(session_id=ANCHOR,date='2026-12-08',base_revision=1,
             events=[event(7,'hard'),event(8,'known'),event(9,'unknown'),event(10,'known'),event(11,'known')])
    p = engine.apply(c,s,engine.apply(c,s,p,a),b)
    return dict(cards=c,settings=s,progress=p,catalog_version=1)


class AgentSync(unittest.TestCase):
    def setUp(self):
        self.snap = fixture()
        with patch('engine.uuid.uuid4', return_value=UUID(SID)):
            self.bundle = adapter.prepare(self.snap,ANCHOR,SUFFIX,'2026-12-08',10)
        self.events = [event(12,'hard'),event(3,'known',direction='ru-es'),event(12,'known',2)]

    def test_plan_and_reverse_voice(self):
        self.assertEqual(self.bundle['packet']['plan']['base_revision'],2)
        self.assertEqual([(i['card_id'],i['direction'],i['speech_before_reveal']) for i in self.bundle['packet']['items']], [('DEV-012','es-ru',True),('DEV-003','ru-es',False)])

    def test_candidate_and_retry(self):
        before=copy.deepcopy(self.snap)
        req,p=adapter.request(self.snap,self.bundle,self.events,SUFFIX)
        self.assertEqual(req['p_session']['session_id'],SID)
        self.assertEqual(req['p_cap'],10)
        self.assertEqual(p['revision'],3)
        self.assertEqual(len(p['sessions']),3)
        self.assertEqual(len(p['review_log']),17)
        self.assertEqual(p['states']['DEV-012:es-ru']['stage'],0)
        self.assertEqual(p['states']['DEV-003:ru-es']['stage'],1)
        self.assertEqual(p['states']['DEV-003:ru-es']['due'],'2026-12-09')
        s=dict(self.snap['settings'],cards_per_session=10)
        self.assertEqual(engine.apply(self.snap['cards'],s,p,req['p_session']),p)
        self.assertEqual(self.snap,before)

    def test_confirmation(self):
        with self.assertRaises(ValueError):
            adapter.request(self.snap,self.bundle,self.events,'00000002')

    def test_missing_anchor(self):
        with self.assertRaises(ValueError):
            adapter.prepare(self.snap,SID,SUFFIX,'2026-12-08')

    def test_other_collection(self):
        self.snap['cards']['collection_id']='PROD'
        with self.assertRaises(ValueError):
            adapter.prepare(self.snap,ANCHOR,SUFFIX,'2026-12-08')

    def test_invalid_selector(self):
        with self.assertRaises(ValueError):
            adapter.prepare(self.snap,ANCHOR,"a' OR 1=1",'2026-12-08')

    def test_changed_snapshot(self):
        self.snap['settings']['revision']=1
        with self.assertRaises(ValueError):
            adapter.request(self.snap,self.bundle,self.events,SUFFIX)

    def test_tampered_packet(self):
        self.bundle['packet']['items'][0]['front']='modified'
        with self.assertRaises(ValueError):
            adapter.request(self.snap,self.bundle,self.events,SUFFIX)

    def test_invalid_events(self):
        for bad in ([],[event(2,'known')],[event(12,'known',2)],[event(12,'known'),event(12,'known',2)]):
            with self.subTest(bad=bad), self.assertRaises((ValueError,AssertionError)):
                adapter.request(self.snap,self.bundle,bad,SUFFIX)

    def test_sql_contract(self):
        req,p=adapter.request(self.snap,self.bundle,self.events,SUFFIX)
        sql=adapter.sql_for_commit(self.bundle,req,p)
        self.assertTrue(sql.startswith('begin;'))
        self.assertTrue(sql.endswith('commit;'))
        self.assertIn('set local role authenticated;',sql)
        self.assertIn('public.lp_commit_session',sql)
        self.assertIn(adapter.pg_digest(p),sql)
        self.assertIn('CANDIDATE_MISMATCH',sql)
        self.assertIn('DEV_PROFILE_NOT_UNIQUE',sql)
        self.assertNotIn('update public.lp_learning',sql.lower())
        self.bundle['project_id']='not-dev'
        with self.assertRaises(ValueError):
            adapter.sql_for_commit(self.bundle,req,p)


if __name__ == '__main__':
    unittest.main(verbosity=2)
