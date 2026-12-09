import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync,readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const origin='https://lalepro-personal.pages.dev',project='dlnvoxuvsrhbpygixhsa',api='https://'+project+'.supabase.co',build='574757523a193e22ad74c4d0';
const email='pilot-qa-b@lalepro.example',password=process.env.PERSONAL_QA_B_PASSWORD,key=process.env.PERSONAL_QA_PUBLISHABLE_KEY;
const root=process.argv[2];assert(root&&password?.length>=16&&key?.startsWith('sb_publishable_'),'Dedicated synthetic B credentials and private output required');
const expectedDir=process.argv[3];assert(expectedDir,'Pinned deployment bundle required');
const release=JSON.parse(readFileSync(expectedDir+'/release.json','utf8'));
assert.equal(release.origin,origin);assert.equal(release.build,build);
const sha=b=>createHash('sha256').update(b).digest('hex');
const assets=new Map(['index.html','app.js','core.js','engine.js','recovery.js','style.css','sw.js','release.json','SHA256SUMS'].map(n=>[origin+(n==='index.html'?'/':'/'+n),sha(readFileSync(expectedDir+'/'+n))]));
mkdirSync(root,{mode:0o700});assert.equal(statSync(root).mode&0o077,0);
let browser,token=null,uid=null,refresh=null,stage='launch',failed=false,violations=0,loginAttempted=false;
const write=(name,doc)=>writeFileSync(root+'/'+name,JSON.stringify(doc),{flag:'wx',mode:0o600});
const headers=()=>({apikey:key,authorization:'Bearer '+token});
async function fetchRows(table,order){
 const rows=[];
 for(let offset=0;offset<=52000;offset+=200){
  const u=new URL(api+'/rest/v1/'+table);u.searchParams.set('collection_id','eq.DEV-041');u.searchParams.set('select','*');u.searchParams.set('order',order);u.searchParams.set('limit','200');u.searchParams.set('offset',String(offset));
  const r=await fetch(u,{headers:headers(),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  assert(r.ok,'Read failed '+table);const batch=await r.json();assert(Array.isArray(batch)&&batch.length<=200,'Invalid rows');rows.push(...batch);if(batch.length<200)return rows;
 }
 throw Error('Capture exceeds row bound');
}
async function cloud(){
 const before=await fetchRows('lp_learning','owner_id');
 assert(before.length===1&&before[0].owner_id===uid,'Wrong personal profile');
 const cat=await fetchRows('lp_collections','version'),hist=await fetchRows('lp_settings_history','settings_revision'),receipts=await fetchRows('lp_sessions','revision'),events=await fetchRows('lp_review_events','session_id,ordinal');
 const after=await fetchRows('lp_learning','owner_id');assert.deepEqual(before,after,'Cloud changed during capture');
 const x=before[0];
 assert.equal(x.revision,x.progress.revision);assert.equal(x.progress.note,'Synthetic test only');
 assert(cat.length===1&&cat[0].version===1&&cat[0].document.cards.every(c=>c.source==='synthetic_test'),'Wrong fixture');
 assert(hist.length===1&&hist[0].owner_id===uid&&hist[0].settings_revision===0,'Unexpected settings registry');
 assert.deepEqual(hist[0].document,x.settings);
 assert.equal(receipts.length,x.revision);assert.equal(events.length,x.progress.review_log.length);
 assert([...receipts,...events].every(r=>r.owner_id===uid&&r.collection_id==='DEV-041'),'Foreign rows');
 return {schema_version:2,environment:'lalepro-personal',project_id:project,origin,build,capture_kind:'browser',captured_at:new Date().toISOString(),collection_id:'DEV-041',owner_id:uid,profile:sha('lalepro-personal/profile/v2:'+project+':'+uid),catalogs:cat.map(({version,document})=>({version,document})),settings:hist.map(({settings_revision,document})=>({revision:settings_revision,document})),snapshot:{catalog_version:x.catalog_version,settings_revision:x.settings.revision,progress:x.progress},receipts,cloud_events:events};
}
async function clean(){
 // Login if initial grant was attempted but its response could not be captured.
 if(!token&&loginAttempted){const r=await fetch(api+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'content-type':'application/json'},body:JSON.stringify({email,password}),redirect:'error',signal:AbortSignal.timeout(20000)});assert(r.ok,'Cleanup login failed');const a=await r.json();assert(a.user?.email===email,'Wrong cleanup identity');token=a.access_token;refresh=a.refresh_token}
 if(!token)return;
 const r=await fetch(api+'/auth/v1/logout?scope=global',{method:'POST',headers:headers(),redirect:'error',signal:AbortSignal.timeout(20000)});assert(r.ok,'Global logout failed');
 const old=await fetch(api+'/rest/v1/lp_learning?select=revision',{headers:headers(),redirect:'error',signal:AbortSignal.timeout(20000)});
 assert([401,403].includes(old.status)||old.ok&&(await old.json()).length===0,'Old bearer still readable');
 assert(refresh,'Missing refresh token');const re=await fetch(api+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:key,'content-type':'application/json'},body:JSON.stringify({refresh_token:refresh}),redirect:'error',signal:AbortSignal.timeout(20000)});
 assert([400,401,403].includes(re.status)&&!(await re.json()).access_token,'Old refresh token accepted');
 console.log('PASS synthetic B global logout and old bearer/refresh denial');
}
try{
 browser=await chromium.launch();
 const context=await browser.newContext({serviceWorkers:'allow'}),page=await context.newPage();
 // Never permit a lesson mutation, unknown external connection, or credentialed request to another host.
 await context.route('**/*',async route=>{
  const r=route.request(),u=r.url(),m=r.method();
  if(u===origin+'/favicon.ico'&&m==='GET'){await route.fulfill({status:404,body:''});return}
  if(assets.has(u)&&m==='GET'){const res=await route.fetch({maxRedirects:0});if(res.status()!==200||sha(await res.body())!==assets.get(u)){violations++;await route.abort();return}await route.fulfill({response:res});return}
  if(u.startsWith(api+'/rest/v1/')&&!u.includes('/rpc/')&&m==='GET'||u===api+'/auth/v1/token?grant_type=password'&&m==='POST'||u.startsWith(api+'/')&&m==='OPTIONS'){await route.continue();return}
  violations++;await route.abort();
 });
 // SW network requests may bypass Playwright route interception; the pinned SW only handles the static shell.
 page.on('request',r=>{if(r.url().includes('/rest/v1/rpc/'))violations++});
 stage='shell';
 const r=await page.goto(origin+'/',{waitUntil:'domcontentloaded'});assert(r?.ok()&&page.url()===origin+'/');
 await page.waitForFunction(()=>document.querySelector('#network')?.textContent.includes('кеш 6/6'),{},{timeout:60000});
 assert((await page.locator('header').innerText()).includes(build));
 stage='auth';loginAttempted=true;
 await page.locator('#email').fill(email);await page.locator('#password').fill(password);
 const response=page.waitForResponse(r=>r.url()===api+'/auth/v1/token?grant_type=password'&&r.request().method()==='POST',{timeout:30000});
 await page.locator('#loginButton').click();const grant=await response;assert(grant.ok(),'Password grant failed');
 const a=await grant.json();token=a.access_token;refresh=a.refresh_token;uid=a.user?.id;
 assert(a.user?.email===email&&uid&&token&&refresh,'Wrong identity');
 const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url'));
 assert(claims.sub===uid&&claims.iss===api+'/auth/v1'&&claims.session_id&&claims.role==='authenticated'&&claims.is_anonymous===false&&!Object.hasOwn(claims,'client_id'),'Unexpected token claims');
 await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('PASS Auth')&&!document.querySelector('#logout')?.disabled,{},{timeout:30000});
 stage='cloud';const snapshot=await cloud();
 const local=()=>page.evaluate(async()=>{const r=await readLocal(auth.uid);if(!same(r,rec))throw Error('Local generation mismatch');return r});
 const idle=await local();assert(!idle.pending&&!idle.draft);assert.deepEqual(idle.snapshot.progress,snapshot.snapshot.progress);
 write('idle.json',{...snapshot,local:idle});
 stage='draft';
 assert(await page.evaluate(()=>plan(rec.snapshot.cards,rec.snapshot.settings,rec.snapshot.progress,dayIn(rec.snapshot.settings.timezone),'f5-preflight').first_pass.length>=2),'Fixture exhausted');
 await page.locator('#start').click();await page.locator('#reveal').waitFor({state:'visible'});
 await page.locator('#reveal').click();await page.locator('[data-rating="hard"]').click();
 await page.waitForFunction(()=>document.querySelector('#detail')?.textContent.includes('Черновик: 1 оценок')&&!document.querySelector('#logout')?.disabled);
 const draft=await local();assert(draft.draft?.events.length===1&&!draft.pending);write('draft.json',{...snapshot,local:draft});
 stage='pending';
 await context.setOffline(true);await page.waitForFunction(()=>document.querySelector('#network')?.textContent.startsWith('Offline'));
 await page.locator('#finish').click();await page.locator('#pending').waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.querySelector('#logout')?.disabled);
 const pending=await local();assert(pending.pending?.request.p_session.events.length===1&&!pending.draft);
 assert.deepEqual(pending.snapshot.progress,snapshot.snapshot.progress);
 write('pending.json',{...snapshot,local:pending});
 stage='no write';
 await browser.close();browser=null; // no reconnect, no outbox send
 const after=await cloud();for(const k of ['snapshot','receipts','cloud_events','catalogs','settings'])assert.deepEqual(after[k],snapshot[k],'Cloud changed '+k);
 assert.equal(violations,0,'Unexpected browser requests');
 // Independent profile derived from verified identity; no token, password or key stored.
 write('expected-profile.json',{profile:snapshot.profile});
 console.log('PASS live personal idle/draft/pending capture; cloud receipts/events unchanged; no RPC sent');
}catch(_){failed=true;console.log('FAIL browser capture stage '+stage+' (details suppressed)')}
finally{if(browser)await browser.close();try{await clean()}catch(_){failed=true;console.log('FAIL synthetic B global cleanup')}}
assert(!failed,'Personal backup browser capture failed');
