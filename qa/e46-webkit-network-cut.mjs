import {webkit} from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
const host='chuck-nun-chuck.github.io';
const url='https://'+host+'/lalepro/rc-e3/';
let blocked=false, tunnels=0;
const sockets=new Set();
function track(socket){sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.on('error',()=>socket.destroy());}
const proxy=http.createServer((req,res)=>{res.writeHead(403);res.end();});
proxy.on('connection',track);
proxy.on('connect',(req,client,head)=>{
 if(blocked||req.url!==host+':443'){client.destroy();return;}
 tunnels++;
 const upstream=net.connect(443,host);track(upstream);
 upstream.once('connect',()=>{
  if(blocked){upstream.destroy();client.destroy();return;}
  client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  if(head.length)upstream.write(head);
  client.pipe(upstream);upstream.pipe(client);
 });
 client.on('close',()=>upstream.destroy());upstream.on('close',()=>client.destroy());
});
await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await webkit.launch({proxy:{server:'http://127.0.0.1:'+proxy.address().port}});
 const context=await browser.newContext();
 const page=await context.newPage();
 assert((await page.goto(url))?.ok(),'Initial navigation failed');
 await page.waitForFunction(()=>document.querySelector('#network')?.textContent.includes('кеш 7/7'),{},{timeout:60000});
 assert((await page.locator('body').innerText()).includes('29ee98d0405042db16faff7e'),'Wrong build');
 assert(await page.evaluate(()=>!!navigator.serviceWorker.controller),'Worker does not control page');
 assert(tunnels>0,'Browser did not use proxy');
 const probe=()=>page.evaluate(async()=>{
  try{return (await fetch('./index.html?qa-probe='+crypto.randomUUID(),{cache:'no-store',signal:AbortSignal.timeout(8000)})).ok}
  catch{return false}
 });
 assert(await probe(),'Online uncached probe failed');
 blocked=true;
 for(const socket of sockets)socket.destroy();
 assert.equal(await probe(),false,'Network still reachable after cut');
 console.log('PASS proxy connectivity cut; no browser offline emulation');
 for(let i=0;i<2;i++){
  const response=await page.reload({waitUntil:'domcontentloaded',timeout:30000});
  assert(response?.ok(),'Offline reload HTTP failed');
  await page.waitForFunction(()=>document.querySelector('#network')?.textContent.includes('кеш 7/7'),{},{timeout:60000});
  assert(await page.locator('#login').isVisible(),'Login shell missing');
  assert(!(await page.locator('#workspace').isVisible()),'Offline reload bypassed authentication');
  assert(await page.evaluate(()=>!!navigator.serviceWorker.controller),'Worker missing after reload');
  assert.equal(await probe(),false,'Network bypass after reload');
  console.log('PASS WebKit cached shell restart with TCP tunnel cut '+(i+1));
 }
}finally{
 await browser?.close();
 for(const socket of sockets)socket.destroy();
 await new Promise(resolve=>proxy.close(resolve));
}
