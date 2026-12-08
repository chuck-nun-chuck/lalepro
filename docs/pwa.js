"use strict";
(()=>{const info=document.getElementById("pwaStatus"),install=document.getElementById("installApp"),update=document.getElementById("updateApp");let reg=null,promptEvent=null,updating=false;
 function show(){info.textContent=(navigator.onLine?"Онлайн":"Офлайн")+(navigator.serviceWorker?.controller?" · офлайн-кэш активен":" · офлайн-кэш пока не подтверждён");update.hidden=!reg?.waiting}
 window.addEventListener("online",show);window.addEventListener("offline",show);
 window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();promptEvent=event;install.hidden=false});
 install.onclick=async()=>{if(!promptEvent)return;const e=promptEvent;promptEvent=null;install.hidden=true;try{await e.prompt()}catch(err){info.textContent="Не удалось вызвать установку. Используйте меню браузера."}};
 window.addEventListener("appinstalled",()=>{install.hidden=true;promptEvent=null});
 if(!("serviceWorker" in navigator)){info.textContent="Офлайн-режим не поддерживается этим браузером.";return}
 navigator.serviceWorker.addEventListener("controllerchange",()=>{if(updating)location.reload();else show()});
 navigator.serviceWorker.register("sw.js",{scope:"./"}).then(r=>{reg=r;show();r.addEventListener("updatefound",()=>{const worker=r.installing;if(worker)worker.addEventListener("statechange",show)});r.update().catch(()=>{});navigator.serviceWorker.ready.then(show)}).catch(e=>{info.textContent="Офлайн-кэш недоступен: "+e.message});
 update.onclick=()=>{if(typeof active!=="undefined"&&active){info.textContent="Сначала завершите занятие.";return}if(reg?.waiting&&confirm("Обновить приложение? Сохранённый прогресс останется.")){updating=true;reg.waiting.postMessage("ACTIVATE_UPDATE")}};
})();
