import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
const origin='https://dlnvoxuvsrhbpygixhsa.supabase.co';
const key=process.env.PERSONAL_QA_PUBLISHABLE_KEY;
assert(key?.startsWith('sb_publishable_'),'Use only personal publishable API key');
const passwords=['A','B','C'].map(x=>process.env['PERSONAL_QA_'+x+'_PASSWORD']);
assert(passwords.every(p=>p&&p.length>=16)&&new Set(passwords).size===3,'Three distinct QA passwords, at least 16 characters, required');
const live=[];
const ttlViolations=[];
// Operator-approved standard JWT maximum for browser-only personal pilot.
const MAX_JWT_SECONDS=3600;
const preflightOnly=process.env.QA_PREFLIGHT_ONLY==='1';
async function req(path,token,method='GET',body){
 const h={apikey:key,'Content-Type':'application/json'};
 if(token)h.Authorization='Bearer '+token;
 const r=await fetch(origin+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const raw=await r.text();let data=null;
 try{data=JSON.parse(raw)}catch{}
 return {status:r.status,ok:r.ok,data};
}
function ok(r,label){assert(r.ok,label+' HTTP '+r.status);return r.data}
function denied(r,label){assert([401,403].includes(r.status),label+' unexpected HTTP '+r.status)}
function noRows(r,label){assert(r.ok&&Array.isArray(r.data)&&r.data.length===0,label+' expected empty RLS result')}
async function login(letter,password){
 const email='pilot-qa-'+letter.toLowerCase()+'@lalepro.example';
 const x=ok(await req('/auth/v1/token?grant_type=password',null,'POST',{email,password}),'Login '+letter);
 // Register token for logout before any subsequent assertion, including TTL.
 const a={id:x.user?.id,token:x.access_token,refresh:x.refresh_token};
 if(typeof a.token==='string'&&a.token)live.push(a);
 assert(x.user?.email===email&&x.user?.id&&x.access_token,'Unexpected identity');
 const claims=JSON.parse(Buffer.from(x.access_token.split('.')[1],'base64url'));
 assert(claims.iss===origin+'/auth/v1'&&claims.sub===x.user.id&&claims.aud==='authenticated'&&claims.role==='authenticated'&&claims.is_anonymous===false&&claims.session_id&&!Object.hasOwn(claims,'client_id'),'Unexpected real token contract');
 assert(Number.isInteger(claims.exp)&&Number.isInteger(claims.iat)&&claims.exp>claims.iat,'Invalid JWT timestamps');
 const ttl=claims.exp-claims.iat;
 console.log('JWT lifetime '+letter+': '+ttl+' seconds');
 if(ttl>MAX_JWT_SECONDS){ttlViolations.push(letter);console.log('FAIL security configuration: JWT lifetime exceeds '+MAX_JWT_SECONDS+' seconds');}
 return a;
}
const tables=['lp_collections','lp_learning','lp_sessions','lp_review_events','lp_settings_history'];
const rest=(table,query='')=>'/rest/v1/'+table+'?select=*'+query;
const rpc='/rest/v1/rpc/lp_commit_session';
const invalid={p_collection:'DEV-041',p_catalog_version:1,p_settings_revision:0,p_session:{},p_cap:null};
async function logOut(a,scope='local'){const r=await req('/auth/v1/logout?scope='+scope,a.token,'POST',{});assert(r.ok,'Logout HTTP '+r.status)}
try{
 // GET settings is a public Auth endpoint. Verify anonymous sign-ins disabled.
 const config=ok(await req('/auth/v1/settings',null),'Auth settings');
 console.log('Auth configuration: signup_disabled='+String(config.disable_signup===true)+' anonymous_disabled='+String(config.external?.anonymous_users===false)+' email_enabled='+String(config.external?.email===true));
 assert(config.disable_signup===true,'Public signup is not disabled');
 assert(config.external?.anonymous_users===false,'Anonymous sign-in not disabled');
 assert(config.external?.email===true,'Email provider not enabled');
 for(const [name,value] of Object.entries(config.external))if(!['email','anonymous_users'].includes(name))assert(value===false,'Unexpected enabled provider: '+name);
 assert(config.mailer_autoconfirm===false,'Email confirmation not required');
 assert(config.saml_enabled!==true&&config.passkeys_enabled!==true,'Unexpected SAML/passkey provider');
 console.log('PASS public Auth configuration');
 for(const t of tables)denied(await req(rest(t),null),'Anonymous '+t);
 denied(await req(rpc,null,'POST',invalid),'Anonymous RPC');
 console.log('PASS anonymous REST/RPC denial');
 const a=await login('A',passwords[0]),b=await login('B',passwords[1]),c=await login('C',passwords[2]);
 assert(new Set([a.id,b.id,c.id]).size===3,'Duplicate identities');
 console.log('PASS three distinct real synthetic identities');
 if(preflightOnly){
  console.log('PREFLIGHT ONLY: no lesson writes; guarded operator seed and full acceptance still required');
 }else{
 for(const who of [a,b]){
  const own=ok(await req(rest('lp_learning'),who.token),'Own profile');
  assert(own.length===1&&own[0].owner_id===who.id&&own[0].collection_id==='DEV-041','Unexpected profile');
  const history=ok(await req(rest('lp_settings_history'),who.token),'Own history');
  assert(history.length===1&&history[0].owner_id===who.id,'Unexpected history');
  for(const other of [a,b].filter(x=>x!==who))
   for(const t of tables.filter(x=>x!=='lp_collections'))noRows(await req(rest(t,'&owner_id=eq.'+other.id),who.token),'Cross-owner '+t);
  denied(await req('/rest/v1/lp_learning?owner_id=eq.'+who.id,who.token,'PATCH',{revision:0}),'Direct update');
  denied(await req('/rest/v1/lp_learning?owner_id=eq.'+who.id,who.token,'DELETE'),'Direct delete');
 }
 for(const t of tables)noRows(await req(rest(t),c.token),'Nonmember '+t);
 denied(await req(rpc,c.token,'POST',invalid),'Nonmember RPC');
 console.log('PASS real A/B isolation, C denial and direct mutation denial');
 const rows=ok(await req(rest('lp_learning'),a.token),'A snapshot');
 const p=rows[0];assert(p.revision<20&&p.progress.note==='Synthetic test only','Fixture budget or synthetic marker');
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:p.settings.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 // Select first eligible unreviewed forward card, consistent with pinned fixture.
 const cat=ok(await req(rest('lp_collections'),a.token),'Catalog');
 assert(cat.length===1&&cat[0].collection_id==='DEV-041','Unexpected catalog');
 const card=cat[0].document.cards.find(x=>!Object.hasOwn(p.progress.states,x.id+':es-ru'));
 assert(card&&card.source==='synthetic_test','QA fixture exhausted');
 const session={session_id:randomUUID(),date:day,base_revision:p.revision,events:[{card_id:card.id,direction:'es-ru',pass:1,rating:'known'}]};
 const packet={p_collection:'DEV-041',p_catalog_version:1,p_settings_revision:0,p_session:session,p_cap:null};
 const saved=ok(await req(rpc,a.token,'POST',packet),'Commit');
 assert(saved.status==='applied'&&saved.progress.revision===p.revision+1,'Commit parity');
 const retry=ok(await req(rpc,a.token,'POST',packet),'Retry');
 assert(retry.status==='already_applied'&&retry.progress.revision===p.revision+1,'Idempotency');
 const receipt=ok(await req(rest('lp_sessions','&session_id=eq.'+session.session_id),a.token),'Receipt');
 assert(receipt.length===1&&receipt[0].owner_id===a.id,'Receipt parity');
 noRows(await req(rest('lp_sessions','&session_id=eq.'+session.session_id),b.token),'Cross-user receipt');
 const stale=await req(rpc,a.token,'POST',{...packet,p_session:{...session,session_id:randomUUID()}});
 assert(!stale.ok&&stale.data?.message==='STALE_REVISION','Stale revision not rejected');
 console.log('PASS real commit, receipt, exact retry, stale rejection');
 const tampered=a.token.split('.');const modified=JSON.parse(Buffer.from(tampered[1],'base64url'));modified.sub=b.id;tampered[1]=Buffer.from(JSON.stringify(modified)).toString('base64url');
 denied(await req(rest('lp_learning'),tampered.join('.')),'Tampered JWT');
 console.log('PASS forged identity rejection');
 await logOut(a);
 live.splice(live.indexOf(a),1);
 for(const t of tables){
  const after=await req(rest(t),a.token);
  if(after.ok)noRows(after,'Revoked session '+t);else denied(after,'Revoked session '+t);
 }
 denied(await req(rpc,a.token,'POST',packet),'Revoked session RPC');
 assert(typeof a.refresh==='string'&&a.refresh.length>0,'Missing refresh token');
 const refreshed=await req('/auth/v1/token?grant_type=refresh_token',null,'POST',{refresh_token:a.refresh});
 assert([400,401,403].includes(refreshed.status)&&!refreshed.data?.access_token,'Revoked refresh token accepted or unexpected response');
 console.log('PASS real logout, old bearer denial on all five tables and RPC, refresh denied');
 // Only the dedicated synthetic A account: revoke any older sessions from failed runs.
 const anew=await login('A',passwords[0]);
 assert(anew.id===a.id,'Reauthentication identity mismatch');
 assert(ok(await req(rest('lp_learning'),anew.token),'A reauthentication').length===1,'Reauthentication failed');
 await logOut(anew,'global');
 live.splice(live.indexOf(anew),1);
 const globalAfter=await req(rest('lp_learning'),anew.token);
 if(globalAfter.ok)noRows(globalAfter,'Global logout');else denied(globalAfter,'Global logout');
 denied(await req(rpc,anew.token,'POST',packet),'Global logout RPC');
 console.log('PASS A reauthentication and global logout of synthetic A only');
 assert(ok(await req(rest('lp_learning'),b.token),'B remains active').length===1,'B session affected');
 console.log('PASS independent session remains active');
 }
}finally{
 for(const a of live){try{await logOut(a)}catch{console.log('WARN logout cleanup failed; operator must revoke QA sessions');process.exitCode=1}}
}

assert(ttlViolations.length===0,'JWT lifetime exceeds '+MAX_JWT_SECONDS+' seconds for QA '+ttlViolations.join(',')+'; acceptance remains blocked');
console.log('PASS standard JWT lifetime gate');
