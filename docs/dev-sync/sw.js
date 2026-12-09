"use strict";
const CACHE="lalepro-dev-sync-v044e2-1", VERSION="0.4.4e.2";
const FILES=["index.html","style.css","engine.js","core.js","recovery.js","app.js"];
const scope=new URL(self.registration.scope),urls=FILES.map(f=>new URL(f,scope).href);
const shell=urls[0],navPaths=new Set([scope.pathname,new URL(shell).pathname]);
self.addEventListener("install",e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(urls.map(url=>new Request(url,{cache:"reload"})));await self.skipWaiting()})()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())if((k.startsWith("lalepro-dev-sync-v042-")||k.startsWith("lalepro-dev-sync-v044c-")||k.startsWith("lalepro-dev-sync-v044e2-"))&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener("fetch",e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=="GET"||u.origin!==scope.origin)return;
 // Only the two known navigation paths, with or without a query string.
 // Do not serve the shell for unknown paths, assets or API requests.
 const key=r.mode==="navigate"&&navPaths.has(u.pathname)?shell:urls.includes(u.href)?u.href:null;
 if(!key)return;
 e.respondWith((async()=>{const c=await caches.open(CACHE);return await c.match(key)||fetch(r)})());
});
self.addEventListener("message",e=>{
 if(e.data!=="DEV_OFFLINE_STATUS"||!e.ports?.[0])return;
 e.waitUntil((async()=>{
  let cached=0;try{const c=await caches.open(CACHE);for(const url of urls){const r=await c.match(url);if(r?.ok)cached++}}catch(_){}
  e.ports[0].postMessage({version:VERSION,cached,total:urls.length,ready:cached===urls.length});
 })());
});
