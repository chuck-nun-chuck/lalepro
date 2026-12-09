"use strict";
const CACHE="lalepro-shell-v0.2-e2";
const FILES=["./","index.html","style.css","engine.js","app.js","voice.js","pwa.js","cards.json","settings.json","manifest.webmanifest","icons/icon-192.png","icons/icon-512.png","icons/apple-touch-icon.png"];
const urls=FILES.map(p=>new URL(p,self.registration.scope).href);
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(urls.map(url=>new Request(url,{cache:"reload"}))))));
self.addEventListener("activate",event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith("lalepro-shell-")&&key!==CACHE)await caches.delete(key);await self.clients.claim()})()));
self.addEventListener("message",event=>{if(event.data==="ACTIVATE_UPDATE")self.skipWaiting()});
self.addEventListener("fetch",event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=="GET"||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;
 if(req.mode==="navigate"&&(u.pathname===new URL(self.registration.scope).pathname||u.pathname===new URL("index.html",self.registration.scope).pathname)){event.respondWith(caches.open(CACHE).then(async c=>await c.match(urls[0])||fetch(req)));return}
 if(urls.includes(u.href))event.respondWith(caches.open(CACHE).then(async c=>await c.match(req)||fetch(req)));
});
