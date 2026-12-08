#!/usr/bin/env python3
"""Reference scheduler. Python 3.9+, stdlib. Reads JSON; never writes input files."""
import argparse, json, math, sys, uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from collections import Counter

RATINGS={'unknown','hard','known'}
DIRECTIONS={'es-ru','ru-es'}

def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))

def key(cid,direction): return f'{cid}:{direction}'

def today(settings): return datetime.now(ZoneInfo(settings['timezone'])).date().isoformat()

def validate(cards,settings,progress):
    assert all(x['schema_version']==1 for x in (cards,settings,progress)), 'Unsupported schema'
    assert cards['collection_id']==progress['collection_id'], 'Wrong collection'
    ids=[c['id'] for c in cards['cards']]
    assert len(set(ids))==len(ids), 'Duplicate card IDs'
    assert len({c['text'].strip().casefold() for c in cards['cards']})==len(ids), 'Duplicate text'
    assert 5<=settings['cards_per_session']<=100 and 0<=settings['new_cards_percent']<=100
    assert settings['direction'] in ('forward','reverse','mixed')
    for k,s in progress['states'].items():
        cid,d=k.rsplit(':',1)
        assert cid in ids and d in DIRECTIONS and 0<=s['stage']<=len(settings['interval_days'])
        date.fromisoformat(s['due'])
    assert len({x['event_id'] for x in progress['review_log']})==len(progress['review_log'])
    assert len({x['session_id'] for x in progress['sessions']})==len(progress['sessions'])

def limits(settings,progress):
    cap=settings['cards_per_session']; pct=settings['new_cards_percent']
    # Use up to three recent completed sessions, first-pass only; don't react to tiny samples.
    recent_ids={s['session_id'] for s in progress['sessions'][-3:]}
    events=[e for e in progress['review_log'] if e['session_id'] in recent_ids and e['pass']==1]
    ratio=None
    if settings['adaptive_load'] and len(events)>=10:
        ratio=sum(e['rating']=='known' for e in events)/len(events)
        if ratio<.5: pct=min(pct,10)
        elif ratio<.7: pct=min(pct,20)
    reserve=min(cap-1,math.ceil(cap*settings['remedial_reserve_percent']/100))
    return cap,cap-reserve,min(cap-reserve,math.ceil(cap*pct/100)),ratio

def plan(cards,settings,progress,day,session_id=None):
    validate(cards,settings,progress); date.fromisoformat(day)
    cap,base,new_cap,ratio=limits(settings,progress)
    states=progress['states']; due=[]; fresh=[]; allowed=set(settings['topic_ids'])
    for c in cards['cards']:
        if c['language']!=settings['language'] or c['level']!=settings['level'] or not allowed.intersection(c['topics']): continue
        cid=c['id']; forward=states.get(key(cid,'es-ru'))
        dirs=['es-ru'] if settings['direction']=='forward' else ['ru-es'] if settings['direction']=='reverse' else ['es-ru','ru-es']
        for d in dirs:
            s=states.get(key(cid,d)); item={'card_id':cid,'direction':d}
            if s:
                if s['due']<=day: due.append((s['due'],s['stage'],cid,d,item))
            elif d!='ru-es' or settings['direction']=='reverse' or (forward and forward['stage']>=1):
                fresh.append((d=='ru-es',cid,d,item))
    # Review overdue first; one direction per content item in a first pass.
    tasks=[]; used=set()
    for *_,item in sorted(due):
        if len(tasks)>=base: break
        if item['card_id'] not in used: tasks.append(item); used.add(item['card_id'])
    n=0
    for *_,item in sorted(fresh):
        if len(tasks)>=base or n>=new_cap: break
        if item['card_id'] not in used: tasks.append(item);used.add(item['card_id']);n+=1
    return {'schema_version':1,'session_id':session_id or str(uuid.uuid4()),'date':day,'base_revision':progress['revision'],'attempt_cap':cap,'first_pass':tasks,'new_count':n,'due_count':len(due),'recent_known_ratio':ratio,'remaining_attempts':cap-len(tasks)}

def apply(cards,settings,progress,session):
    validate(cards,settings,progress)
    from copy import deepcopy
    p=deepcopy(progress); sid=session['session_id']; day=session['date']; date.fromisoformat(day)
    events=session['events']; assert isinstance(events,list) and events, 'Empty session'
    existing=next((x for x in p['sessions'] if x['session_id']==sid),None)
    if existing:
        assert existing['events']==events and existing['date']==day, 'Session ID conflict'
        return p # exact retry is idempotent
    assert session['base_revision']==p['revision'], 'Stale progress; re-plan or reconcile manually'
    expected=plan(cards,settings,p,day,sid)
    allowed={(x['card_id'],x['direction']) for x in expected['first_pass']}
    assert len(events)<=expected['attempt_cap'], 'Load exceeded'
    first={}; remedial=set(); log=[]; stage_days=settings['interval_days']
    for i,e in enumerate(events):
        pair=(e['card_id'],e['direction']); r=e['rating']; attempt=e['pass']
        assert pair in allowed and r in RATINGS and attempt in (1,2), 'Invalid event'
        k=key(*pair)
        if attempt==1:
            assert pair not in first, 'Duplicate first pass'
            first[pair]=r
            old=p['states'].get(k,{'stage':0,'reviews':0,'lapses':0})
            assert not old.get('last_review') or old['last_review']<=day, 'Out-of-order review'
            stage=old['stage']
            if r=='known': stage=min(stage+1,len(stage_days)); interval=stage_days[stage-1]
            elif r=='unknown': stage=0; interval=1
            else: stage=max(0,stage-1); interval=min(3,max(1,stage_days[max(0,stage-1)]))
            p['states'][k]={'stage':stage,'due':(date.fromisoformat(day)+timedelta(days=interval)).isoformat(),'last_review':day,'last_rating':r,'reviews':old['reviews']+1,'lapses':old['lapses']+int(r=='unknown')}
        else:
            assert pair in first and first[pair]!='known' and pair not in remedial, 'Invalid remedial pass'
            remedial.add(pair)
            # Same-day success is practice, not evidence for a longer interval.
            if r=='unknown':
                p['states'][k].update(stage=0,due=(date.fromisoformat(day)+timedelta(days=1)).isoformat())
        record=dict(e,event_id=f'{sid}:{i+1}',session_id=sid,date=day)
        log.append(record)
    p['review_log'].extend(log)
    p['sessions'].append({'session_id':sid,'date':day,'events':events,'first_pass_counts':dict(Counter(first.values()))})
    p['revision']+=1
    validate(cards,settings,p)
    return p

def main():
    ap=argparse.ArgumentParser(description=__doc__); ap.add_argument('--root',default=str(Path(__file__).parent)); ap.add_argument('--date'); sub=ap.add_subparsers(dest='command',required=True); sub.add_parser('plan'); a=sub.add_parser('apply'); a.add_argument('session_file'); a.add_argument('--out',required=True)
    args=ap.parse_args(); root=Path(args.root); c,s,p=(read(root/f) for f in ('cards.json','settings.json','progress.json'))
    if args.command=='plan': print(json.dumps(plan(c,s,p,args.date or today(s)),ensure_ascii=False,indent=2))
    else:
        out=Path(args.out); assert out.resolve() not in {(root/f).resolve() for f in ('cards.json','settings.json','progress.json')}, 'Write to a separate candidate file'
        result=apply(c,s,p,read(args.session_file)); out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8'); print(f'Candidate saved: {out}; revision={result["revision"]}')
if __name__=='__main__': main()
