"use strict";
const CACHE="lalepro-dev-sync-v044c-1", FILES=["./","index.html","style.css","engine.js","core.js","recovery.js","app.js"],urls=FILES.map(f=>new URL(f,self.registration.scope).href);
self.addEventListener("install",e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(urls.map(url=>new Request(url,{cache:"reload"})));await self.skipWaiting()})()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())if((k.startsWith("lalepro-dev-sync-v042-")||k.startsWith("lalepro-dev-sync-v044c-"))&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener("fetch",e=>{const r=e.request,u=new URL(r.url);if(r.method!=="GET"||u.origin!==self.location.origin||!urls.includes(u.href))return;e.respondWith((async()=>{const c=await caches.open(CACHE);return await c.match(r)||fetch(r)})())});
