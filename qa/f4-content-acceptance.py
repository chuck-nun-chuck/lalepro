#!/usr/bin/env python3
"""Offline-only content acceptance. Never read or write progress.json; no network or cloud credentials."""
import argparse, collections, copy, hashlib, importlib.util, json, pathlib, re, subprocess, unicodedata
from datetime import date,timedelta

def need(ok,msg):
 if not ok: raise AssertionError(msg)

def unique(pairs):
 d={}
 for k,v in pairs:
  need(k not in d,'Duplicate JSON key '+k);d[k]=v
 return d

def read(p):return json.loads(p.read_text(encoding='utf8'),object_pairs_hook=unique,parse_constant=lambda v:(_ for _ in ()).throw(ValueError(v)))
def raw_json(x):return (json.dumps(x,ensure_ascii=False,indent=2,allow_nan=False)+'\n').encode()
def sha_bytes(b):return hashlib.sha256(b).hexdigest()
def digest(x):return sha_bytes(json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode())
def blob(p):return subprocess.check_output(['git','hash-object',str(p)],text=True).strip()
def norm(s,article=False):
 s=''.join(c for c in unicodedata.normalize('NFKD',s.casefold()) if not unicodedata.combining(c))
 s=' '.join(re.findall(r'[^\W_]+',s,flags=re.UNICODE))
 if article:s=re.sub(r'^(el|la|los|las|un|una|unos|unas) ','',s)
 return s

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--repo',type=pathlib.Path,default=pathlib.Path('.'));ap.add_argument('--candidate',type=pathlib.Path,default=pathlib.Path('content/accepted/f4-v2'));ap.add_argument('--engine-python',type=pathlib.Path);ap.add_argument('--engine-js',type=pathlib.Path);ap.add_argument('--js-runner',type=pathlib.Path,default=pathlib.Path('qa/f4-content-parity.mjs'));args=ap.parse_args()
 repo=args.repo.resolve();cand=args.candidate.resolve();py=(args.engine_python or repo/'engine.py').resolve();js=(args.engine_js or repo/'personal/web/engine.js').resolve()
 m=read(cand/'manifest_v2.json');need(m['status']=='candidate_not_imported' and m['candidate_version']==2,'Candidate scope')
 need(blob(py)==m['engine_python_git_blob'] and blob(js)==m['engine_js_git_blob'],'Exact reviewed engine versions required')
 need(sha_bytes((repo/'cards.json').read_bytes())==m['base_cards_sha256'],'Base cards changed');need(sha_bytes((repo/'settings.json').read_bytes())==m['base_settings_sha256'],'Base settings changed')
 base=read(repo/'cards.json');settings=read(repo/'settings.json');catalog=read(cand/m['catalog']['file']);need(sha_bytes((cand/m['catalog']['file']).read_bytes())==m['catalog']['sha256'],'Merged hash mismatch')
 need(catalog['collection_id']==base['collection_id'] and catalog['cards'][:len(base['cards'])]==base['cards'],'Base ID/content changed')
 changes={x['id']:x for x in m['review']['changes']};need(len(changes)==m['review']['changed_cards']==37,'Patch manifest count mismatch')
 modules=[];seen=set();originals=[]
 for rec in m['modules']:
  path=cand/rec['file'];need(sha_bytes(path.read_bytes())==rec['candidate_sha256'] and blob(path)==rec['git_blob'],'Module digest mismatch '+rec['file']);d=read(path);original=copy.deepcopy(d);need(d['schema_version']==1 and d['collection_id']==rec['collection_id'] and len(d['cards'])==50,'Module shape')
  need(collections.Counter(c['type'] for c in d['cards'])=={'word':20,'chunk':15,'phrase':15},'Module proportions');need(collections.Counter(c['level'] for c in d['cards'])==rec['level_counts'],'Module levels')
  need(sum(c['content_version']==2 for c in d['cards'])==rec['changed'],'Module changes')
  for c in original['cards']:
   x=changes.get(c['id'])
   if x:
    need(c['id'] not in seen and c['content_version']==2,'Duplicate or missing correction');seen.add(c['id']);need(set(x['after'])==set(x['before']) and set(x['after'])<={'text','meaning','examples'},'Forbidden correction field')
    need(all(c[k]==v for k,v in x['after'].items()),'Correction mismatch');c.update(x['before']);c['content_version']=1
   else:need(c['content_version']==1,'Unexpected version bump')
  need(sha_bytes(raw_json(original))==rec['source_sha256'],'Cannot reproduce exact original candidate '+rec['file'])
  modules.append(d);originals.extend(original['cards'])
 need(seen==set(changes) and len(modules)==11,'Missing module or edit');need(catalog['cards']==base['cards']+sum((x['cards'] for x in modules),[]),'Merged catalog mismatch');need(catalog['topics']==base['topics']+sum((x['topics'] for x in modules),[]),'Merged topics mismatch')
 need(len(catalog['cards'])==600 and collections.Counter(c['level'] for c in catalog['cards'])=={'A1':460,'A2':140},'Catalog counts');need(collections.Counter(c['type'] for c in catalog['cards'])=={'word':240,'chunk':180,'phrase':180},'Type counts')
 ids=set();es=set();ru=set();fields=set(base['cards'][0]);topics={x['id'] for x in catalog['topics']};need(len(topics)==12,'Topic collision')
 for c in catalog['cards']:
  need(set(c)==fields and c['language']=='es' and c['translation_language']=='ru' and c['region']=='ES' and c['level'] in ('A1','A2') and c['type'] in ('word','chunk','phrase'),'Card schema '+c['id']);need(re.fullmatch(r'ES-[A-Z]+-\d{3}',c['id']) is not None,'ID format');need(type(c['content_version']) is int and c['content_version'] in (1,2),'Version')
  need(type(c['topics']) is list and bool(c['topics']) and set(c['topics'])<=topics,'Topics');need(all(type(c[k]) is str and c[k].strip() for k in ('text','meaning','register','source')),'Empty fields');need(type(c['examples']) is list and bool(c['examples']) and all(type(e) is dict and set(e)=={'text','translation'} and all(type(v) is str and v.strip() for v in e.values()) for e in c['examples']),'Example schema')
  a,b=norm(c['text'],True),norm(c['meaning']);need(c['id'] not in ids and a not in es and b not in ru,'Normalized duplicate '+c['id']);ids.add(c['id']);es.add(a);ru.add(b)
 # Also check public synthetic fixture when available; it is not part of the learner catalog.
 fixture=repo/'supabase/v041_fixture.json'
 fixture_count=0
 if fixture.exists():
  f=read(fixture)['cards']['cards'];fixture_count=len(f)
  for c in f:need(c['id'] not in ids and norm(c['text'],True) not in es and norm(c['meaning']) not in ru,'Fixture overlap')
 print('PASS 600 schema/ID/normalization, 11 module digests, 37 exact reversible edits, unchanged baseline; synthetic fixture comparisons',fixture_count)
 spec=importlib.util.spec_from_file_location('reference_engine',py);engine=importlib.util.module_from_spec(spec);spec.loader.exec_module(engine)
 catalogs={d['collection_id']:d for d in modules};catalogs['merged']=catalog;catalogs['baseline']=base
 scenarios=[];coverage=collections.defaultdict(set);session_count=event_count=neg_count=0
 fixed_day='2026-12-09'
 def empty(c):return dict(schema_version=1,revision=0,collection_id=c['collection_id'],states={},review_log=[],sessions=[],note='Synthetic content acceptance only')
 def scenario(name,catalog_key,level,direction,all_topics=True,adaptive=False,default_settings=False):
  nonlocal session_count,event_count,neg_count
  c=catalogs[catalog_key];s=copy.deepcopy(settings)
  if not default_settings:s.update(level=level,direction=direction,cards_per_session=100,new_cards_percent=100,adaptive_load=adaptive,topic_ids=[t['id'] for t in c['topics']])
  expected={x['id'] for x in c['cards'] if x['level']==s['level'] and set(x['topics'])&set(s['topic_ids'])}
  p=empty(c);initial=copy.deepcopy(p);rows=[];covered=set();day=fixed_day
  for i in range(120):
   sid='f4-'+name+'-'+str(i);q=engine.plan(c,s,p,day,sid);tasks=q['first_pass']
   if not tasks:break
   need({t['card_id'] for t in tasks}<=expected,'Level/topic filter broken');need(len({t['card_id'] for t in tasks})==len(tasks),'Duplicate first pass')
   if direction=='mixed' and not default_settings and not adaptive:
    for t in tasks:
     if t['direction']=='ru-es':need(p['states'].get(t['card_id']+':es-ru',{}).get('stage',0)>=1,'Reverse unlocked prematurely')
   # Mixed needs known to unlock reverse; other directions exercise all three ratings.
   events=[dict(t,rating=('known' if direction=='mixed' or default_settings else ['known','hard','unknown'][j%3]),**{'pass':1}) for j,t in enumerate(tasks)]
   if direction!='mixed' and not default_settings:
    events+= [dict(e,rating='unknown' if j%2==0 else 'known',**{'pass':2}) for j,e in enumerate([e for e in events if e['rating']!='known'][:q['attempt_cap']-len(events)])]
   session=dict(session_id=sid,date=day,base_revision=p['revision'],events=events);before=digest(p);c_before=digest(c);s_before=digest(s);n=engine.apply(c,s,p,session)
   need(n['revision']==p['revision']+1 and digest(engine.apply(c,s,n,session))==digest(n),'Revision or exact retry');need(digest(p)==before and digest(c)==c_before and digest(s)==s_before,'Input mutation')
   negatives=i==0
   if negatives:
    first=events[0]
    for bad,progress in [({**session,'base_revision':p['revision']+1},p),({**session,'events':[{**first,'card_id':'FAKE-NOT-IN-CATALOG'}]},p),({**session,'events':[{**first,'rating':'unknown' if first['rating']=='known' else 'known'}]},n)]:
     try:engine.apply(c,s,progress,bad)
     except engine.ContractError:neg_count+=1
     else:raise AssertionError('Invalid event/revision accepted')
    corrupt=copy.deepcopy(n);corrupt['review_log']=[]
    try:engine.validate(c,s,corrupt)
    except engine.ContractError:neg_count+=1
    else:raise AssertionError('Corrupt history accepted')
   # JS plan intentionally omits recent_known_ratio; compare all common contract fields.
   q.pop('recent_known_ratio',None);rows.append(dict(session=session,plan_sha=digest(q),progress_sha=digest(n),negatives=negatives));p=n
   covered.update((e['card_id'],e['direction']) for e in events if e['pass']==1);session_count+=1;event_count+=len(events)
   if default_settings:break
  else:raise AssertionError('Coverage loop did not terminate')
  if not default_settings:
   required={(i,d) for i in expected for d in (['es-ru'] if direction=='forward' else ['ru-es'] if direction=='reverse' else ['es-ru','ru-es'])}
   need(covered==required, name+' coverage incomplete')
   coverage[catalog_key].update(covered)
  scenarios.append(dict(name=name,catalog=catalog_key,settings=s,initial=initial,rows=rows,final_sha=digest(p)))
 for key,c in list(catalogs.items()):
  if key=='baseline':continue
  for level in ('A1','A2'):
   for direction in ('forward','reverse','mixed'):scenario(key+'-'+level+'-'+direction,key,level,direction)
 # Actual user settings: compare first plan from baseline and merged, using empty synthetic state only.
 a=engine.plan(base,settings,empty(base),fixed_day,'f4-default');b=engine.plan(catalog,settings,empty(catalog),fixed_day,'f4-default');need(a==b,'Default cafe-only plan changed')
 scenario('default-cafe-merged','merged',settings['level'],settings['direction'],default_settings=True)
 scenario('default-cafe-base','baseline',settings['level'],settings['direction'],default_settings=True)
 need(len(coverage['merged'])==1200 and all(len(coverage[d['collection_id']])==100 for d in modules),'Both directions full coverage')
 # Exercise real intervals, overdue ordering and adaptive limits using existing settings in an isolated synthetic run.
 c=catalog;s={**settings,'level':'A1','direction':'forward','topic_ids':['cafe_restaurant'],'cards_per_session':20,'new_cards_percent':100,'adaptive_load':True};p=empty(c);initial=copy.deepcopy(p);rows=[]
 for i in range(4):
  day=(date.fromisoformat(fixed_day)+timedelta(days=i)).isoformat();sid='f4-adaptive-'+str(i);q=engine.plan(c,s,p,day,sid)
  if i==1:need(q['recent_known_ratio']==0 and q['new_count']<=2,'Adaptive limit not reduced');need(q['due_count']>0,'Expected due cards')
  ev=[dict(t,rating='unknown' if i==0 else 'known',**{'pass':1}) for t in q['first_pass']];need(bool(ev),'Missing adaptive fixture tasks');session=dict(session_id=sid,date=day,base_revision=p['revision'],events=ev);n=engine.apply(c,s,p,session);q.pop('recent_known_ratio',None);rows.append(dict(session=session,plan_sha=digest(q),progress_sha=digest(n),negatives=False));p=n;session_count+=1;event_count+=len(ev)
 scenarios.append(dict(name='adaptive-overdue',catalog='merged',settings=s,initial=initial,rows=rows,final_sha=digest(p)))
 result=subprocess.run(['node',str(args.js_runner.resolve()),str(js)],input=json.dumps({'catalogs':catalogs,'scenarios':scenarios},ensure_ascii=False),encoding='utf8',capture_output=True,check=True)
 js_report=json.loads(result.stdout);need(js_report['sessions']==session_count and js_report['events']==event_count and js_report['negative']==neg_count,'JS totals mismatch')
 print(json.dumps({'status':'PASS','scenarios':len(scenarios),'synthetic_sessions_per_engine':session_count,'synthetic_events_per_engine':event_count,'negative_checks_per_engine':neg_count,'distinct_catalog_pairs':len(coverage['merged']),'new_module_pairs':sum(len(coverage[d['collection_id']]) for d in modules),'fixture_cards_checked':fixture_count,'default_plan_unchanged':True,'python_git_blob':blob(py),'js_git_blob':blob(js),'js_result':js_report},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
