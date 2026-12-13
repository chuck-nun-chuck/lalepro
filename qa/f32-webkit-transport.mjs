import assert from 'node:assert/strict';
import {webkit} from 'playwright';
import {makeCutProxy} from './f32-cut-proxy.mjs';
const origin='https://lalepro-personal.pages.dev', api='https://dlnvoxuvsrhbpygixhsa.supabase.co', build='574757523a193e22ad74c4d0';
const key=process.env.PERSONAL_QA_PUBLISHABLE_KEY;
const passwords=Object.fromEntries(['A','B','C'].map(l=>[l,process.env['PERSONAL_QA_'+l+'_PASSWORD']]));
assert(key?.startsWith('sb_publishable_')&&Object.values(passwords).every(p=>p?.length>=16)&&new Set(Object.values(passwords)).size===3,'Dedicated personal QA secrets required');
const email=l=>'pilot-qa-'+l.toLowerCase()+'@lalepro.example';
const rpc=api+'/rest/v1/rpc/lp_commit_session';
const failures=[];
const used=new Set();
async function cleanup(letter){
 const r=await fetch(api+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'content-type':'application/json'},body:JSON.stringify({email:email(letter),password:passwords[letter]}),redirect:'error',signal:AbortSignal.timeout(20000)});
 assert(r.ok,'Cleanup login HTTP '+r.status);
 const a=await r.json();assert(a.user?.email===email(letter)&&a.access_token,'Cleanup identity mismatch');
 const out=await fetch(api+'/auth/v1/logout?scope=global',{method:'POST',headers:{apikey:key,authorization:'Bearer '+a.access_token},redirect:'error',signal:AbortSignal.timeout(20000)});
 assert(out.ok,'Global logout HTTP '+out.status);
 const old=await fetch(api+'/rest/v1/lp_learning?select=revision',{headers:{apikey:key,authorization:'Bearer '+a.access_token},redirect:'error',signal:AbortSignal.timeout(20000)});
 assert([401,403].includes(old.status)||old.ok&&Array.isArray(await old.clone().json())&&(await old.json()).length===0,'Cleanup bearer still usable');
}
try{
 for(const [name,driver,writer] of [['webkit-transport-cut',webkit,'B']]){
  let stage='launch',browser;const cut=await makeCutProxy();
  try{
   browser=await driver.launch({proxy:{server:cut.server}});const context=await browser.newContext({serviceWorkers:'allow'}),page=await context.newPage();
   const shell=()=>page.waitForFunction(()=>document.querySelector('#network')?.textContent.includes('кеш 6/6'),{},{timeout:60000});
   const report=()=>page.locator('#report').innerText();
   const rev=async()=>Number((await page.locator('#state').innerText()).match(/ревизия[^:]*:\s*(\d+)/i)?.[1]);
   async function load(){const r=await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});assert(r?.ok()&&page.url()===origin+'/','Unexpected origin/status');assert((await page.locator('header').innerText()).includes(build),'Unexpected browser build');await shell();await page.locator('#login').waitFor({state:'visible'});assert(!(await page.locator('#workspace').isVisible()),'Unauthenticated workspace');}
   async function login(letter,allowed=true){
    used.add(letter);
    await page.locator('#email').fill(email(letter));await page.locator('#password').fill(passwords[letter]);
    const response=page.waitForResponse(r=>r.url()===api+'/auth/v1/token?grant_type=password'&&r.request().method()==='POST',{timeout:30000});
    await page.locator('#loginButton').click();const r=await response;assert(r.ok(),'Password grant failed');const a=await r.json();
    assert(a.user?.email===email(letter)&&a.user.id&&a.access_token,'Wrong QA identity');
    const claims=JSON.parse(Buffer.from(a.access_token.split('.')[1],'base64url'));
    assert(claims.iss===api+'/auth/v1'&&claims.sub===a.user.id&&claims.session_id&&claims.role==='authenticated'&&claims.is_anonymous===false&&!Object.hasOwn(claims,'client_id')&&claims.exp>claims.iat&&claims.exp-claims.iat<=3600,'Wrong real token claims');
    await page.waitForFunction(()=>!document.querySelector('#loginButton').disabled&&/PASS Auth|STOP:/.test(document.querySelector('#report')?.textContent||''),{},{timeout:30000});
    assert((await report()).includes(allowed?'PASS Auth':'STOP: PILOT_ACCESS_DENIED'),'Unexpected admission result');
    assert.equal(await page.locator('#workspace').isVisible(),allowed);
    if(allowed)assert(await page.evaluate(uid=>rec.uid===uid&&auth.uid===uid&&rec.snapshot.progress.note==='Synthetic test only'&&rec.snapshot.cards.cards.every(c=>c.source==='synthetic_test'),a.user.id),'Synthetic profile mismatch');
    return a;
   }
   const headers=a=>({apikey:key,authorization:'Bearer '+a.access_token,'content-type':'application/json'});
   async function oldDenied(a){for(const table of ['lp_collections','lp_learning','lp_sessions','lp_review_events','lp_settings_history']){const r=await context.request.get(api+'/rest/v1/'+table+'?select=*',{headers:headers(a)});assert([401,403].includes(r.status())||r.ok()&&(await r.json()).length===0,'Old bearer still reads '+table)}}
   async function logout(a){await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});assert((await report()).includes('Серверный и локальный выход подтверждены.'),'Browser logout not confirmed');await oldDenied(a);}
   const probe=()=>page.evaluate(async()=>{try{return (await fetch('./release.json?qa-probe='+crypto.randomUUID(),{cache:'no-store',signal:AbortSignal.timeout(8000)})).ok}catch{return false}});
   async function disconnect(){
    assert(await probe(),'Online network probe failed');assert(cut.stats().accepted>0,'Proxy not used');
    cut.cut();assert.equal(await probe(),false,'Network reachable after cut');
   }
   async function restartOffline(){
    assert.equal(await probe(),false,'Network reachable before restart');
    const r=await page.reload({waitUntil:'domcontentloaded',timeout:30000});
    assert(r?.ok(),'Offline shell reload failed');await shell();
    await page.locator('#login').waitFor({state:'visible',timeout:10000});
    assert(!(await page.locator('#workspace').isVisible()),'Offline reload bypassed login');
    assert(await page.evaluate(()=>!!navigator.serviceWorker.controller),'Worker missing');
    assert.equal(await probe(),false,'Network reachable after restart');
    assert(cut.stats().denied>0,'No denied transport connection observed');
    console.log(name+': PASS offline shell restart with TCP transport cut');
   }
   stage='live shell';await load();console.log(name+': PASS exact build, service worker 6/6, login gate');
   stage='nonmember';const c=await login('C',false);await oldDenied(c);
   console.log(name+': PASS real nonmember browser denial');
   stage='writer login';const a=await login(writer);const before=await rev();
   assert(Number.isInteger(before)&&before>=0&&before<20,'Synthetic revision budget exhausted');
   assert(await page.evaluate(()=>plan(rec.snapshot.cards,rec.snapshot.settings,rec.snapshot.progress,dayIn(rec.snapshot.settings.timezone),'qa-f32-preflight').first_pass.length>=2),'Insufficient planned synthetic cards');
   stage='offline draft/outbox';
   await page.locator('#start').click();await page.locator('#reveal').waitFor({state:'visible'});
   await disconnect();
   await page.locator('#reveal').click();await page.locator('[data-rating="known"]').click();
   await page.waitForFunction(()=>document.querySelector('#detail')?.textContent.includes('Черновик: 1 оценок'));
   await restartOffline();cut.restore();assert(await probe(),'Network did not reconnect');
   const resumed=await login(writer);assert.equal(resumed.user.id,a.user.id);await page.waitForFunction(()=>document.querySelector('#detail')?.textContent.includes('Черновик: 1 оценок'));
   await disconnect();await page.locator('#finish').click();await page.locator('#pending').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('Очередь сохранена:')&&!document.querySelector('#logout')?.disabled,{},{timeout:30000});
   const packet=await page.evaluate(()=>rec.pending.request);
   assert(packet.p_collection==='DEV-041'&&packet.p_session.events.length===1&&packet.p_session.base_revision===before,'Wrong synthetic packet');
   assert.equal(await rev(),before);
   const storage=await page.evaluate(async()=>{const record=await readLocal(auth.uid);const raw=JSON.stringify(record);return {local:localStorage.length,session:sessionStorage.length,hasToken:raw.includes(auth.token),pending:!!record.pending,cache:(await caches.keys()).every(n=>n.startsWith('lalepro-personal-f32-'))}});
   assert(storage.local===0&&storage.session===0&&!storage.hasToken&&storage.pending&&storage.cache,'Storage boundary failed');
   console.log(name+': PASS offline durable outbox, no bearer in local record/storage, separate cache');
   stage='restart and real RPC';await restartOffline();cut.restore();assert(await probe(),'Network did not reconnect');
   const commitPromise=page.waitForResponse(r=>r.url()===rpc&&r.request().method()==='POST',{timeout:45000});
   const anew=await login(writer);assert.equal(anew.user.id,a.user.id);
   const committed=await commitPromise;assert(committed.ok(),'Commit HTTP failed');
   const result=await committed.json();assert.equal(result.status,'applied');assert.equal(result.progress.revision,before+1);
   assert.deepEqual(committed.request().postDataJSON(),packet);
   await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('PASS RPC applied'),{},{timeout:30000});
   assert.equal(await rev(),before+1);assert(!(await page.locator('#pending').isVisible()),'Confirmed queue not cleared');
   const retry=await context.request.post(rpc,{headers:headers(anew),data:packet});assert(retry.ok(),'Retry HTTP failed');const replay=await retry.json();assert.equal(replay.status,'already_applied');assert.equal(replay.progress.revision,before+1);
   const receipt=await context.request.get(api+'/rest/v1/lp_sessions?session_id=eq.'+packet.p_session.session_id+'&select=owner_id,revision',{headers:headers(anew)});assert(receipt.ok(),'Receipt lookup failed');assert.deepEqual(await receipt.json(),[{owner_id:a.user.id,revision:before+1}]);
   console.log(name+': PASS real recovered RPC, exact retry, one receipt');
   stage='logout and account switch';await logout(anew);
   const other=writer==='A'?'B':'A';const b=await login(other);
   assert.notEqual(b.user.id,a.user.id);
   assert(await page.evaluate(()=>!rec.pending&&!rec.draft),'Account switch loaded another queue');
   const cross=await context.request.get(api+'/rest/v1/lp_sessions?session_id=eq.'+packet.p_session.session_id+'&select=revision',{headers:headers(b)});assert(cross.ok()&&(await cross.json()).length===0,'Cross-owner receipt visible');
   await logout(b);console.log(name+': PASS browser logout, switched identity, RLS receipt isolation');
  }catch(_){failures.push(name+' '+stage);console.log(name+': FAIL '+stage+' (details suppressed to prevent credential logging)')}
  finally{if(browser)await browser.close();await cut.close()}
 }
}finally{
 for(const letter of used){try{await cleanup(letter);console.log('PASS global cleanup QA '+letter)}catch(_){failures.push('cleanup QA '+letter);console.log('FAIL global cleanup QA '+letter)}}
}
assert.equal(failures.length,0,'Browser acceptance blocked: '+failures.join(', '));
console.log('PASS authenticated WebKit transport-cut acceptance');
