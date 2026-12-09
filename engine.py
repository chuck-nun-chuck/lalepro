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
    return json.loads(Path(path).read_text(encoding='utf-8'), object_pairs_hook=unique, parse_constant=lambda _: require(False,'Non-finite number'))

def unique(pairs):
    out={}
    for k,v in pairs:
        require(k not in out,'Duplicate JSON key'); out[k]=v
    return out

def key(cid,direction): return f'{cid}:{direction}'

def today(settings): return datetime.now(ZoneInfo(settings['timezone'])).date().isoformat()

class ContractError(ValueError, AssertionError):
    """Explicit validation failure; legacy callers may catch AssertionError."""


def require(ok, message='Invalid contract'):
    if not ok:
        raise ContractError(message)


def integer(x, low, high):
    return type(x) is int and low <= x <= high


def fields(x, names):
    require(type(x) is dict and set(x) == set(names.split()), 'Unexpected fields')


def text(x):
    return type(x) is str and bool(x.strip())


def valid_day(x):
    require(type(x) is str and date.fromisoformat(x).isoformat() == x, 'Invalid date')
    return x


def valid_id(x):
    require(text(x) and len(x) <= 128 and ':' not in x, 'Invalid ID')


def canonical(x):
    return json.dumps(x, sort_keys=True, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def same(a, b):
    return canonical(a) == canonical(b)


def event(e, ids):
    fields(e, 'card_id direction rating pass')
    require(type(e['card_id']) is str and e['card_id'] in ids and type(e['direction']) is str
            and e['direction'] in DIRECTIONS and type(e['rating']) is str and e['rating'] in RATINGS
            and integer(e['pass'], 1, 2), 'Invalid event')


def transition(states, day, events, ids, intervals):
    require(type(events) is list and 1 <= len(events) <= 100, 'Invalid events')
    first, repeated, used = {}, set(), set()
    for e in events:
        event(e, ids)
        cid, d, r, attempt = (e[k] for k in ('card_id','direction','rating','pass'))
        k = key(cid,d)
        if attempt == 1:
            require(cid not in used, 'Duplicate first pass')
            used.add(cid); first[k] = r
            old = states.get(k, {'stage':0,'reviews':0,'lapses':0})
            require(not old.get('last_review') or old['last_review'] <= day, 'Out-of-order review')
            stage = old['stage']
            if r == 'known':
                stage = min(stage+1,len(intervals)); interval = intervals[stage-1]
            elif r == 'unknown':
                stage = 0; interval = 1
            else:
                stage = max(0,stage-1); interval = min(3,max(1,intervals[max(0,stage-1)]))
            states[k] = dict(stage=stage,due=(date.fromisoformat(day)+timedelta(days=interval)).isoformat(),
                             last_review=day,last_rating=r,reviews=old['reviews']+1,lapses=old['lapses']+int(r=='unknown'))
        else:
            require(k in first and first[k] != 'known' and k not in repeated, 'Invalid remedial pass')
            repeated.add(k)
            if r == 'unknown':
                states[k].update(stage=0,due=(date.fromisoformat(day)+timedelta(days=1)).isoformat())
    return dict(Counter(first.values()))


def validate(cards,settings,progress):
    require(all(type(x) is dict and integer(x.get('schema_version'),1,1) for x in (cards,settings,progress)), 'Unsupported schema')
    require(text(cards.get('collection_id')) and cards['collection_id']==progress.get('collection_id'), 'Wrong collection')
    require(type(cards.get('cards')) is list, 'Invalid cards')
    ids, words = set(), set()
    for c in cards['cards']:
        require(type(c) is dict and all(text(c.get(k)) for k in ('id','text','meaning','language','level')), 'Invalid card')
        valid_id(c['id'])
        require(type(c.get('topics')) is list and all(text(t) for t in c['topics']), 'Invalid topics')
        require(c['id'] not in ids and c['text'].strip().casefold() not in words, 'Duplicate card')
        ids.add(c['id']); words.add(c['text'].strip().casefold())
    for k,lo,hi in [('cards_per_session',5,100),('new_cards_percent',0,100),('remedial_reserve_percent',0,100)]:
        require(integer(settings.get(k),lo,hi), 'Invalid setting '+k)
    require(settings.get('direction') in ('forward','reverse','mixed') and type(settings.get('adaptive_load')) is bool, 'Invalid settings')
    require(all(text(settings.get(k)) for k in ('language','level')), 'Invalid settings language/level')
    require(type(settings.get('topic_ids')) is list and all(text(t) for t in settings['topic_ids']), 'Invalid settings topics')
    intervals=settings.get('interval_days')
    require(type(intervals) is list and 1 <= len(intervals) <= 100 and all(integer(i,1,36500) for i in intervals), 'Invalid intervals')
    fields(progress, 'schema_version revision collection_id states review_log sessions note')
    require(type(progress['states']) is dict and type(progress['review_log']) is list and type(progress['sessions']) is list
            and type(progress['note']) is str and integer(progress['revision'],0,2**53-1)
            and progress['revision']==len(progress['sessions']), 'Invalid progress')
    states, log, seen = {}, [], set()
    for a in progress['sessions']:
        fields(a, 'session_id date events first_pass_counts'); valid_id(a['session_id']); day=valid_day(a['date'])
        sid=a['session_id']; require(sid not in seen, 'Duplicate session'); seen.add(sid)
        counts=transition(states,day,a['events'],ids,intervals)
        require(same(counts,a['first_pass_counts']), 'Invalid counts')
        log.extend(dict(e,event_id=f'{sid}:{i+1}',session_id=sid,date=day) for i,e in enumerate(a['events']))
    require(same(states,progress['states']) and same(log,progress['review_log']), 'History mismatch')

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
    validate(cards,settings,progress); valid_day(day)
    if session_id is not None: valid_id(session_id)
    return _plan_verified(cards,settings,progress,day,session_id)

def _plan_verified(cards,settings,progress,day,session_id):
    # Private: only for a prefix reconstructed from validated historical receipts.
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
    fields(session, 'session_id date base_revision events')
    sid=session['session_id']; valid_id(sid); day=valid_day(session['date'])
    base=session['base_revision']; require(integer(base,0,2**53-1), 'Invalid base revision')
    events=session['events']; require(type(events) is list and 1<=len(events)<=100, 'Invalid events')
    ids={c['id'] for c in cards['cards']}
    for e in events: event(e,ids)
    p=deepcopy(progress)
    for i,old in enumerate(p['sessions']):
        if old['session_id']==sid:
            require(i==base and old['date']==day and same(old['events'],events), 'Session ID conflict')
            return p
    require(base==p['revision'], 'Stale progress; re-plan or reconcile manually')
    expected=plan(cards,settings,p,day,sid)
    allowed={(x['card_id'],x['direction']) for x in expected['first_pass']}
    require(len(events)<=expected['attempt_cap'], 'Load exceeded')
    require(all((e['card_id'],e['direction']) in allowed for e in events), 'Invalid event')
    counts=transition(p['states'],day,events,ids,settings['interval_days'])
    p['review_log'].extend(dict(e,event_id=f'{sid}:{i+1}',session_id=sid,date=day) for i,e in enumerate(events))
    p['sessions'].append(dict(session_id=sid,date=day,events=deepcopy(events),first_pass_counts=counts))
    p['revision']+=1
    validate(cards,settings,p)
    return p


def write_new(path, data, protected=()):
    out=Path(path)
    require(out.resolve() not in {Path(p).resolve() for p in protected}, 'Protected input path')
    raw=json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False)+'\n'
    with out.open('x',encoding='utf-8') as f:
        f.write(raw)
        f.flush()
        import os
        os.fsync(f.fileno())

def main():
    ap=argparse.ArgumentParser(description=__doc__); ap.add_argument('--root',default=str(Path(__file__).parent)); ap.add_argument('--date'); sub=ap.add_subparsers(dest='command',required=True); sub.add_parser('plan'); a=sub.add_parser('apply'); a.add_argument('session_file'); a.add_argument('--out',required=True)
    args=ap.parse_args(); root=Path(args.root); c,s,p=(read(root/f) for f in ('cards.json','settings.json','progress.json'))
    if args.command=='plan': print(json.dumps(plan(c,s,p,args.date or today(s)),ensure_ascii=False,indent=2))
    else:
        out=Path(args.out)
        result=apply(c,s,p,read(args.session_file)); write_new(out,result,[root/f for f in ('cards.json','settings.json','progress.json')]+[args.session_file]); print(f'Candidate saved: {out}; revision={result["revision"]}')
if __name__=='__main__': main()
