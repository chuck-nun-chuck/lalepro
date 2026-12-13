#!/usr/bin/env python3
"""Generate reviewed educational catalog and empty synthetic profile seed SQL.
Output only; no DB connection. Not authorized for hosted application.
"""
import json,sys,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def lit(x):return "'"+json.dumps(x,ensure_ascii=False,separators=(",",":")).replace("'","''")+"'::jsonb"
p=ROOT/"content/accepted/f4-v2/catalog_candidate_v2.json"
assert hashlib.sha256(p.read_bytes()).hexdigest()=="07f377279698bba18342b2fe029924c72110cafd836ab16965bcac59a00697bd"
catalog=json.loads(p.read_bytes());settings=json.loads((ROOT/"settings.json").read_bytes())
progress=dict(schema_version=1,revision=0,collection_id="ES-CAFE-A1",states={},review_log=[],sessions=[],note="Synthetic learning QA only")
print("""-- QA candidate only. Explicit operator approval required before hosted application.
begin;
do $guard$
begin
 if exists(select 1 from public.lp_collections where collection_id='ES-CAFE-A1') or exists(select 1 from public.lp_learning where collection_id='ES-CAFE-A1') then raise exception 'DO_NOT_RESET_EXISTING_LEARNING'; end if;
 if (select count(*) from auth.users)<>3 or (select count(*) from lalepro_private.pilot_members where enabled)<>2 or (select count(*) from auth.users u join lalepro_private.pilot_members m on m.owner_id=u.id and m.enabled where email in ('pilot-qa-a@lalepro.example','pilot-qa-b@lalepro.example') and email_confirmed_at is not null and not is_anonymous and deleted_at is null and (banned_until is null or banned_until<=now()))<>2 then raise exception 'QA_ONLY'; end if;
 if (select count(*) from auth.users where email='pilot-qa-c@lalepro.example')<>1 then raise exception 'QA_ONLY'; end if;
end $guard$;
""")
print("insert into public.lp_collections values('ES-CAFE-A1',2,"+lit(catalog)+");")
print("insert into public.lp_learning(owner_id,collection_id,catalog_version,settings,progress) select u.id,'ES-CAFE-A1',2,"+lit(settings)+","+lit(progress)+" from auth.users u where u.email in ('pilot-qa-a@lalepro.example','pilot-qa-b@lalepro.example');")
print("commit;")
