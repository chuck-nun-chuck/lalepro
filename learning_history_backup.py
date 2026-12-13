#!/usr/bin/env python3
"""Independent offline verifier/restore of the v0.5 browser JSON export.
No network, no live import. Only restore to a new private file.
"""
import argparse
from datetime import datetime
import hashlib
from pathlib import Path
import sys
import uuid
from zoneinfo import ZoneInfo
import engine
import learning_backup as io

ROOT=Path(__file__).resolve().parent
CATALOG=ROOT/"content/accepted/f4-v2/catalog_candidate_v2.json"
FIELDS="level topic_ids cards_per_session new_cards_percent direction show_examples adaptive_load".split()

def check_settings(cards,base,s,i):
    engine.require(type(s) is dict and type(s.get("revision")) is int and s["revision"]==i,"Wrong settings revision")
    expected={**base,**{k:s[k] for k in FIELDS},"revision":i}
    engine.require(engine.same(s,expected),"Immutable settings differ")
    engine.require(s["level"] in ("A1","A2") and s["direction"] in ("forward","reverse","mixed"),"Invalid filters")
    engine.require(engine.integer(s["cards_per_session"],5,100) and engine.integer(s["new_cards_percent"],0,100) and type(s["show_examples"]) is bool and type(s["adaptive_load"]) is bool,"Invalid workload")
    topics=s["topic_ids"]
    engine.require(type(topics) is list and bool(topics) and all(type(t) is str for t in topics) and len(topics)==len(set(topics)) and set(topics)<={t["id"] for t in cards["topics"]},"Invalid topics")
    engine.require(any(c["level"]==s["level"] and set(c["topics"])&set(topics) for c in cards["cards"]),"Empty selection")

def verify(archive,owner,personal=False):
    engine.require(str(uuid.UUID(owner))==owner,"Expected owner UUID")
    engine.require(hashlib.sha256(CATALOG.read_bytes()).hexdigest()=="07f377279698bba18342b2fe029924c72110cafd836ab16965bcac59a00697bd","Unaccepted catalog")
    cards,base=engine.read(CATALOG),engine.read(ROOT/"settings.json")
    engine.fields(archive,"payload sha256")
    payload=archive["payload"];engine.fields(payload,"catalog_sha256 source")
    engine.require(archive["sha256"]==io.digest(payload) and payload["catalog_sha256"]==io.digest(cards),"Wrong checksum or catalog")
    s=payload["source"]
    engine.fields(s,"format version collection_id catalog_version owner_id settings_history receipts events progress current_settings")
    engine.require(s["format"]=="lalepro-learning-json" and engine.same(s["version"],1) and s["collection_id"]=="ES-CAFE-A1" and engine.same(s["catalog_version"],2) and s["owner_id"]==owner,"Wrong profile or backup version")
    engine.require(type(s["settings_history"]) is list and 0<len(s["settings_history"])<=1000 and type(s["receipts"]) is list and len(s["receipts"])<=10000 and type(s["events"]) is list,"Wrong history")
    histories=[]
    for i,h in enumerate(s["settings_history"]):
        engine.fields(h,"owner_id collection_id settings_revision document")
        engine.require(h["owner_id"]==owner and h["collection_id"]==s["collection_id"] and engine.same(h["settings_revision"],i),"Wrong settings owner/revision")
        doc=h["document"];check_settings(cards,base,doc,i)
        engine.require(i!=0 or engine.same(doc,base),"Wrong initial settings")
        histories.append(doc)
    engine.require(engine.same(histories[-1],s["current_settings"]),"Wrong current settings")
    p=dict(schema_version=1,revision=0,collection_id=s["collection_id"],states={},review_log=[],sessions=[],note="Personal learning" if personal else "Synthetic learning QA only")
    ledger=[];prior=0
    for i,r in enumerate(s["receipts"]):
        engine.fields(r,"owner_id collection_id session_id revision request summary committed_at")
        q=r["request"];engine.fields(q,"session catalog_version settings_revision temporary_attempt_cap")
        t=q["session"]
        engine.require(r["owner_id"]==owner and r["collection_id"]==s["collection_id"] and engine.same(r["revision"],i+1) and r["session_id"]==t["session_id"] and engine.same(t["base_revision"],i) and engine.same(q["catalog_version"],2) and engine.integer(q["settings_revision"],prior,len(histories)-1),"Wrong receipt")
        prior=q["settings_revision"];cap=q["temporary_attempt_cap"]
        engine.require(cap is None or engine.integer(cap,5,100),"Invalid temporary cap")
        stamp=datetime.fromisoformat(r["committed_at"])
        engine.require(stamp.tzinfo is not None and t["date"]<=stamp.astimezone(ZoneInfo("Europe/Madrid")).date().isoformat(),"Wrong commit date")
        settings={**histories[prior],**({"cards_per_session":cap} if cap is not None else {})}
        p=engine.apply(cards,settings,p,t)
        engine.require(engine.same(p["sessions"][i],r["summary"]),"Receipt mismatch")
        for j,e in enumerate(t["events"],1):
            ledger.append(dict(owner_id=owner,collection_id=s["collection_id"],session_id=t["session_id"],ordinal=j,card_id=e["card_id"],direction=e["direction"],pass_=e["pass"],rating=e["rating"],review_date=t["date"]))
            ledger[-1]["pass"]=ledger[-1].pop("pass_")
    order=lambda x:(x["session_id"],x["ordinal"])
    engine.require(engine.same(p,s["progress"]) and engine.same(sorted(ledger,key=order),sorted(s["events"],key=order)),"Progress or event ledger mismatch")
    return s

def main(argv=None):
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument("command",choices=["verify","restore"]);a.add_argument("--input",required=True);a.add_argument("--owner",required=True);a.add_argument("--output")
    a.add_argument("--personal",action="store_true",help="Require personal-mode progress; default is synthetic QA")
    args=a.parse_args(argv)
    if (args.command=="restore")!=bool(args.output):a.error("restore requires a new --output; verify forbids it")
    try:
        source=verify(io.read(args.input),args.owner,args.personal)
        if args.output:io.write_exclusive(args.output,source)
        print("PASS learning history "+args.command+"; revision "+str(source["progress"]["revision"]))
        return 0
    except (OSError,ValueError,AssertionError,KeyError,TypeError,RecursionError,AttributeError):
        print("FAIL invalid or incompatible backup; nothing imported",file=sys.stderr)
        return 1
if __name__=="__main__":sys.exit(main())
