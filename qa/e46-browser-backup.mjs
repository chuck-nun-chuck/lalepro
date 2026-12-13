import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp,rm,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile,mkdir} from 'node:fs/promises';
const email='qa-sync@lalepro.example',password=process.env.QA_PASSWORD;
assert(password,'Missing dedicated QA secret');
const dir=await mkdtemp(join(tmpdir(),'lalepro-qa-'));
let browser;
try{
 browser=await chromium.launch();
 const context=await browser.newContext({acceptDownloads:true});
 const page=await context.newPage();
 await page.goto('https://chuck-nun-chuck.github.io/lalepro/rc-e3/');
 await page.waitForFunction(()=>document.querySelector('#network')?.textContent.includes('кеш 7/7'),{},{timeout:60000});
 assert((await page.locator('body').innerText()).includes('29ee98d0405042db16faff7e'),'Wrong deployed build');
 await page.locator('#email').fill(email);
 await page.locator('#password').fill(password);
 const authResponse=page.waitForResponse(r=>r.url().includes('/auth/v1/token?grant_type=password')&&r.request().method()==='POST');
 await page.locator('#loginButton').click();
 const response=await authResponse;
 assert(response.ok(),'Real authentication failed');
 const a=await response.json();
 assert(a.user?.email===email&&a.user?.id,'Unexpected account');
 const expected=createHash('sha256').update('lalepro-dev/profile/v2:'+a.user.id).digest('hex');
 await page.waitForFunction(()=>/PASS Auth|STOP:/.test(document.querySelector('#report')?.textContent||''));
 assert((await page.locator('#report').innerText()).includes('PASS Auth'),'Stage admission failed');
 assert(await page.locator('#workspace').isVisible());
 const before=await page.evaluate(()=>rec.snapshot.revision);
 page.on('dialog',d=>d.accept());
 async function exportTo(name){
  const download=page.waitForEvent('download',{timeout:30000});
  await page.locator('#exportV2').click();
  const file=await download;
  assert.equal(file.suggestedFilename(),'lalepro-stage-backup-source-v2.json');
  const path=join(dir,name);await file.saveAs(path);await chmod(path,0o600);return path;
 }
 async function roundtrip(label,kind){
  const source=await exportTo(label+'-source.json');
  const current=await exportTo(label+'-current.json');
  const data=JSON.parse(await readFile(source,'utf8'));
  if(kind==='draft')assert.equal(data.local.draft?.events?.length,1,'Missing populated draft');
  if(kind==='pending')assert.equal(data.local.pending?.request?.p_session?.events?.length,1,'Missing populated pending');
  if(kind==='archive'){
   assert.equal(data.local.pending,null,'Archived packet remains pending');
   assert.equal(data.local.archive.length,1,'Missing conflict archive');
   assert.equal(data.local.archive[0].conflict?.message,'STALE_REVISION','Wrong conflict');
   assert.equal(data.local.archive[0].request.p_session.events.length,1,'Archive lost rating');
  }
  const root=join(dir,label);await mkdir(root,{mode:0o700});
  console.log(execFileSync('python',['qa/e46-browser-backup.py',source,current,expected,root],{encoding:'utf8'}).trim());
  console.log('PASS '+label+' roundtrip');
 }
 await roundtrip('idle','idle');
 const capacity=await page.evaluate(()=>plan(rec.snapshot.cards,rec.snapshot.settings,rec.snapshot.progress,dayIn(rec.snapshot.settings.timezone),'qa-backup-preflight').first_pass.length);
 assert(capacity>=2,'QA_FIXTURE_EXHAUSTED: backup needs two planned cards');
 await page.locator('#start').click();
 await page.locator('#reveal').click();
 await page.locator('[data-rating="known"]').click();
 await page.waitForFunction(()=>document.querySelector('#detail')?.textContent.includes('Черновик: 1 оценок'));
 await roundtrip('draft','draft');
 // Block only the real commit route in this ephemeral browser, not history reads.
 const rpc='https://mbciqpgsyxgamdxxlwtw.supabase.co/rest/v1/rpc/lp_stage_commit_session';
 await page.evaluate(rpc=>{const f=window.fetch;window.fetch=function(input,init){if((typeof input==='string'?input:input.url)===rpc)throw new TypeError('QA blocked commit');return f.call(this,input,init)}},rpc);
 await page.locator('#finish').click();
 await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('Очередь сохранена:'));
 await roundtrip('pending','pending');
 // Synthetic conflict response in test browser only. Never send this packet to cloud.
 await page.evaluate(rpc=>{
  const blockedFetch=window.fetch;
  window.fetch=function(input,init){
   if((typeof input==='string'?input:input.url)===rpc){
    return Promise.resolve(new Response(JSON.stringify({code:'40001',message:'STALE_REVISION'}),{status:409,headers:{'Content-Type':'application/json'}}));
   }
   return blockedFetch.call(this,input,init);
  };
 },rpc);
 await page.locator('#sync').click();
 await page.locator('#archive').waitFor({state:'visible'});
 await page.locator('#archive').click();
 await page.waitForFunction(()=>document.querySelector('#report')?.textContent.includes('Конфликт сохранён в архиве.'));
 await roundtrip('archive','archive');
 assert.equal(await page.evaluate(()=>rec.snapshot.revision),before,'Export changed local revision');
 const cloud=await page.evaluate(async()=>{const x=await cloudSnapshot();return x.revision});
 assert.equal(cloud,before,'Export changed cloud revision');
 console.log('PASS real authenticated source-v2 export, no cloud writes');
}finally{await browser?.close();await rm(dir,{recursive:true,force:true});}
