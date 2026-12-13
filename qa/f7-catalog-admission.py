#!/usr/bin/env python3
"""Offline versioned admission rehearsal: no Supabase/real progress access."""
import hashlib,json,sys
from pathlib import Path
from copy import deepcopy
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import engine
def sha(x):return hashlib.sha256(x).hexdigest()
def load(path):return engine.read(path)
def require(x,msg):engine.require(x,msg)
def main():
 target=Path(sys.argv[1]);require(not target.exists(),'New package directory required')
 p1=ROOT/'cards.json';p2=ROOT/'content/accepted/f4-v2/catalog_candidate_v2.json'
 v1,v2=load(p1),load(p2);s=load(ROOT/'settings.json')
 require(sha(p2.read_bytes())=='07f377279698bba18342b2fe029924c72110cafd836ab16965bcac59a00697bd','Wrong accepted catalog')
 require(v1['collection_id']==v2['collection_id']=='ES-CAFE-A1' and len(v1['cards'])==50 and len(v2['cards'])==600,'Wrong versions')
 require(v2['cards'][:50]==v1['cards'] and v2['topics'][0]==v1['topics'][0],'Baseline IDs/content changed')
 require(len({x['id'] for x in v2['cards']})==600 and len({x['id'] for x in v2['topics']})==12,'Duplicate catalog IDs')
 require(sum(x['level']=='A1' for x in v2['cards'])==460 and sum(x['level']=='A2' for x in v2['cards'])==140,'Wrong levels')
 p=dict(schema_version=1,revision=0,collection_id=v1['collection_id'],states={},review_log=[],sessions=[],note='Synthetic content admission rehearsal only')
 day='2026-12-09';sid='rc-catalog-rehearsal'
 a=engine.plan(v1,s,p,day,sid);b=engine.plan(v2,s,p,day,sid);require(engine.same(a,b),'Default plan changed')
 require(a['first_pass'],'Empty baseline plan')
 e=dict(a['first_pass'][0],rating='known',**{'pass':1});t=dict(session_id=sid,date=day,base_revision=0,events=[e])
 v1p=engine.apply(v1,s,p,t);require(engine.same(v1p,engine.apply(v2,s,p,t)),'Historical replay changed')
 require(engine.same(v1p,engine.apply(v2,s,v1p,t)),'Historical retry changed')
 require(engine.same(engine.plan(v1,s,v1p,'2026-12-10','next'),engine.plan(v2,s,v1p,'2026-12-10','next')),'Existing topic plan changed')
 for level,n in [('A1',460),('A2',140)]:
  ss=deepcopy(s);ss.update(level=level,topic_ids=[x['id'] for x in v2['topics']],direction='forward')
  engine.validate(v2,ss,p);q=engine.plan(v2,ss,p,day,'qa-'+level)
  require(q['first_pass'] and all(next(c for c in v2['cards'] if c['id']==x['card_id'])['level']==level for x in q['first_pass']),'Level filter mismatch')
 registry=dict(schema_version=1,environment='lalepro-personal',admission='NOT_AUTHORIZED',collection_id=v1['collection_id'],catalogs=[dict(version=1,sha256=sha(p1.read_bytes()),file='catalog-v1.json'),dict(version=2,sha256=sha(p2.read_bytes()),file='catalog-v2.json')],initial_settings_revision=0,settings_sha256=sha((ROOT/'settings.json').read_bytes()),progress_included=False,live_write=False)
 target.mkdir();(target/'catalog-v1.json').write_bytes(p1.read_bytes());(target/'catalog-v2.json').write_bytes(p2.read_bytes());(target/'initial-settings-v0.json').write_bytes((ROOT/'settings.json').read_bytes());(target/'registry.json').write_text(json.dumps(registry,ensure_ascii=False,indent=2)+'\n')
 print('PASS versioned catalog v1=50/v2=600, unchanged historical replay and retry, default plan parity, A1/A2 filter; no progress packaged or live write')
if __name__=='__main__':main()
