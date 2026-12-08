"""DEV-only adapter: validated Agent Bridge packets and plugin SQL.
No network calls, credentials, or writes to progress.json.
Caller must confirm project lalepro-dev and explicit profile selection.
"""
import json, hashlib, uuid, re
import agent_bridge as bridge
import engine
PROJECT_ID = 'mbciqpgsyxgamdxxlwtw'
COLLECTION = 'DEV-041'

def check(ok, msg):
    if not ok: raise ValueError(msg)

def pg_canonical(x):
    if isinstance(x, dict):
        return {k: pg_canonical(x[k]) for k in sorted(x, key=lambda k: (len(k.encode()), k.encode()))}
    if isinstance(x, list): return [pg_canonical(i) for i in x]
    return x

def pg_digest(x):
    return hashlib.md5(json.dumps(pg_canonical(x), ensure_ascii=False, allow_nan=False).encode()).hexdigest()

def prepare(snapshot, anchor, suffix, day, cap=10):
    check(__debug__, 'Do not run with -O')
    check(str(uuid.UUID(anchor)) == anchor and re.fullmatch('[a-f0-9]{8}', suffix), 'Invalid profile selector')
    c,s,p=(snapshot[k] for k in ('cards','settings','progress'))
    check(c['collection_id']==p['collection_id']==COLLECTION, 'DEV only')
    check(any(x['session_id']==anchor for x in p['sessions']), 'Browser anchor missing')
    check(snapshot['catalog_version']==1 and s['revision']==0, 'Unreviewed version')
    packet=bridge.prepare(c,s,p,day,cap)
    return {'project_id':PROJECT_ID,'collection_id':COLLECTION,'profile_suffix':suffix,'anchor':anchor,'catalog_version':snapshot['catalog_version'],'settings_revision':s['revision'],'packet':packet,'fingerprint':bridge.fingerprint(snapshot,anchor,suffix)}

def request(snapshot,bundle,events,confirmed_suffix):
    check(bundle['project_id']==PROJECT_ID and bundle['collection_id']==COLLECTION and confirmed_suffix==bundle['profile_suffix'], 'Explicit DEV profile confirmation required')
    check(bundle['fingerprint']==bridge.fingerprint(snapshot,bundle['anchor'],confirmed_suffix),'Snapshot changed')
    c,s,p=(snapshot[k] for k in ('cards','settings','progress'))
    check(c['collection_id']==p['collection_id']==COLLECTION,'DEV only')
    check(bundle['catalog_version']==snapshot['catalog_version'] and bundle['settings_revision']==s['revision'],'Version changed')
    packet=bundle['packet']; candidate=bridge.candidate(c,s,p,packet,events)
    plan=packet['plan']; session={k:plan[k] for k in ('session_id','date','base_revision')};session['events']=events
    return {'p_collection':COLLECTION,'p_catalog_version':bundle['catalog_version'],'p_settings_revision':bundle['settings_revision'],'p_session':session,'p_cap':packet['temporary_attempt_cap']},candidate

def sql_for_commit(bundle,req,expected_progress):
    # This is explicitly a DEV administrator simulation, NOT end-user authentication.
    # The plugin must execute the WHOLE transaction, not statements independently.
    check(bundle['project_id']==PROJECT_ID and bundle['collection_id']==req['p_collection']==COLLECTION,'DEV only')
    anchor=str(uuid.UUID(bundle['anchor'])); suffix=bundle['profile_suffix']
    check(re.fullmatch('[a-f0-9]{8}',suffix),'Invalid selector')
    check(req['p_session']['session_id']==bundle['packet']['plan']['session_id'],'Wrong session')
    h=json.dumps(req,ensure_ascii=False,allow_nan=False).encode().hex()
    digest=pg_digest(expected_progress)
    return f"""begin;
do $guard$
declare u uuid; n int;
begin
 select count(*),min(owner_id::text)::uuid into n,u from public.lp_sessions where collection_id='DEV-041' and session_id='{anchor}' and right(owner_id::text,8)='{suffix}';
 if n<>1 then raise exception 'DEV_PROFILE_NOT_UNIQUE'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 perform set_config('lp.dev_uid',u::text,true);
end $guard$;
set local role authenticated;
do $commit$
declare r jsonb:=convert_from(decode('{h}','hex'),'UTF8')::jsonb; x jsonb;
begin
 if auth.uid() is distinct from current_setting('lp.dev_uid')::uuid then raise exception 'DEV_CONTEXT_MISMATCH'; end if;
 x:=public.lp_commit_session('DEV-041',(r->>'p_catalog_version')::int,(r->>'p_settings_revision')::int,r->'p_session',(r->>'p_cap')::int);
 if x->>'status' not in ('applied','already_applied') then raise exception 'BAD_RECEIPT'; end if;
 if md5((x->'progress')::text)<>'{digest}' then raise exception 'CANDIDATE_MISMATCH'; end if;
 perform set_config('lp.dev_receipt',jsonb_build_object('status',x->>'status','revision',x->'progress'->>'revision','progress_md5',md5((x->'progress')::text))::text,true);
end $commit$;
reset role;
select current_setting('lp.dev_receipt')::jsonb as receipt;
commit;"""
