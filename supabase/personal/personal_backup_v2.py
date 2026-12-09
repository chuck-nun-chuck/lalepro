#!/usr/bin/env python3
"""Personal synthetic Backup v2. Offline validation, encryption, comparison and isolated restore only."""
import argparse, base64, copy, hashlib, hmac, json, os, re, sys, uuid
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import backup_v2 as common

engine=common.engine
require,fields,same=engine.require,engine.fields,engine.same
canon,sha=common.canon,common.sha
MAX,WIRE=common.MAX,common.WIRE
PROJECT='dlnvoxuvsrhbpygixhsa'
ORIGIN='https://lalepro-personal.pages.dev'
FORMAT='lalepro-personal-encrypted-backup'
COLLECTION='DEV-041' # fixture name only; no DEV connection
ENV='lalepro-personal'
BUILD='574757523a193e22ad74c4d0'
FIXTURE=common.old.fixture

def profile_for(uid):
    require(type(uid) is str and str(uuid.UUID(uid))==uid,'Invalid owner')
    return hashlib.sha256((ENV+'/profile/v2:'+PROJECT+':'+uid).encode()).hexdigest()

def packet_request(r):
    return common.rpc_request(r)

def queue_replay(c,s,p,t,cap=None):
    effective=copy.deepcopy(s)
    if cap is not None: effective['cards_per_session']=cap
    plan=engine._plan_verified(c,effective,p,t['date'],t['session_id'])
    queue=[dict(x,**{'pass':1}) for x in plan['first_pass']]
    common.old.events(t['events'],empty=True)
    done=[]
    for e in t['events']:
        require(queue and len(done)<plan['attempt_cap'],'Local queue exhausted')
        card=queue.pop(0)
        require(same(card,{k:e[k] for k in ('card_id','direction','pass')}),'Local order mismatch')
        done.append(e)
        if card['pass']==1 and e['rating']!='known' and len(done)+len(queue)<plan['attempt_cap']:
            queue.append(dict(card,**{'pass':2}))
    return queue,plan['attempt_cap']

def validate(source,expected,expected_build=BUILD):
    fields(source,'schema_version environment project_id origin build capture_kind captured_at collection_id owner_id profile catalogs settings snapshot receipts cloud_events local')
    require(same(source['schema_version'],2) and source['environment']==ENV and source['project_id']==PROJECT and source['origin']==ORIGIN and source['build']==expected_build and source['collection_id']==COLLECTION,'Wrong personal boundary')
    kind=source['capture_kind']; require(kind in ('browser','rehearsal'),'Unknown capture kind')
    captured=common.timestamp(source['captured_at'])
    uid=source['owner_id']
    require(hmac.compare_digest(profile_for(uid),common.profile(expected)) and hmac.compare_digest(source['profile'],expected),'Profile mismatch')
    f=FIXTURE(); catalogs,settings=common.versions(source,f)
    if kind=='browser':
        require(set(catalogs)=={1} and set(settings)=={0} and same(settings[0],f['settings']),'Unaccepted live version')
    snap=source['snapshot'];fields(snap,'catalog_version settings_revision progress')
    cv,sv=snap['catalog_version'],snap['settings_revision']
    require(engine.integer(cv,1,2**31-1) and cv in catalogs and engine.integer(sv,0,2**31-1) and sv in settings,'Missing snapshot version')
    rows=source['receipts'];require(type(rows) is list and len(rows)<=common.old.MAX_SESSIONS,'Invalid receipt registry')
    local=source['local']; targets={0,len(rows)}
    if local is not None:
        fields(local,'uid gen snapshot draft pending last archive')
        require(local['uid']==uid and engine.integer(local['gen'],1,2**53-1),'Local identity/generation mismatch')
        require(local['draft'] is None or local['pending'] is None,'Two unresolved items')
        require(type(local['archive']) is list and len(local['archive'])<=common.old.MAX_ARCHIVE,'Invalid archive')
        ls=local['snapshot'];fields(ls,'collection_id catalog_version settings progress revision cards')
        require(engine.integer(ls['revision'],0,len(rows)),'Unknown local revision');targets.add(ls['revision'])
        for a in [local['pending'],local['last'],*local['archive']]:
            if a is not None:
                n=a['request']['p_session']['base_revision']
                require(engine.integer(n,0,len(rows)),'Unknown local packet base');targets.add(n)
    p=copy.deepcopy(f['progress']);prefixes={};versions_at={};last_versions=(0,-1);expected_events=[]
    for i,r in enumerate(rows):
        if i in targets: prefixes[i]=p;versions_at[i]=last_versions
        fields(r,'owner_id collection_id session_id revision request summary committed_at')
        require(r['owner_id']==uid and r['collection_id']==COLLECTION and same(r['revision'],i+1),'Foreign or unordered receipt')
        committed=common.timestamp(r['committed_at']);require(committed<=captured,'Receipt after capture')
        q=r['request'];fields(q,'session catalog_version settings_revision temporary_attempt_cap')
        t=q['session'];require(r['session_id']==t['session_id'],'Receipt ID mismatch')
        v=(q['catalog_version'],q['settings_revision'])
        require(all(engine.integer(n,0,2**31-1) for n in v) and all(a>=b for a,b in zip(v,last_versions)),'Regressing historical version')
        require(v[1] in settings,'Unknown historical settings')
        require(engine.valid_day(t['date'])<=committed.astimezone(ZoneInfo(settings[v[1]]['timezone'])).date().isoformat(),'Future review in receipt')
        p=common.step(p,q,catalogs,settings)
        require(same(r['summary'],p['sessions'][-1]),'Receipt summary mismatch')
        expected_events.extend(dict(owner_id=uid,collection_id=COLLECTION,session_id=t['session_id'],ordinal=j,card_id=e['card_id'],direction=e['direction'],pass_=e['pass'],rating=e['rating'],review_date=t['date']) for j,e in enumerate(t['events'],1))
        last_versions=v
    prefixes[len(rows)]=p;versions_at[len(rows)]=last_versions
    require(cv>=last_versions[0] and sv>=last_versions[1] and same(p,snap['progress']),'Cloud snapshot/receipt mismatch')
    events=source['cloud_events'];require(type(events) is list and len(events)==len(expected_events),'Cloud event count mismatch')
    for e in expected_events:e['pass']=e.pop('pass_')
    for e in events: fields(e,'owner_id collection_id session_id ordinal card_id direction pass rating review_date')
    order=lambda e:(e['session_id'],e['ordinal'])
    require(same(sorted(events,key=order),sorted(expected_events,key=order)),'Cloud event ledger mismatch')
    if local is not None:
        ls=local['snapshot'];n=ls['revision'];lp=prefixes[n];lc,lsv=ls['catalog_version'],ls['settings']['revision']
        require(ls['collection_id']==COLLECTION and engine.integer(lc,1,cv) and lc in catalogs and engine.integer(lsv,0,sv) and lsv in settings,'Unknown local version')
        require(lc>=versions_at[n][0] and lsv>=versions_at[n][1] and same(ls['cards'],catalogs[lc]) and same(ls['settings'],settings[lsv]) and same(ls['progress'],lp),'Local snapshot not exact historical prefix')
        d=local['draft'];seen=set()
        if d is not None:
            fields(d,'id day base_revision catalog_version settings_revision queue cap events')
            common.old.session_id(d['id']);engine.valid_day(d['day'])
            require(all(a['session_id']!=d['id'] for a in p['sessions']),'Draft already committed')
            t=dict(session_id=d['id'],date=d['day'],events=d['events'])
            queue,cap=queue_replay(catalogs[lc],settings[lsv],lp,t)
            require(same(d,dict(id=d['id'],day=d['day'],base_revision=n,catalog_version=lc,settings_revision=lsv,queue=queue,cap=cap,events=d['events'])),'Draft mismatch')
            seen.add(d['id'])
        for mode,packet in [('pending',local['pending']),('last',local['last']),*[( 'archive',a) for a in local['archive']]]:
            if packet is None:
                require(mode!='archive','Null archive entry');continue
            fields(packet,'request candidate '+('receipt' if mode=='last' else 'conflict'))
            q=packet_request(packet['request']);t=q['session'];base=t['base_revision'];sid=t['session_id']
            require(sid not in seen,'Duplicate local session');seen.add(sid)
            candidate=common.step(prefixes[base],q,catalogs,settings)
            queue_replay(catalogs[q['catalog_version']],settings[q['settings_revision']],prefixes[base],t,q['temporary_attempt_cap'])
            require(same(candidate,packet['candidate']),'Local candidate mismatch')
            if mode=='last':
                require(base<n and same(q,rows[base]['request']) and packet['receipt'] in ('applied','already_applied'),'Last receipt mismatch')
            else:
                common.old.conflict(packet['conflict'])
                require((mode=='archive' and packet['conflict'] is not None and base<=n) or (mode=='pending' and base==n and q['catalog_version']==lc and q['settings_revision']==lsv),'Invalid pending/archive base')
    return source

def pending_status(source):
    local=source['local']
    if not local or local['pending'] is None:return 'none'
    q=packet_request(local['pending']['request']); t=q['session']; rows=source['receipts']
    found=[r for r in rows if r['session_id']==t['session_id']]
    if found:return 'already_committed' if same(found[0]['request'],q) else 'session_id_conflict'
    return 'uncommitted' if t['base_revision']==len(rows) else 'stale_manual_review'

def encrypt(source,key,expected):
    validate(source,expected)
    require(type(key) is bytes and len(key)==32,'Invalid key')
    nonce=os.urandom(12)
    header=dict(format=FORMAT,version=2,algorithm='AES-256-GCM',project_id=PROJECT,origin=ORIGIN,backup_id=str(uuid.uuid4()),created_at=datetime.now(timezone.utc).isoformat(),nonce=nonce.hex())
    payload=canon(dict(source=source,sha256=sha(source)));require(len(payload)<=MAX,'Payload too large')
    ct=AESGCM(key).encrypt(nonce,payload,canon(header))
    return dict(header=header,ciphertext=base64.b64encode(ct).decode('ascii'),sha256=hashlib.sha256(ct).hexdigest())

def decrypt(backup,key,expected,expected_build=BUILD):
    require(type(key) is bytes and len(key)==32,'Invalid key')
    fields(backup,'header ciphertext sha256');h=backup['header'];fields(h,'format version algorithm project_id origin backup_id created_at nonce')
    require(h['format']==FORMAT and same(h['version'],2) and h['algorithm']=='AES-256-GCM' and h['project_id']==PROJECT and h['origin']==ORIGIN,'Wrong backup environment')
    u=uuid.UUID(h['backup_id']);require(u.version==4 and str(u)==h['backup_id'],'Invalid backup ID');common.timestamp(h['created_at'])
    require(type(h['nonce']) is str and re.fullmatch(r'[0-9a-f]{24}',h['nonce']),'Invalid nonce')
    require(type(backup['ciphertext']) is str and len(backup['ciphertext'])<=WIRE,'Invalid ciphertext')
    ct=base64.b64decode(backup['ciphertext'],validate=True)
    require(16<=len(ct)<=MAX+16 and type(backup['sha256']) is str and hmac.compare_digest(hashlib.sha256(ct).hexdigest(),backup['sha256']),'Ciphertext SHA-256 mismatch')
    raw=AESGCM(key).decrypt(bytes.fromhex(h['nonce']),ct,canon(h))
    obj=json.loads(raw.decode('utf-8'),object_pairs_hook=engine.unique,parse_constant=lambda _:require(False,'Invalid JSON'))
    fields(obj,'source sha256');require(type(obj['sha256']) is str and hmac.compare_digest(sha(obj['source']),obj['sha256']),'Payload hash mismatch')
    return validate(obj['source'],expected,expected_build)

def assess(saved,current,expected):
    validate(saved,expected);validate(current,expected)
    require(saved['capture_kind']==current['capture_kind'],'Different capture kinds')
    x,y=saved['receipts'],current['receipts'];n=min(len(x),len(y));rel='divergent'
    compatible=same(x[:n],y[:n])
    for key,index in [('catalogs','version'),('settings','revision')]:
        shared={r[index]:r['document'] for r in saved[key]}
        compatible=compatible and all(r[index] not in shared or same(shared[r[index]],r['document']) for r in current[key])
    if compatible:
        if len(x)==len(y):rel='same' if same(saved['snapshot'],current['snapshot']) else 'divergent'
        else:rel='older' if len(x)<len(y) else 'newer'
    local_equal=same(saved['local'],current['local'])
    exact=all(same(saved[k],current[k]) for k in saved if k!='captured_at')
    return dict(relation=rel,local_equal=local_equal,exact=exact,saved_pending=pending_status(saved),current_pending=pending_status(current),decision='identical' if exact else 'manual_review_only',live_write=False)

def restore(backup,key,expected,directory,expected_build=BUILD):
    source=decrypt(backup,key,expected,expected_build)
    out=Path(directory);out.mkdir(mode=0o700,parents=False,exist_ok=False)
    require(out.stat().st_mode & 0o077==0,'Private restore directory required')
    common.write_private(out/'restored-source.json',canon(source)+b'\n')
    require(same(validate(common.read_json(out/'restored-source.json'),expected,expected_build),source),'Restore readback mismatch')
    return source

def summary(source):
    p=source['snapshot']['progress'];l=source['local']
    return dict(capture_kind=source['capture_kind'],revision=p['revision'],receipts=len(source['receipts']),events=len(source['cloud_events']),catalog_versions=len(source['catalogs']),settings_versions=len(source['settings']),local_revision=l['snapshot']['revision'] if l else None,draft=bool(l and l['draft']),pending=pending_status(source),archived=len(l['archive']) if l else 0,live_write=False)

def main():
    parser=argparse.ArgumentParser(description=__doc__);sub=parser.add_subparsers(dest='command',required=True)
    q=sub.add_parser('keygen');q.add_argument('key')
    q=sub.add_parser('profile');q.add_argument('uid')
    for cmd in ('pack','verify','restore','compare'):
        q=sub.add_parser(cmd);q.add_argument('--key',required=True);q.add_argument('--profile',required=True);q.add_argument('input')
        if cmd in ('pack','restore','compare'):q.add_argument('output')
    a=parser.parse_args()
    try:
        if a.command=='keygen':common.keygen(a.key);result={'created':True}
        elif a.command=='profile':result={'profile':profile_for(a.uid)}
        else:
            k=common.load_key(a.key)
            if a.command=='pack':
                b=encrypt(common.read_json(a.input),k,a.profile)
                common.write_private(a.output,canon(b)+b'\n')
                result=summary(decrypt(common.read_json(a.output,WIRE),k,a.profile))
            else:
                b=common.read_json(a.input,WIRE);x=decrypt(b,k,a.profile)
                if a.command=='restore':x=restore(b,k,a.profile,a.output)
                result=summary(x) if a.command!='compare' else assess(x,common.read_json(a.output),a.profile)
        print(json.dumps(result))
    except (ValueError,TypeError,KeyError,AttributeError,IndexError,OverflowError,OSError,InvalidTag,RecursionError) as e:
        print('STOP: '+type(e).__name__,file=sys.stderr);return 1
    return 0
if __name__=='__main__':sys.exit(main())
