import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';
const url='https://chuck-nun-chuck.github.io/lalepro/rc-e3/';
const email=process.env.QA_EMAIL, password=process.env.QA_PASSWORD;
assert(['qa-primary@lalepro.example','qa-sync@lalepro.example'].includes(email) && password, 'Dedicated QA credentials required');
for(const [name,driver] of Object.entries({chromium,webkit})){
 const browser=await driver.launch();
 try{
  const context=await browser.newContext();
  const page=await context.newPage();
  const response=await page.goto(url);
  assert(response?.ok(),'Pages HTTP failed');
  await page.waitForFunction(()=>document.querySelector('#network')?.textContent.includes('кеш 7/7'),{},{timeout:60000});
  assert((await page.locator('body').innerText()).includes('29ee98d0405042db16faff7e'),'Unexpected build');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('#loginButton').click();
  await page.waitForFunction(()=>/PASS Auth|STOP:/.test(document.querySelector('#report')?.textContent||''),{},{timeout:30000});
  const report=await page.locator('#report').innerText();
  assert(report.includes('PASS Auth'),'QA login or stage admission failed');
  assert(await page.locator('#workspace').isVisible(),'Workspace absent');
  // Only the dedicated synthetic account is allowed to write. No admin credentials.
  const api='https://mbciqpgsyxgamdxxlwtw.supabase.co';
  const rpc=api+'/rest/v1/rpc/lp_stage_commit_session';
  const before=Number((await page.locator('#state').innerText()).match(/ревизия[^:]*:\s*(\d+)/i)?.[1]);
  assert(Number.isInteger(before)&&before>=0&&before<30,'QA revision budget exhausted or unknown');
  // Dry-run the exact deployed planner on a detached snapshot before consuming any ratings.
  // Reserve two real sessions per browser, including the next browser when Chromium starts.
  const needed=name==='chromium'?4:2;
  const capacity=await page.evaluate(count=>{
    const snap=rec.snapshot;
    let progress=JSON.parse(JSON.stringify(snap.progress));
    const day=dayIn(snap.settings.timezone);
    let available=0;
    for(let i=0;i<count;i++){
      const id='qa-preflight-'+crypto.randomUUID();
      const p=plan(snap.cards,snap.settings,progress,day,id);
      if(p.first_pass.length<2)break;
      progress=apply(snap.cards,snap.settings,progress,{session_id:id,date:day,base_revision:progress.revision,events:[{...p.first_pass[0],pass:1,rating:'known'}]});
      available++;
    }
    return available;
  },needed);
  assert(capacity===needed,'QA_FIXTURE_EXHAUSTED: insufficient planned sessions; no writes performed by this browser');
  assert(before+needed<=30,'QA revision budget exhausted before browser writes');
  console.log(name+': PASS read-only fixture capacity preflight');
  await page.locator('#start').click();
  await page.waitForFunction(()=>!document.querySelector('#reveal')?.closest('[hidden]') && !!document.querySelector('#reveal')?.getClientRects().length || (document.querySelector('#report')?.textContent||'').includes('Нет карточек на сегодня.') || (document.querySelector('#report')?.textContent||'').includes('STOP:'),{},{timeout:15000});
  const startReport=await page.locator('#report').innerText();
  assert(!startReport.includes('Нет карточек на сегодня.'),'QA_FIXTURE_EXHAUSTED: no due cards; preserve history and provision an isolated synthetic fixture before retry');
  assert(!startReport.includes('STOP:'),'QA session initialization stopped');
  await page.locator('#reveal').waitFor({state:'visible',timeout:15000});
  await page.locator('#reveal').click();
  await page.locator('[data-rating="known"]').click();
  const responsePromise=page.waitForResponse(r=>r.url()===rpc&&r.request().method()==='POST',{timeout:30000});
  await page.locator('#finish').click();
  const committed=await responsePromise;
  assert(committed.ok(),'Commit HTTP failed');
  const first=await committed.json();
  const req=committed.request().postDataJSON();
  assert(req.p_collection==='DEV-041'&&req.p_session.base_revision===before&&req.p_session.events.length===1,'Unexpected synthetic session');
  assert(first.status==='applied'&&first.progress.revision===before+1,'Commit did not advance exactly once');
  await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('PASS RPC applied'),{},{timeout:30000});
  const headers=await committed.request().allHeaders();
  assert(headers.authorization?.startsWith('Bearer ')&&headers.apikey,'Missing authenticated request headers');
  const authHeaders={authorization:headers.authorization,apikey:headers.apikey,'content-type':'application/json'};
  const retry=await context.request.post(rpc,{headers:authHeaders,data:req});
  assert(retry.ok(),'Exact retry HTTP failed');
  const second=await retry.json();
  assert(second.status==='already_applied'&&second.progress.revision===before+1,'Retry was not idempotent');
  const receipts=await context.request.get(api+'/rest/v1/lp_sessions?collection_id=eq.DEV-041&revision=eq.'+(before+1)+'&select=revision,request',{headers:authHeaders});
  assert(receipts.ok(),'Receipt lookup failed');
  const rows=await receipts.json();
  assert(rows.length===1&&rows[0].request.session.session_id===req.p_session.session_id,'Expected exactly one receipt');
  await page.locator('#refresh').click();
  await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('PASS Refresh'));
  assert(Number((await page.locator('#state').innerText()).match(/ревизия[^:]*:\s*(\d+)/i)?.[1])===before+1,'Refresh revision mismatch');
  console.log(name+': PASS one synthetic rating, real RPC, revision +1, exact retry, one receipt');
  // E4.4: exercise durable draft/outbox and response loss without production fault hooks.
  const readRevision=async()=>Number((await page.locator('#state').innerText()).match(/ревизия[^:]*:\s*(\d+)/i)?.[1]);
  const cloudRevision=async()=>{
    const r=await context.request.get(api+'/rest/v1/lp_learning?collection_id=eq.DEV-041&select=revision',{headers:authHeaders});
    assert(r.ok(),'Cloud revision lookup failed');
    const rows=await r.json();assert(rows.length===1,'Unexpected profile count');return rows[0].revision;
  };
  // WebKit can fail offline reload before dispatching a service-worker navigation.
  // Try a normal scoped navigation, but never count an online fallback as offline PASS.
  let offlineNavigationFailures=0;
  async function offlineRestart(){
    try{
      await page.reload({waitUntil:'domcontentloaded',timeout:15000});
    }catch(e){
      console.log(name+': offline reload failed; trying explicit cached navigation');
      try{
        await page.goto(url+'index.html',{waitUntil:'domcontentloaded',timeout:15000});
      }catch(_){
        offlineNavigationFailures++;
        console.log(name+': FAIL offline shell navigation; continuing recovery checks online');
        await context.setOffline(false);
        await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
      }
    }
    await page.locator('#login').waitFor({state:'visible'});
    assert(!(await page.locator('#workspace').isVisible()),'Restart bypassed authentication');
    await page.waitForFunction(()=>document.querySelector('#network')?.textContent.includes('кеш 7/7'),{},{timeout:60000});
  }
  const base=await readRevision();
  assert(base+1<=30,'QA revision budget exhausted');
  await page.locator('#start').click();
  await page.locator('#reveal').waitFor({state:'visible',timeout:15000});
  await context.setOffline(true);
  await page.waitForFunction(()=>document.querySelector('#network')?.textContent.startsWith('Offline'));
  await page.locator('#reveal').click();
  await page.locator('[data-rating="known"]').click();
  await page.waitForFunction(()=>document.querySelector('#detail')?.textContent.includes('Черновик: 1 оценок'));
  assert(await readRevision()===base,'Offline draft advanced cloud revision');
  // Offline reload must load the cached shell but must not bypass authentication.
  await offlineRestart();
  await page.locator('#login').waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelector('#network')?.textContent.includes('кеш 7/7'),{},{timeout:60000});
  assert(!(await page.locator('#workspace').isVisible()),'Offline reload bypassed authentication');
  await context.setOffline(false);
  await page.waitForFunction(()=>document.querySelector('#network')?.textContent.startsWith('Online'));
  async function loginAgain(){
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.locator('#loginButton').click();
    await page.waitForFunction(()=>/PASS Auth|STOP:/.test(document.querySelector('#report')?.textContent||''),{},{timeout:30000});
    assert((await page.locator('#report').innerText()).includes('PASS Auth'),'Reauthentication failed');
  }
  await loginAgain();
  await page.waitForFunction(()=>document.querySelector('#detail')?.textContent.includes('Черновик: 1 оценок'));
  assert(await readRevision()===base&&await cloudRevision()===base,'Draft recovery changed cloud revision');
  await context.setOffline(true);
  await page.waitForFunction(()=>document.querySelector('#network')?.textContent.startsWith('Offline'));
  await page.locator('#finish').click();
  await page.locator('#pending').waitFor({state:'visible'});
  const pendingText=await page.locator('#pendingText').innerText();
  const sessionId=pendingText.split(' · ')[0];
  assert(/^[0-9a-f-]{36}$/i.test(sessionId),'Invalid queued session ID');
  assert(await readRevision()===base,'Offline outbox advanced confirmed revision');
  // Close the page while offline; keep the browser context and its persistent origin storage.
  await offlineRestart();
  await page.locator('#login').waitFor({state:'visible'});
  await context.setOffline(false);
  await page.waitForFunction(()=>document.querySelector('#network')?.textContent.startsWith('Online'));
  // Inject response loss in the test browser only. Native fetch still performs
  // the real authenticated RPC; its successful response is read before rejection.
  // This avoids relying on WebKit's interception of service-worker-controlled requests.
  await page.evaluate(rpcUrl=>{
    const nativeFetch=window.fetch;
    window.__qaLost=null;
    window.fetch=async function(input,init){
      const target=typeof input==='string'?input:input.url;
      if(target!==rpcUrl||init?.method!=='POST'||window.__qaLost)return nativeFetch.call(this,input,init);
      const response=await nativeFetch.call(this,input,init);
      const body=await response.clone().json();
      window.__qaLost={request:JSON.parse(init.body),ok:response.ok,status:body.status,revision:body.progress?.revision};
      throw new TypeError('QA simulated lost response after real RPC');
    };
    window.__qaRestoreFetch=()=>{window.fetch=nativeFetch;delete window.__qaRestoreFetch;};
  },rpc);
  await loginAgain();
  await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('Очередь сохранена:')||document.querySelector('#report')?.textContent.includes('STOP:'),{},{timeout:45000});
  const lost=await page.evaluate(()=>window.__qaLost);
  assert(lost?.request.p_session.session_id===sessionId&&lost.request.p_session.events.length===1,'Recovered wrong session');
  assert(lost.ok&&lost.status==='applied'&&lost.revision===base+1,'Server commit not proved before response loss');
  assert(await page.locator('#pending').isVisible()&&await readRevision()===base,'Lost response cleared durable queue');
  assert(await cloudRevision()===base+1,'Real commit not visible in cloud');
  await page.evaluate(()=>window.__qaRestoreFetch());
  await page.locator('#sync').click();
  await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('PASS RPC already_applied'),{},{timeout:30000});
  assert(!(await page.locator('#pending').isVisible())&&await readRevision()===base+1,'Recovery failed to clear confirmed queue');
  const currentHeaders=authHeaders;
  const verified=await context.request.get(api+'/rest/v1/lp_sessions?collection_id=eq.DEV-041&revision=eq.'+(base+1)+'&select=revision,request',{headers:currentHeaders});
  assert(verified.ok(),'Recovery receipt lookup failed');
  const recovered=await verified.json();
  assert(recovered.length===1&&recovered[0].request.session.session_id===sessionId,'Recovery duplicated or lost session');
  assert(await cloudRevision()===base+1,'Recovery cloud revision mismatch');
  console.log(name+': PASS offline draft, authenticated recovery, durable outbox, real commit with lost response, idempotent retry, one receipt');
  assert(offlineNavigationFailures===0,'Offline shell navigation failed; recovery verified separately');
  console.log(name+': PASS cached offline restart');
  await page.locator('#logout').click();
  await page.locator('#login').waitFor({state:'visible'});
  console.log(name+': PASS deployed build, cache, real Auth, workspace, offline indicator, logout');
 }finally{await browser.close();}
}
