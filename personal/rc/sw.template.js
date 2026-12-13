"use strict";
const ORIGIN="__PERSONAL_ORIGIN__", BUILD="__PERSONAL_BUILD__", VERSION="0.4.4f.7-rc1";
const HASHES=__PERSONAL_HASHES__, PREFIX="lalepro-personal-f32-", CACHE=PREFIX+BUILD;
const urls=Object.fromEntries(Object.keys(HASHES).map(f=>[ORIGIN+"/"+(f==="index.html"?"":f),f]));
function allowedScope(){return self.registration.scope===ORIGIN+"/"&&self.location.origin===ORIGIN}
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
 if(!await verified(r,file))throw Error("PERSONAL_ASSET_INTEGRITY");
 return r;
}
self.addEventListener("install",e=>e.waitUntil((async()=>{
 if(!allowedScope())throw Error("PERSONAL_SCOPE_DENIED");
 const assets=await Promise.all(Object.entries(urls).map(async([url,file])=>[url,await fetchVerified(url,file)]));
 const c=await caches.open(CACHE);
 for(const [url,r] of assets)await c.put(url,r);
 // Do not skip waiting automatically: old tabs must close before a new build activates.
})()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 if(!allowedScope())throw Error("PERSONAL_SCOPE_DENIED");
 for(const k of await caches.keys())if(k.startsWith(PREFIX)&&k!==CACHE)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener("fetch",e=>{
 if(!allowedScope()||e.request.method!=="GET")return;
 const u=new URL(e.request.url);
 if(u.origin!==ORIGIN)return;
 const key=e.request.mode==="navigate"&&(u.pathname==="/"||u.pathname==="/index.html")?ORIGIN+"/":u.href;
 if(!Object.hasOwn(urls,key))return;
 const file=urls[key];
 e.respondWith((async()=>{
  const c=await caches.open(CACHE),r=await c.match(key);
  if(await verified(r,file))return r;
  const fresh=await fetchVerified(key,file);await c.put(key,fresh.clone());return fresh;
 })());
});
self.addEventListener("message",e=>{
 if(!allowedScope()||e.data!=="PERSONAL_OFFLINE_STATUS"||!e.ports?.[0])return;
 e.waitUntil((async()=>{
  let cached=0;try{
   const c=await caches.open(CACHE);
   for(const [url,file] of Object.entries(urls))if(await verified(await c.match(url),file))cached++;
  }catch(_){}
  const total=Object.keys(HASHES).length;
  e.ports[0].postMessage({version:VERSION,build:BUILD,cached,total,ready:cached===total});
 })());
});
