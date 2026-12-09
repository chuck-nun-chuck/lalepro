import assert from 'node:assert/strict';
const api='https://dlnvoxuvsrhbpygixhsa.supabase.co',key=process.env.PERSONAL_QA_PUBLISHABLE_KEY,password=process.env.PERSONAL_QA_B_PASSWORD,email='pilot-qa-b@lalepro.example';
assert(key?.startsWith('sb_publishable_')&&password?.length>=16,'Dedicated QA credentials required');
let live=[],failed=false;
async function req(path,token,method='GET',body){const h={apikey:key,'content-type':'application/json'};if(token)h.authorization='Bearer '+token;const r=await fetch(api+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});return {ok:r.ok,status:r.status,data:await r.json().catch(()=>null)}}
async function login(){const r=await req('/auth/v1/token?grant_type=password',null,'POST',{email,password});assert(r.ok,'Login failed');const a=r.data;if(a?.access_token)live.push(a);assert(a.user?.email===email&&a.refresh_token,'Wrong QA identity');return a}
async function out(a,scope){const r=await req('/auth/v1/logout?scope='+scope,a.access_token,'POST',{});assert(r.ok,'Logout failed')}
async function denied(a){for(const t of ['lp_collections','lp_learning','lp_sessions','lp_review_events','lp_settings_history']){const r=await req('/rest/v1/'+t+'?select=*',a.access_token);assert([401,403].includes(r.status)||r.ok&&Array.isArray(r.data)&&r.data.length===0,'Old bearer accepted '+t)}const r=await req('/auth/v1/token?grant_type=refresh_token',null,'POST',{refresh_token:a.refresh_token});assert([400,401,403].includes(r.status)&&!r.data?.access_token,'Old refresh accepted')}
try{const a=await login(),b=await login();assert(a.user.id===b.user.id,'Wrong identity');const before=await req('/rest/v1/lp_learning?select=revision,progress',b.access_token);assert(before.ok&&before.data.length===1&&before.data[0].revision===3&&before.data[0].progress.note==='Synthetic test only','Wrong baseline');
 await out(b,'others');await denied(a);const after=await req('/rest/v1/lp_learning?select=revision,progress',b.access_token);assert(after.ok&&JSON.stringify(after.data)===JSON.stringify(before.data),'Current token affected or progress changed');
 console.log('PASS actual scope=others revokes previous bearer and refresh; current session unchanged');
 await out(b,'global');await denied(b);live=[];console.log('PASS actual global logout and revoked bearer/refresh denial; no learning writes');
}catch(_){failed=true;console.log('FAIL actual session policy (details suppressed)')}
finally{if(live.length){try{const a=await login();await out(a,'global');console.log('PASS fallback global cleanup')}catch(_){failed=true;console.log('FAIL global cleanup')}}}
assert(!failed,'Session policy acceptance failed');
