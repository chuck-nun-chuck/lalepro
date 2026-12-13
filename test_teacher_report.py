import copy
import json
from pathlib import Path
import tempfile
import unittest
import engine
import learning_backup as io
import learning_history_backup as history
import teacher_report as teacher

OWNER="00000000-0000-4000-8000-000000000001"
OTHER="00000000-0000-4000-8000-000000000002"
COL="ES-CAFE-A1"
DAY="2026-12-10"

def fixture(personal=False, empty=False):
    cards=engine.read(history.CATALOG)
    settings=engine.read(history.ROOT/"settings.json")
    p=dict(schema_version=1,revision=0,collection_id=COL,states={},review_log=[],sessions=[],
           note="Personal learning" if personal else "Synthetic learning QA only")
    receipts, ledger=[],[]
    def apply(day, ratings):
        nonlocal p
        i=p["revision"]
        sid="synthetic-"+str(i)
        tasks=engine.plan(cards,settings,p,day,sid)["first_pass"]
        e=[dict(tasks[0],rating=ratings[0],**{"pass":1})]
        if len(ratings)>1:
            e.append(dict(tasks[0],rating=ratings[1],**{"pass":2}))
        session=dict(session_id=sid,date=day,base_revision=i,events=e)
        p=engine.apply(cards,settings,p,session)
        receipts.append(dict(owner_id=OWNER,collection_id=COL,session_id=sid,revision=i+1,
                             request=dict(session=session,catalog_version=2,settings_revision=0,temporary_attempt_cap=None),
                             summary=p["sessions"][-1],committed_at=day+"T20:00:00+01:00"))
        for j,event in enumerate(e,1):
            ledger.append(dict(event,owner_id=OWNER,collection_id=COL,session_id=sid,ordinal=j,review_date=day))
    if not empty:
        apply("2026-12-09",["unknown","known"])
        apply(DAY,["known"])
    source=dict(format="lalepro-learning-json",version=1,collection_id=COL,catalog_version=2,owner_id=OWNER,
                settings_history=[dict(owner_id=OWNER,collection_id=COL,settings_revision=0,document=settings)],
                receipts=receipts,events=ledger,progress=p,current_settings=settings)
    payload=dict(catalog_sha256=io.digest(cards),source=source)
    return dict(payload=payload,sha256=io.digest(payload))

class TeacherTests(unittest.TestCase):
    def test_empty(self):
        r=teacher.analyze_archive(fixture(empty=True),OWNER,DAY)
        self.assertEqual(r["sessions"],0)
        self.assertIsNone(r["recent_first_pass"]["known_percent"])
        self.assertIsNone(r["later_day_recall"]["known_percent"])
        self.assertEqual(r["advice"],"insufficient_sample")
        self.assertEqual(r["difficult"],[])
    def test_real_engine_replay(self):
        a=fixture()
        before=copy.deepcopy(a)
        r=teacher.analyze_archive(a,OWNER,DAY)
        self.assertEqual(a,before)
        self.assertEqual(r["source_revision"],2)
        self.assertEqual(r["recent_first_pass"]["sample"],2)
        self.assertEqual(r["recent_first_pass"]["known_percent"],50)
        self.assertEqual(r["later_day_recall"]["sample"],1)
        self.assertEqual(r["later_day_recall"]["known_percent"],100)
        self.assertEqual(r["later_day_after_difficulty"]["known"],1)
        self.assertEqual(r["advice"],"insufficient_sample")
        self.assertNotIn(OWNER,json.dumps(r))
        self.assertNotIn("synthetic-",json.dumps(r))
        self.assertEqual(r["difficult"],[])
        s=a["payload"]["source"]
        p=engine.plan(engine.read(history.CATALOG),s["current_settings"],s["progress"],DAY,"expected")
        self.assertEqual([(x["card_id"],x["direction"]) for x in p["first_pass"]],
                         [(x["card_id"],x["direction"]) for x in r["next_lesson"]["first_pass"]])
    def test_reject_wrong_mode_owner_future_tamper(self):
        a=fixture(personal=True)
        self.assertEqual(teacher.analyze_archive(a,OWNER,DAY,True)["source_revision"],2)
        for owner,day,personal in [(OTHER,DAY,True),(OWNER,DAY,False),(OWNER,"2026-12-09",True)]:
            with self.assertRaises(engine.ContractError):
                teacher.analyze_archive(a,owner,day,personal)
        a["payload"]["source"]["events"].pop()
        a["sha256"]=io.digest(a["payload"])
        with self.assertRaises(engine.ContractError):
            teacher.analyze_archive(a,OWNER,DAY,True)
    def test_cli_no_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            inp,out=Path(d)/"input.json",Path(d)/"report.json"
            inp.write_text(json.dumps(fixture()),encoding="utf-8")
            args=["--input",str(inp),"--owner",OWNER,"--day",DAY,"--output",str(out)]
            self.assertEqual(teacher.main(args),0)
            original=out.read_bytes()
            self.assertEqual(teacher.main(args),1)
            self.assertEqual(out.read_bytes(),original)

if __name__=="__main__":
    unittest.main()
