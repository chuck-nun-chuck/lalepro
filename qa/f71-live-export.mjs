import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync,writeFileSync,mkdirSync,statSync,copyFileSync,unlinkSync,chmodSync} from 'node:fs';
import {createHash} from 'node:crypto';
const dir=process.argv[2],root=process.argv[3],m=JSON.parse(readFileSync(dir+'/release.json','utf8')),origin=m.origin,api=m.api;
assert.equal(m.build,'798551c4974ba414be46540e');assert.equal(m.source_commit,'fd332d2af24948d3f39153f958b077010c4e16a4');
assert.equal(origin,'https://lalepro-personal.pages.dev');assert.equal(api,'https://dlnvoxuvsrhbpygixhsa.supabase.co');
const email='pilot-qa-b@lalepro.example',password=process.env.PERSONAL_QA_B_PASSWORD,key=process.env.PERSONAL_QA_PUBLISHABLE_KEY;
assert(password?.length>=16&&key?.startsWith('sb_publishable_'),'Dedicated synthetic B credentials required');
mkdirSync(root,{mode:0o700});
let browser,token,refresh,uid,stage='launch',failed=false,loginAttempted=false,rpcBlocked=0,unexpected=0;
const sha=b=>createHash('sha256').update(b).digest('hex');
const assets=new Map(['index.html','app.js','backup.js','core.js','engine.js','recovery.js','style.css','sw.js','release.json','SHA256SUMS'].map(n=>[origin+(n==='index.html'?'/':'/'+n),sha(readFileSync(dir+'/'+n))]));
async function req(path,bearer,method='GET',body){const h={apikey:key,'content-type':'application/json'};if(bearer)h.authorization='Bearer '+bearer;const r=await fetch(api+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});return {ok:r.ok,status:r.status,data:await r.json().catch(()=>null)}}
async function cloud(){let x={};for(const table of ['lp_learning','lp_collections','lp_sessions','lp_review_events','lp_settings_history']){const r=await req('/rest/v1/'+table+'?select=*',token);assert(r.ok&&Array.isArray(r.data),'Cloud read failed');x[table]=r.data.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))}return x}
async function cleanup(){if(!token&&loginAttempted){const g=await req('/auth/v1/token?grant_type=password',null,'POST',{email,password});assert(g.ok&&g.data?.user?.email===email,'Cleanup grant failed');token=g.data.access_token;refresh=g.data.refresh_token}if(!token)return;const r=await req('/auth/v1/logout?scope=global',token,'POST',{});assert(r.ok,'Global logout failed');for(const t of ['lp_learning','lp_collections','lp_sessions','lp_review_events','lp_settings_history']){const v=await req('/rest/v1/'+t+'?select=*',token);assert([401,403].includes(v.status)||v.ok&&Array.isArray(v.data)&&v.data.length===0,'Old bearer readable')}const v=await req('/auth/v1/token?grant_type=refresh_token',null,'POST',{refresh_token:refresh});assert([400,401,403].includes(v.status)&&!v.data?.access_token,'Old refresh accepted');console.log('PASS actual B global logout and revoked bearer/refresh denial')}
try{
 browser=await chromium.launch();
 const ctx=await browser.newContext({acceptDownloads:true,serviceWorkers:'allow'}),page=await ctx.newPage();page.on('dialog',d=>d.accept());
 // Browser route verifies pinned static resources and blocks every learning mutation. Pending export uses a deliberately blocked RPC, never a server commit.
 await ctx.route('**/*',async r=>{
  const u=r.request().url(),method=r.request().method();
  if(assets.has(u)&&method==='GET'){const res=await r.fetch({maxRedirects:0});if(res.status()!==200||sha(await res.body())!==assets.get(u)){unexpected++;await r.abort();return}await r.fulfill({response:res});return}
  if(u===origin+'/favicon.ico'&&method==='GET'){await r.fulfill({status:404});return}
  if(u===api+'/rest/v1/rpc/lp_commit_session'&&method==='POST'){rpcBlocked++;await r.abort();return}
  if(u.startsWith(api+'/rest/v1/')&&!u.includes('/rpc/')&&method==='GET'||u===api+'/auth/v1/token?grant_type=password'&&method==='POST'||u===api+'/auth/v1/logout?scope=others'&&method==='POST'||u===api+'/auth/v1/logout?scope=global'&&method==='POST'||u.startsWith(api+'/')&&method==='OPTIONS'){await r.continue();return}
  unexpected++;await r.abort();
 });
 stage='shell';const initial=await page.goto(origin+'/',{waitUntil:'domcontentloaded'});assert(initial?.ok()&&page.url()===origin+'/');
 await page.waitForFunction(()=>document.querySelector('#network')?.textContent.includes('кеш 7/7'),{},{timeout:60000});assert((await page.locator('header').innerText()).includes(m.build));
 stage='login';loginAttempted=true;await page.locator('#email').fill(email);await page.locator('#password').fill(password);
 const grant=page.waitForResponse(r=>r.url()===api+'/auth/v1/token?grant_type=password'&&r.request().method()==='POST');await page.locator('#loginButton').click();const gr=await grant;assert(gr.ok(),'Grant failed');
 const a=await gr.json();token=a.access_token;refresh=a.refresh_token;uid=a.user?.id;assert(a.user?.email===email&&uid&&token&&refresh,'Wrong identity');
 const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url'));assert(claims.sub===uid&&claims.iss===api+'/auth/v1'&&claims.role==='authenticated'&&claims.is_anonymous===false&&!Object.hasOwn(claims,'client_id'),'Wrong claims');
 await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('PASS Auth')&&!document.querySelector('#logout')?.disabled);
 const before=await cloud();assert(before.lp_learning.length===1&&before.lp_learning[0].owner_id===uid&&before.lp_learning[0].revision===3&&before.lp_learning[0].progress.note==='Synthetic test only'&&before.lp_sessions.length===3&&before.lp_review_events.length===3);
 assert(await page.evaluate(()=>!rec.draft&&!rec.pending),'Unexpected pre-existing work');
 const profile=sha('lalepro-personal/profile/v2:dlnvoxuvsrhbpygixhsa:'+uid);
 writeFileSync(root+'/expected-profile.json',JSON.stringify({profile}),{flag:'wx',mode:0o600});
 stage='key';const ke=page.waitForEvent('download');await page.locator('#backupGenerate').click();await (await ke).saveAs(root+'/primary.lpkey');assert.equal(statSync(root+'/primary.lpkey').size,32);chmodSync(root+'/primary.lpkey',0o600);
 copyFileSync(root+'/primary.lpkey',root+'/secondary.lpkey');chmodSync(root+'/secondary.lpkey',0o600);
 async function exportFile(name){
  await page.waitForFunction(()=>!document.querySelector('#backupExport')?.disabled);
  await page.locator('#backupKey').setInputFiles(root+'/primary.lpkey');
  const ev=page.waitForEvent('download');await page.locator('#backupExport').click();await (await ev).saveAs(root+'/'+name+'.personal.lpbackup.json');
  await page.waitForFunction(()=>!document.querySelector('#backupExport')?.disabled&&document.querySelector('#report')?.textContent.includes('PASS зашифрованный экспорт подготовлен'));
  const envelope=JSON.parse(readFileSync(root+'/'+name+'.personal.lpbackup.json','utf8'));assert(envelope.header.algorithm==='AES-256-GCM'&&!JSON.stringify(envelope).includes(uid),'Wrong envelope');
  assert.equal(await page.locator('#backupKey').inputValue(),'');
  console.log('PASS actual live '+name+' encrypted download');
 }
 stage='idle';await exportFile('idle');
 stage='draft';assert(await page.evaluate(()=>plan(rec.snapshot.cards,rec.snapshot.settings,rec.snapshot.progress,dayIn(rec.snapshot.settings.timezone),'f71-preflight').first_pass.length>=2),'Fixture exhausted');
 await page.locator('#start').click();await page.locator('#reveal').click();await page.locator('[data-rating="hard"]').click();
 await page.waitForFunction(()=>document.querySelector('#detail')?.textContent.includes('Черновик: 1 оценка')&&!document.querySelector('#backupExport')?.disabled);
 await exportFile('draft');
 stage='pending';await page.locator('#finish').click();await page.waitForFunction(()=>document.querySelector('#detail')?.textContent.includes('Очередь: 1 занятие')&&!document.querySelector('#backupExport')?.disabled);
 assert(rpcBlocked===1,'Expected one locally blocked RPC');assert(await page.evaluate(()=>rec.pending?.request.p_session.events.length===1&&rec.snapshot.revision===3),'Unexpected pending state');
 await exportFile('pending');
 stage='cloud parity';assert.deepEqual(await cloud(),before);assert.equal(unexpected,0,'Unexpected request');
 unlinkSync(root+'/primary.lpkey');console.log('PASS original test key removed; secondary copy retained for isolated verification; cloud unchanged');
 await browser.close();browser=null;
}catch(_){failed=true;console.log('FAIL actual live export '+stage+' (details suppressed)')}
finally{if(browser)await browser.close();try{await cleanup()}catch(_){failed=true;console.log('FAIL global cleanup')}}
assert(!failed,'Live export acceptance failed');
