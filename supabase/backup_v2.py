#!/usr/bin/env python3
"""DEV only: receipt-aware encrypted backups; no network or live import."""
import argparse
import base64
import copy
import hashlib
import hmac
import json
import os
import re
import stat
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag
import backup_v044d as old
import engine

MAX = 8 * 1024 * 1024
WIRE = 12 * 1024 * 1024
FORMAT = 'lalepro-dev-encrypted-backup'
require, fields, same = engine.require, engine.fields, engine.same
canon, sha = old.canon, old.sha


def profile(x):
    require(type(x) is str and re.fullmatch(r'[0-9a-f]{64}', x), 'Invalid profile binding')
    return x


def timestamp(x):
    require(type(x) is str and len(x) <= 40, 'Invalid timestamp')
    t = datetime.fromisoformat(x)
    require(t.utcoffset() is not None and t.utcoffset().total_seconds() == 0, 'UTC required')
    return t


def read_json(path, limit=MAX):
    with Path(path).open('rb') as f:
        data = f.read(limit + 1)
    require(len(data) <= limit, 'Input too large')
    return json.loads(data.decode('utf-8'), object_pairs_hook=engine.unique,
                      parse_constant=lambda _: require(False, 'Non-finite number'))


def write_private(path, data):
    require(len(data) <= WIRE, 'Output too large')
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as f:
        f.write(data); f.flush(); os.fsync(f.fileno())
    with Path(path).open('rb') as f:
        require(hmac.compare_digest(f.read(WIRE + 1), data), 'Readback mismatch')


def keygen(path):
    write_private(path, os.urandom(32))


def load_key(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        st = os.fstat(f.fileno())
        require(stat.S_ISREG(st.st_mode) and not st.st_mode & 0o077, 'Private regular key file required')
        k = f.read(33)
    require(len(k) == 32, 'Invalid key length')
    return k


def versions(source, fixture):
    catalogs, settings = {}, {}
    for key, index, out in [('catalogs','version',catalogs), ('settings','revision',settings)]:
        rows = source[key]
        require(type(rows) is list and 1 <= len(rows) <= 128, 'Invalid version registry')
        for row in rows:
            fields(row, index+' document'); n = row[index]
            require(engine.integer(n,1 if key=='catalogs' else 0,2**31-1) and n not in out, 'Duplicate/invalid version')
            doc = row['document']
            if key == 'catalogs':
                require(same(doc, fixture['cards']), 'Only pinned synthetic catalog content allowed')
            else:
                fields(doc, ' '.join(fixture['settings']))
                allowed = {'revision','cards_per_session','new_cards_percent','direction','adaptive_load','interval_days','remedial_reserve_percent','show_examples'}
                require(same(doc['revision'],n) and all(same(v,fixture['settings'][k]) for k,v in doc.items() if k not in allowed)
                        and type(doc['show_examples']) is bool, 'Unsupported historical settings')
                engine.validate(fixture['cards'],doc,fixture['progress'])
            out[n] = doc
    return catalogs, settings


def step(p, request, catalogs, settings):
    fields(request,'session catalog_version settings_revision temporary_attempt_cap')
    cv,sv,cap = (request[k] for k in ('catalog_version','settings_revision','temporary_attempt_cap'))
    require(engine.integer(cv,1,2**31-1) and cv in catalogs and engine.integer(sv,0,2**31-1) and sv in settings,'Missing historical version')
    require(cap is None or engine.integer(cap,5,100),'Invalid temporary cap')
    c,s = catalogs[cv],copy.deepcopy(settings[sv]); s['cards_per_session'] = cap if cap is not None else s['cards_per_session']
    t = request['session']; fields(t,'session_id date base_revision events'); old.session_id(t['session_id']); day=engine.valid_day(t['date'])
    require(engine.integer(t['base_revision'],0,old.MAX_SESSIONS-1) and t['base_revision']==p['revision'],'Wrong receipt base')
    require(all(a['session_id']!=t['session_id'] for a in p['sessions']),'Duplicate receipt ID')
    old.events(t['events']); ids={x['id'] for x in c['cards']}
    plan=engine._plan_verified(c,s,p,day,t['session_id']); allowed={(x['card_id'],x['direction']) for x in plan['first_pass']}
    require(len(t['events'])<=plan['attempt_cap'] and all((e['card_id'],e['direction']) in allowed for e in t['events']),'Receipt violates historical plan')
    out=copy.deepcopy(p); counts=engine.transition(out['states'],day,t['events'],ids,s['interval_days'])
    out['review_log'].extend(dict(e,event_id=t['session_id']+':'+str(i+1),session_id=t['session_id'],date=day) for i,e in enumerate(t['events']))
    out['sessions'].append(dict(session_id=t['session_id'],date=day,events=copy.deepcopy(t['events']),first_pass_counts=counts)); out['revision']+=1
    return out


def rpc_request(r):
    fields(r,'p_collection p_catalog_version p_settings_revision p_session p_cap')
    require(r['p_collection']=='DEV-041','Wrong packet collection')
    return dict(session=r['p_session'],catalog_version=r['p_catalog_version'],settings_revision=r['p_settings_revision'],temporary_attempt_cap=r['p_cap'])


def validate(source, expected):
    fields(source,'schema_version environment collection_id profile catalogs settings snapshot receipts local')
    require(same(source['schema_version'],2) and source['environment']=='lalepro-dev' and source['collection_id']=='DEV-041','Unsupported source')
    require(hmac.compare_digest(profile(source['profile']),profile(expected)),'Wrong profile binding')
    f=old.fixture(); catalogs,settings=versions(source,f)
    snap=source['snapshot']; fields(snap,'catalog_version settings_revision progress')
    cv,sv=snap['catalog_version'],snap['settings_revision']
    require(engine.integer(cv,1,2**31-1) and cv in catalogs and engine.integer(sv,0,2**31-1) and sv in settings,'Missing snapshot version')
    rows=source['receipts']; require(type(rows) is list and len(rows)<=old.MAX_SESSIONS,'Invalid receipts')
    local=source['local']; targets=set()
    if local is not None:
        fields(local,'draft pending last archive'); require(local['draft'] is None or local['pending'] is None,'Two unresolved items')
        require(type(local['archive']) is list and len(local['archive'])<=old.MAX_ARCHIVE,'Invalid archive')
        for a in [local['pending'],local['last'],*local['archive']]:
            if a is not None:
                n=a['request']['p_session']['base_revision']; require(engine.integer(n,0,len(rows)),'Unknown local base'); targets.add(n)
    p=copy.deepcopy(f['progress']); prefixes={}; last_versions=(0,-1)
    for i,r in enumerate(rows):
        if i in targets: prefixes[i]=p
        fields(r,'revision request summary committed_at'); require(same(r['revision'],i+1),'Receipt order mismatch'); timestamp(r['committed_at'])
        q=r['request']; v=(q['catalog_version'],q['settings_revision'])
        require(all(engine.integer(n,0,2**31-1) for n in v) and all(a>=b for a,b in zip(v,last_versions)),'Regressing historical version')
        p=step(p,q,catalogs,settings); require(same(r['summary'],p['sessions'][-1]),'Receipt summary mismatch'); last_versions=v
    if len(rows) in targets: prefixes[len(rows)]=p
    require(cv>=last_versions[0] and sv>=last_versions[1] and same(p,snap['progress']),'Snapshot/receipt mismatch')
    if local is not None:
        d=local['draft']
        if d is not None:
            fields(d,'id day base_revision catalog_version settings_revision queue cap events')
            old.session_id(d['id']); engine.valid_day(d['day']); old.events(d['events'],empty=True)
            require(all(a['session_id']!=d['id'] for a in p['sessions']),'Draft ID already committed')
            plan=engine._plan_verified(catalogs[cv],settings[sv],p,d['day'],d['id'])
            queue=[dict(x,**{'pass':1}) for x in plan['first_pass']]; done=[]
            for e in d['events']:
                require(queue and len(done)<plan['attempt_cap'],'Draft exhausted'); card=queue.pop(0)
                require(same(card,{k:e[k] for k in ('card_id','direction','pass')}),'Draft order mismatch'); done.append(e)
                if card['pass']==1 and e['rating']!='known' and len(done)+len(queue)<plan['attempt_cap']: queue.append(dict(card,**{'pass':2}))
            require(same(d,dict(id=d['id'],day=d['day'],base_revision=p['revision'],catalog_version=cv,settings_revision=sv,queue=queue,cap=plan['attempt_cap'],events=done)),'Draft mismatch')
        for mode,packet in [('pending',local['pending']),('last',local['last']),*[( 'archive',a) for a in local['archive']]]:
            if packet is None:
                require(mode!='archive','Null archive packet'); continue
            fields(packet,'request candidate '+('receipt' if mode=='last' else 'conflict'))
            q=rpc_request(packet['request']); n=q['session']['base_revision']; candidate=step(prefixes[n],q,catalogs,settings)
            # Browser packets must additionally match the actual queue order.
            effective=copy.deepcopy(settings[q['settings_revision']]); effective['cards_per_session']=q['temporary_attempt_cap'] if q['temporary_attempt_cap'] is not None else effective['cards_per_session']
            t=q['session']; plan=engine._plan_verified(catalogs[q['catalog_version']],effective,prefixes[n],t['date'],t['session_id'])
            queue=[dict(x,**{'pass':1}) for x in plan['first_pass']]; done=0
            for e in t['events']:
                require(queue and done<plan['attempt_cap'],'Packet queue exhausted'); card=queue.pop(0); done+=1
                require(same(card,{k:e[k] for k in ('card_id','direction','pass')}),'Packet queue order mismatch')
                if card['pass']==1 and e['rating']!='known' and done+len(queue)<plan['attempt_cap']: queue.append(dict(card,**{'pass':2}))
            require(same(candidate,packet['candidate']),'Local candidate mismatch')
            if mode=='last':
                require(n<len(rows) and same(q,rows[n]['request']) and packet['receipt'] in ('applied','already_applied'),'Last receipt mismatch')
            else:
                old.conflict(packet['conflict'])
                require((mode=='archive' and packet['conflict'] is not None) or (mode=='pending' and n==p['revision'] and q['catalog_version']==cv and q['settings_revision']==sv),'Invalid pending/archive base')
    return source


def encrypt(source, key, expected):
    validate(source,expected)
    require(type(key) is bytes and len(key)==32,'Invalid key')
    nonce=os.urandom(12)
    header=dict(format=FORMAT,version=2,algorithm='AES-256-GCM',backup_id=str(uuid.uuid4()),created_at=datetime.now(timezone.utc).isoformat(),nonce=nonce.hex())
    payload=canon(dict(source=source,sha256=sha(source))); require(len(payload)<=MAX,'Payload too large')
    ciphertext=AESGCM(key).encrypt(nonce,payload,canon(header))
    return dict(header=header,ciphertext=base64.b64encode(ciphertext).decode('ascii'),sha256=hashlib.sha256(ciphertext).hexdigest())


def decrypt(backup,key,expected):
    fields(backup,'header ciphertext sha256'); h=backup['header']; fields(h,'format version algorithm backup_id created_at nonce')
    require(h['format']==FORMAT and same(h['version'],2) and h['algorithm']=='AES-256-GCM','Unsupported encryption format')
    require(uuid.UUID(h['backup_id']).version==4,'Invalid backup ID'); timestamp(h['created_at'])
    require(type(h['nonce']) is str and re.fullmatch(r'[0-9a-f]{24}',h['nonce']),'Invalid nonce')
    require(type(backup['ciphertext']) is str and len(backup['ciphertext'])<=WIRE,'Invalid ciphertext')
    ct=base64.b64decode(backup['ciphertext'],validate=True)
    require(16<=len(ct)<=MAX+16 and type(backup['sha256']) is str and hmac.compare_digest(hashlib.sha256(ct).hexdigest(),backup['sha256']),'Ciphertext SHA-256 mismatch')
    raw=AESGCM(key).decrypt(bytes.fromhex(h['nonce']),ct,canon(h)); obj=json.loads(raw.decode('utf-8'),object_pairs_hook=engine.unique,parse_constant=lambda _:require(False,'Invalid JSON'))
    fields(obj,'source sha256'); require(type(obj['sha256']) is str and hmac.compare_digest(sha(obj['source']),obj['sha256']),'Payload SHA-256 mismatch')
    return validate(obj['source'],expected)


def relation(a,b,expected):
    validate(a,expected); validate(b,expected)
    x,y=a['receipts'],b['receipts']; n=min(len(x),len(y))
    if not same(x[:n],y[:n]): return 'divergent'
    for key,index in [('catalogs','version'),('settings','revision')]:
        common={r[index]:r['document'] for r in a[key]}
        if any(r[index] in common and not same(r['document'],common[r[index]]) for r in b[key]): return 'divergent'
    if len(x)==len(y): return 'same' if same(a['snapshot'],b['snapshot']) else 'divergent'
    return 'older' if len(x)<len(y) else 'newer'


def restore(backup,key,expected,directory):
    source=decrypt(backup,key,expected); out=Path(directory); out.mkdir(mode=0o700,parents=False,exist_ok=False)
    write_private(out/'restored-source.json',canon(source)+b'\n')
    require(same(validate(read_json(out/'restored-source.json'),expected),source),'Restore readback mismatch')
    return source


def summary(source):
    p=source['snapshot']['progress']; return dict(revision=p['revision'],sessions=len(p['sessions']),ratings=len(p['review_log']),local=source['local'] is not None)


def main():
    p=argparse.ArgumentParser(description=__doc__); sub=p.add_subparsers(dest='command',required=True)
    q=sub.add_parser('keygen'); q.add_argument('key')
    for cmd in ('pack','verify','restore','compare'):
        q=sub.add_parser(cmd); q.add_argument('--key',required=True); q.add_argument('--profile',required=True); q.add_argument('input')
        if cmd in ('pack','restore','compare'): q.add_argument('output')
    a=p.parse_args()
    try:
        if a.command=='keygen': keygen(a.key); result={'created':True}
        else:
            k=load_key(a.key)
            if a.command=='pack':
                b=encrypt(read_json(a.input),k,a.profile); write_private(a.output,canon(b)+b'\n'); result=summary(decrypt(read_json(a.output,WIRE),k,a.profile))
            else:
                b=read_json(a.input,WIRE); x=decrypt(b,k,a.profile)
                if a.command=='restore': x=restore(b,k,a.profile,a.output)
                result=summary(x) if a.command!='compare' else dict(relation=relation(x,read_json(a.output),a.profile),live_write=False)
        print(json.dumps(result))
    except (ValueError,TypeError,KeyError,AttributeError,IndexError,OverflowError,OSError,InvalidTag,RecursionError) as e:
        print('STOP: '+type(e).__name__,file=sys.stderr); return 1
    return 0

if __name__=='__main__': sys.exit(main())
