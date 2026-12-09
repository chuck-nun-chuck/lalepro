"use strict";
const ORIGIN="https://chuck-nun-chuck.github.io", BUILD="29ee98d0405042db16faff7e", VERSION="0.4.4e.3";
const HASHES={"app.js":"d1c9c9eb088b78c179f99e702ef1873d14083262c2272582c81de4cdcebae2c0","core.js":"1ed5cf26dfc2277865f4bcfaa4dd9edd2670555da1894d60b0bbbc3fb44baf71","engine.js":"32784ecf0b3acfee16ea142062ffad4914bf3f74de0daad7f54c32978bcfcdc6","style.css":"350c0433627a01947bfeecc72130f3534e1d76d790809cd4305eec079e112651","history.js":"9a1d6024c081e1edd0f71b7b49d36ba1e7a12b8477b04ef351521e537c5490bf","index.html":"5ba99d61dd598f0cd48853d7df971d5778dd3ff847914762f7f5466574f62cc8","recovery.js":"626b96d9197be679ed0f11ec6ccd899d15f971033087dbc81f995b8523ddb019"}, PREFIX="lalepro-pages-rc-e3-", CACHE=PREFIX+BUILD;
const urls=Object.fromEntries(Object.keys(HASHES).map(f=>[ORIGIN+"/lalepro/rc-e3/"+f,f]));
function allowedScope(){return self.registration.scope===ORIGIN+"/lalepro/rc-e3/"&&self.location.origin===ORIGIN}
async function verified(response,file){
 if(!response?.ok||!Object.hasOwn(HASHES,file))return false;
 try{
  const sum=await crypto.subtle.digest("SHA-256",await response.clone().arrayBuffer());
  const hex=Array.from(new Uint8Array(sum),x=>x.toString(16).padStart(2,"0")).join("");
  return hex===HASHES[file];
 }catch(_){return false}
}
async function fetchVerified(url,file){
 const r=await fetch(new Request(url,{cache:"no-store",redirect:"error",credentials:"omit"}));
 if(!await verified(r,file))throw Error("STAGE_ASSET_INTEGRITY");
 return r;
}
self.addEventListener("install",e=>e.waitUntil((async()=>{
 if(!allowedScope())throw Error("STAGE_SCOPE_DENIED");
 const assets=await Promise.all(Object.entries(urls).map(async([url,file])=>[url,await fetchVerified(url,file)]));
 const c=await caches.open(CACHE);
 for(const [url,r] of assets)await c.put(url,r);
 // Do not skip waiting automatically: old tabs must close before a new build activates.
})()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 if(!allowedScope())throw Error("STAGE_SCOPE_DENIED");
 for(const k of await caches.keys())if(k.startsWith(PREFIX)&&k!==CACHE)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener("fetch",e=>{
 if(!allowedScope()||e.request.method!=="GET")return;
 const u=new URL(e.request.url);
 if(u.origin!==ORIGIN)return;
 const key=e.request.mode==="navigate"&&(u.pathname==="/lalepro/rc-e3/"||u.pathname==="/lalepro/rc-e3/index.html")?ORIGIN+"/lalepro/rc-e3/index.html":u.href;
 if(!Object.hasOwn(urls,key))return;
 const file=urls[key];
 e.respondWith((async()=>{
  const c=await caches.open(CACHE),r=await c.match(key);
  if(await verified(r,file))return r;
  const fresh=await fetchVerified(key,file);await c.put(key,fresh.clone());return fresh;
 })());
});
self.addEventListener("message",e=>{
 if(!allowedScope()||e.data!=="STAGE_OFFLINE_STATUS"||!e.ports?.[0])return;
 e.waitUntil((async()=>{
  let cached=0;try{
   const c=await caches.open(CACHE);
   for(const [url,file] of Object.entries(urls))if(await verified(await c.match(url),file))cached++;
  }catch(_){}
  const total=Object.keys(HASHES).length;
  e.ports[0].postMessage({version:VERSION,build:BUILD,cached,total,ready:cached===total});
 })());
});
