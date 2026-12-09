import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp,rm,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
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
 const source=await exportTo('source.json');
 const current=await exportTo('current.json');
 const result=execFileSync('python',['qa/e46-browser-backup.py',source,current,expected,dir],{encoding:'utf8'});
 console.log(result.trim());
 assert.equal(await page.evaluate(()=>rec.snapshot.revision),before,'Export changed local revision');
 const cloud=await page.evaluate(async()=>{const x=await cloudSnapshot();return x.revision});
 assert.equal(cloud,before,'Export changed cloud revision');
 console.log('PASS real authenticated source-v2 export, no cloud writes');
}finally{await browser?.close();await rm(dir,{recursive:true,force:true});}
