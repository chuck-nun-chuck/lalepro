import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';
const url='https://chuck-nun-chuck.github.io/lalepro/rc-e3/';
const email=process.env.QA_EMAIL, password=process.env.QA_PASSWORD;
assert(email==='qa-primary@lalepro.example' && password, 'Dedicated QA credentials required');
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
  await context.setOffline(true);
  await page.waitForFunction(()=>document.querySelector('#network')?.textContent.startsWith('Offline'));
  await context.setOffline(false);
  await page.waitForFunction(()=>document.querySelector('#network')?.textContent.startsWith('Online'));
  await page.locator('#logout').click();
  await page.locator('#login').waitFor({state:'visible'});
  console.log(name+': PASS deployed build, cache, real Auth, workspace, offline indicator, logout');
 }finally{await browser.close();}
}
