import assert from 'node:assert/strict';
const api='https://dlnvoxuvsrhbpygixhsa.supabase.co';
const email='pilot-qa-b@lalepro.example',password=process.env.PERSONAL_QA_B_PASSWORD,key=process.env.PERSONAL_QA_PUBLISHABLE_KEY;
const sid='52bc87ab-3f9c-48eb-bbff-fbde39d86e7d';
assert(key?.startsWith('sb_publishable_')&&password?.length>=16,'Dedicated QA-B credentials required');
const tables=['lp_collections','lp_learning','lp_sessions','lp_review_events','lp_settings_history'];
let token=null,refresh=null,uid=null,revoked=false,failed=false,stage='login';
async function req(path,bearer,method='GET',body){
 const h={apikey:key,'content-type':'application/json'};if(bearer)h.authorization='Bearer '+bearer;
 const r=await fetch(api+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
 return {ok:r.ok,status:r.status,data:await r.json().catch(()=>null)};
}
async function login(){
 const r=await req('/auth/v1/token?grant_type=password',null,'POST',{email,password});
 assert(r.ok,'Password grant failed');const a=r.data;token=a?.access_token;refresh=a?.refresh_token;uid=a?.user?.id;
 assert(a?.user?.email===email&&token&&refresh&&uid,'Wrong identity');
 const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url'));
 assert(claims.sub===uid&&claims.iss===api+'/auth/v1'&&claims.aud==='authenticated'&&claims.role==='authenticated'&&claims.is_anonymous===false&&claims.session_id&&!Object.hasOwn(claims,'client_id')&&claims.exp>claims.iat&&claims.exp-claims.iat<=3600,'Wrong token claims');
}
async function logout(){
 const r=await req('/auth/v1/logout?scope=global',token,'POST',{});assert(r.ok,'Global logout failed');revoked=true;
}
try{
 await login();
 stage='receipt';
 const p=await req('/rest/v1/lp_learning?select=*',token);
 assert(p.ok&&p.data.length===1&&p.data[0].owner_id===uid&&p.data[0].revision===3&&p.data[0].progress.note==='Synthetic test only','Wrong synthetic baseline');
 const rows=await req('/rest/v1/lp_sessions?session_id=eq.'+sid+'&select=*',token);
 assert(rows.ok&&rows.data.length===1,'Missing exact receipt');
 const r=rows.data[0],q=r.request,t=q.session;
 assert(r.owner_id===uid&&r.collection_id==='DEV-041'&&r.revision===3&&q.catalog_version===1&&q.settings_revision===0&&q.temporary_attempt_cap===null&&t.session_id===sid&&t.base_revision===2&&t.date==='2026-12-09','Receipt contract mismatch');
 assert.deepEqual(t.events,[{card_id:'DEV-003',direction:'es-ru',rating:'hard',pass:1}]);
 assert.deepEqual(r.summary,p.data[0].progress.sessions[2]);
 const ev=await req('/rest/v1/lp_review_events?session_id=eq.'+sid+'&select=*',token);
 assert(ev.ok&&ev.data.length===1&&ev.data[0].owner_id===uid&&ev.data[0].card_id==='DEV-003'&&ev.data[0].rating==='hard'&&ev.data[0].pass===1&&ev.data[0].ordinal===1,'Event ledger mismatch');
 console.log('PASS exact physical iPhone receipt and single event, QA-B revision 3');
 stage='global logout';await logout();
 console.log('PASS global logout of synthetic B only');
 stage='revoked token tests';
 for(const table of tables){
  const x=await req('/rest/v1/'+table+'?select=*',token);
  assert([401,403].includes(x.status)||x.ok&&Array.isArray(x.data)&&x.data.length===0,'Revoked bearer still reads '+table);
 }
 // Exact already-stored packet, not a new lesson. If authorization regresses, retry remains idempotent.
 const packet={p_collection:'DEV-041',p_catalog_version:q.catalog_version,p_settings_revision:q.settings_revision,p_session:t,p_cap:q.temporary_attempt_cap};
 const old=await req('/rest/v1/rpc/lp_commit_session',token,'POST',packet);
 assert([401,403].includes(old.status),'Revoked bearer accepted by RPC');
 const re=await req('/auth/v1/token?grant_type=refresh_token',null,'POST',{refresh_token:refresh});
 assert([400,401,403].includes(re.status)&&!re.data?.access_token,'Revoked refresh token accepted');
 console.log('PASS revoked bearer denied on five tables and exact existing RPC; refresh denied');
}catch(_){failed=true;console.log('FAIL f6 cleanup '+stage+' (details suppressed)')}
finally{
 if(token&&!revoked){try{await logout();console.log('PASS fallback global logout QA-B')}catch(_){failed=true;console.log('FAIL fallback global logout QA-B')}}
}
assert(!failed,'Physical acceptance server cleanup failed');
