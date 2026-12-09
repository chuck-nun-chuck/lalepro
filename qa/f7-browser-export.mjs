import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {readFileSync,mkdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
const dir=process.argv[2],out=process.argv[3],m=JSON.parse(readFileSync(dir+'/release.json','utf8')),origin=m.origin,api=m.api;
const f=JSON.parse(readFileSync('supabase/v041_fixture.json','utf8')),uid='00000000-0000-4000-8000-000000000001';
const profile=createHash('sha256').update('lalepro-personal/profile/v2:dlnvoxuvsrhbpygixhsa:'+uid).digest('hex');
mkdirSync(out,{mode:0o700});
let failures=[];
for(const [name,driver] of [['chromium',chromium],['webkit',webkit]]){
 let browser,stage='launch';
 try{
  browser=await driver.launch();const ctx=await browser.newContext({acceptDownloads:true,serviceWorkers:'block'}),page=await ctx.newPage();page.on('dialog',d=>d.accept());
  const paths=[],bad=[];let revoked=false;
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url()),method=r.request().method();paths.push([u.pathname,u.search,method]);
   if(u.origin===origin&&method==='GET'){
    const n=u.pathname==='/'?'index.html':u.pathname.slice(1);
    if(['index.html','app.js','core.js','engine.js','recovery.js','backup.js','style.css','sw.js'].includes(n)){await r.fulfill({status:200,body:readFileSync(dir+'/'+n),contentType:n.endsWith('.js')?'application/javascript':n.endsWith('.css')?'text/css':'text/html'});return}
    await r.fulfill({status:404});return;
   }
   if(u.origin!==api){bad.push('foreign');await r.abort();return}
   const cors={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type,accept','access-control-allow-methods':'GET,POST,OPTIONS'};
   if(method==='OPTIONS'){await r.fulfill({status:204,headers:cors});return}
   let obj;
   if(u.pathname==='/auth/v1/token'&&method==='POST'){obj={access_token:'synthetic-local-token',user:{id:uid,is_anonymous:false,email_confirmed_at:'2026-12-09T00:00:00Z'}}}
   else if(u.pathname==='/auth/v1/logout'&&method==='POST'){if(u.search==='?scope=global')revoked=true;obj={}}
   else if(method==='GET'&&!revoked){
    if(u.pathname==='/rest/v1/lp_learning')obj=[{owner_id:uid,collection_id:'DEV-041',catalog_version:1,settings:f.settings,progress:f.progress,revision:0}];
    else if(u.pathname==='/rest/v1/lp_collections')obj=[{collection_id:'DEV-041',version:1,document:f.cards}];
    else if(u.pathname==='/rest/v1/lp_settings_history')obj=[{owner_id:uid,collection_id:'DEV-041',settings_revision:0,document:f.settings}];
    else if(['/rest/v1/lp_sessions','/rest/v1/lp_review_events'].includes(u.pathname))obj=[];
   }
   if(obj===undefined){bad.push('unexpected API');await r.fulfill({status:403,headers:cors});return}
   await r.fulfill({status:200,headers:cors,json:obj});
  });
  stage='shell';await page.goto(origin+'/');await page.locator('#loginButton').waitFor();
  await page.locator('#email').fill('qa-local@example.invalid');await page.locator('#password').fill('mock-password-only');await page.locator('#loginButton').click();
  await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('PASS Auth')&&!document.querySelector('#logout')?.disabled);
  assert(paths.some(([p,s,method])=>p==='/auth/v1/logout'&&s==='?scope=others'&&method==='POST'));
  stage='draft';await page.locator('#start').click();await page.locator('#reveal').click();await page.locator('[data-rating="hard"]').click();
  await page.waitForFunction(()=>document.querySelector('#detail')?.textContent.includes('Черновик: 1 оценка')&&!document.querySelector('#backupGenerate')?.disabled);
  stage='key download';const keyEvent=page.waitForEvent('download');await page.locator('#backupGenerate').click();const kd=await keyEvent;const keyPath=out+'/'+name+'.lpkey';await kd.saveAs(keyPath);assert.equal(statSync(keyPath).size,32);
  stage='encrypted download';await page.locator('#backupKey').setInputFiles(keyPath);
  const event=page.waitForEvent('download');await page.locator('#backupExport').click();const download=await event;await download.saveAs(out+'/'+name+'.personal.lpbackup.json');
  await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('PASS зашифрованный экспорт подготовлен'));
  const envelope=JSON.parse(readFileSync(out+'/'+name+'.personal.lpbackup.json','utf8'));assert.equal(envelope.header.algorithm,'AES-256-GCM');assert(!JSON.stringify(envelope).includes(uid));
  assert.equal(await page.locator('#backupKey').inputValue(),'');
  stage='logout';await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});assert(revoked);assert.equal(bad.length,0);assert(!paths.some(([p])=>p.includes('/rpc/')));
  console.log('PASS '+name+' mocked synthetic browser: actual key and encrypted draft downloads, plural, session policy, no learning RPC');
 }catch(e){failures.push(name+' '+stage);console.log('FAIL '+name+' '+stage+' '+e.name+' '+String(e.message).slice(0,200))}
 finally{if(browser)await browser.close()}
}
assert.equal(failures.length,0,failures.join(', '));
console.log('PASS expected synthetic profile '+profile);
