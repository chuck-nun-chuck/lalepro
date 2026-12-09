"use strict";
const API="https://mbciqpgsyxgamdxxlwtw.supabase.co", KEY="sb_publishable_Rl-CnCyvvqcPQCPkOeUVoQ_TYeEGK_9", DB="lalepro-dev-sync-v042", STORE="profiles";
const $=id=>document.getElementById(id);
let db,auth=null,rec=null,busy=false,revealed=false,sim=false,dropNext=false;
let shellStatus="офлайн-оболочка не подтверждена",shellCheck=0;
function log(line){$("report").textContent+=line+"\n";}
function report(line){$("report").textContent=line+"\n";}
function openDB(){return recoveryOpenDb(indexedDB,DB,STORE)}
function readLocal(uid){return recoveryRead(db,STORE,uid)}
function saveLocal(next,expected){return recoverySave(db,STORE,next,expected)}
async function persist(patch){if(!auth||!rec||rec.uid!==auth.uid)throw Error("Профиль изменился");const next={...rec,...patch};recoveryCheck(next,auth.uid);rec=await saveLocal(next,rec.gen);render()}
function online(){return navigator.onLine&&!sim}
async function request(path,{method="GET",body,token=auth?.token}={}){
 if(!online())throw Object.assign(Error("Офлайн"),{network:true});
 const headers={apikey:KEY,Accept:"application/json"};if(body!==undefined)headers["Content-Type"]="application/json";if(token)headers.Authorization="Bearer "+token;
 const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),15000);
 let res,data;
 try{res=await fetch(API+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",redirect:"error",signal:ac.signal});data=await res.json().catch(()=>null)}
 catch(_){throw Object.assign(Error("Сеть недоступна или тайм-аут"),{network:true})}finally{clearTimeout(timer)}
 if(!res.ok)throw Object.assign(Error(typeof data?.message==="string"?data.message.slice(0,200):"HTTP "+res.status),{status:res.status,code:data?.code});
 return data;
}
async function cloudSnapshot(){
 const rows=await request("/rest/v1/lp_learning?collection_id=eq.DEV-041&select=owner_id,collection_id,catalog_version,settings,progress,revision");
 if(!Array.isArray(rows)||rows.length!==1||rows[0].owner_id!==auth.uid)throw Error("Нет единственного DEV-профиля");
 const x=rows[0],cats=await request("/rest/v1/lp_collections?collection_id=eq.DEV-041&version=eq."+encodeURIComponent(x.catalog_version)+"&select=document");
 if(!Array.isArray(cats)||cats.length!==1)throw Error("Коллекция недоступна");
 return checkSnapshot({collection_id:x.collection_id,catalog_version:x.catalog_version,settings:x.settings,progress:x.progress,revision:x.revision,cards:cats[0].document});
}
async function syncPending(){
 if(!rec?.pending||!online())return;
 if(rec.pending.conflict){log("Очередь остановлена: требуется согласование.");return}
 const p=rec.pending;
 let response;
 try{response=await request("/rest/v1/rpc/lp_commit_session",{method:"POST",body:p.request})}
 catch(e){const kind=classify(e);if(kind==="conflict"||kind==="blocked"){await persist({pending:{...p,conflict:{kind,code:e.code||null,message:e.message}}});log("STOP "+kind+": "+e.message)}else log("Очередь сохранена: "+(kind==="auth"?"войдите заново":e.message));return}
 if(dropNext){dropNext=false;$("dropAck").checked=false;log("TEST: HTTP-ответ получен, намеренно не сохранён. Точный пакет остаётся в IndexedDB.");return}
 let progress;try{progress=verifyReceipt(p,response,rec.snapshot)}catch(e){await persist({pending:{...p,conflict:{kind:"verify",message:e.message}}});log("STOP: "+e.message);return}
 // RPC may return a newer snapshot after a late retry. Refresh matching versions
 // before clearing pending; if refresh fails, the exact request remains durable.
 const fresh=recoveryConfirm(p,progress,await cloudSnapshot());const sid=p.request.p_session.session_id;
 await persist({snapshot:fresh,pending:null,last:{request:p.request,candidate:p.candidate,receipt:response.status}});
 log("PASS RPC "+response.status+" · "+sid+" · ревизия "+fresh.revision);
}
async function guarded(fn){if(busy)return;busy=true;render();try{
 if(auth&&rec){await recoveryAction({locks:navigator.locks,uid:auth.uid,memory:rec,read:readLocal,changed:async current=>{rec=current;revealed=false;dropNext=false;$("dropAck").checked=false;log("RECOVERED: другая вкладка изменила запись. Действие отменено; проверьте состояние и повторите.")},run:fn})}
 else await fn()
 }catch(e){log("STOP: "+e.message)}finally{busy=false;render()}}
function checkOfflineShell(){
 const seq=++shellCheck,sw=navigator.serviceWorker,c=sw?.controller;
 const show=text=>{if(seq===shellCheck){shellStatus=text;render()}};
 if(!c||c.scriptURL!==new URL("./sw.js",location.href).href||typeof MessageChannel!=="function"){show("офлайн-оболочка не подтверждена: нет контроллера DEV");return}
 show("проверка офлайн-кеша…");
 const ch=new MessageChannel();let timer;
 const finish=text=>{clearTimeout(timer);ch.port1.close();show(text)};
 timer=setTimeout(()=>finish("офлайн-оболочка не подтверждена: нет ответа worker"),3000);
 ch.port1.onmessage=e=>{
  const d=e.data;
  if(d?.version!=="0.4.4e.2"||d.total!==6||!Number.isInteger(d.cached)||d.cached<0||d.cached>6){finish("офлайн-оболочка не подтверждена: другая версия worker");return}
  finish(d.ready===true&&d.cached===6?"офлайн-оболочка готова · кеш 6/6":"офлайн-кеш неполный · "+d.cached+"/6");
 };
 try{c.postMessage("DEV_OFFLINE_STATUS",[ch.port2])}catch(_){finish("офлайн-оболочка не подтверждена: ошибка worker")}
}
function render(){
 $("network").textContent=(online()?"Online":"Offline")+" · "+shellStatus;
 $("login").hidden=!!auth;$("workspace").hidden=!auth||!rec;$("loginButton").disabled=busy||!db;
 if(!auth||!rec)return;
 const d=rec.draft,p=rec.pending; $("state").textContent="Облачная ревизия (последняя подтверждённая): "+rec.snapshot.revision+" · карточек "+rec.snapshot.cards.cards.length;
 $("detail").textContent=(d?"Черновик: "+d.events.length+" оценок":p?"Очередь: 1 занятие · локальная ревизия "+p.candidate.revision:"Нет незавершённых занятий")+" · архив "+(rec.archive?.length||0);
 $("idle").hidden=!!d; $("start").disabled=busy||!!p;$("refresh").disabled=busy||!online()||!!d||!!p;$("sync").disabled=busy||!online()||!p||!!p.conflict;$("logout").disabled=busy;$("simulate").disabled=busy;$("dropAck").disabled=busy;$("reloadLocal").disabled=busy;$("testRpc").disabled=busy||!online()||!rec.last||!!d||!!p;$("export").disabled=busy;$("exportV2").disabled=busy||!online();
 $("card").hidden=!d;$("pending").hidden=!p;
 if(p){$("pendingText").textContent=p.request.p_session.session_id+" · "+p.request.p_session.events.length+" оценок"+(p.conflict?" · "+p.conflict.message:" · ожидает отправки");$("archive").hidden=!p.conflict;$("archive").disabled=busy||!online()}
 if(d){const t=d.queue[0];$("counter").textContent="Оценок "+d.events.length+" / максимум "+d.cap+" · осталось "+d.queue.length;$("finish").disabled=busy||!d.events.length;$("reveal").hidden=!t||revealed;$("reveal").disabled=busy;$("answer").hidden=!t||!revealed;
 if(t){const c=rec.snapshot.cards.cards.find(c=>c.id===t.card_id);$("front").textContent=t.direction==="es-ru"?c.text:c.meaning;$("back").textContent=t.direction==="es-ru"?c.meaning:c.text;$("examples").textContent=c.examples.map(e=>e.text+" — "+e.translation).join("\n")}else $("front").textContent="Занятие завершено";
 document.querySelectorAll("[data-rating]").forEach(b=>b.disabled=busy)}
}
$("login").onsubmit=e=>{e.preventDefault();guarded(async()=>{report("Вход в DEV");const email=$("email").value,password=$("password").value;$("password").value="";
 const a=await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password},token:null});
 if(!a?.access_token||!a?.user?.id)throw Error("Авторизация не подтверждена");
 auth={uid:a.user.id,token:a.access_token};rec=null;try{
 await recoveryLock(navigator.locks,auth.uid,async()=>{
 const cached=await readLocal(auth.uid);
 if(!cached){const snapshot=await cloudSnapshot();rec=await saveLocal({uid:auth.uid,snapshot,draft:null,pending:null,last:null,archive:[]},0)}
 else{rec=recoveryCheck(cached,auth.uid);if(!rec.draft&&!rec.pending)await persist({snapshot:await cloudSnapshot()});else log("PASS восстановление сохранённого черновика или очереди")}
 log("PASS Auth + чтение DEV-041 + IndexedDB");
 if(rec.pending&&!rec.pending.conflict)await syncPending();
 });
 }catch(e){if(!rec){auth=null}throw e}})};
$("logout").onclick=()=>guarded(async()=>{if(online())try{await request("/auth/v1/logout?scope=local",{method:"POST",body:{}})}catch(_){}auth=null;rec=null;revealed=false;sim=false;dropNext=false;$("simulate").checked=false;$("dropAck").checked=false;$("email").value="";report("Выход. Локальная очередь сохранена.");});
$("refresh").onclick=()=>guarded(async()=>{if(rec.draft||rec.pending)return;await persist({snapshot:await cloudSnapshot()});log("PASS Refresh")});
$("start").onclick=()=>guarded(async()=>{if(rec.draft||rec.pending)return;const d=beginDraft(rec.snapshot,crypto.randomUUID(),dayIn(rec.snapshot.settings.timezone));if(!d.queue.length){log("Нет карточек на сегодня.");return}revealed=false;await persist({draft:d})});
$("reveal").onclick=()=>{if(!busy){revealed=true;render()}};
document.querySelectorAll("[data-rating]").forEach(b=>b.onclick=()=>guarded(async()=>{if(!revealed||!rec.draft?.queue.length)return;const d=addRating(rec.draft,b.dataset.rating);revealed=false;await persist({draft:d});if(!d.queue.length)await finish()}));
async function finish(){if(!rec.draft?.events.length)return;const pending=makePending(rec.snapshot,rec.draft);await persist({draft:null,pending});log("PASS IndexedDB outbox "+pending.request.p_session.session_id);if(online())await syncPending()}
$("finish").onclick=()=>guarded(finish);
$("sync").onclick=()=>guarded(syncPending);
$("reloadLocal").onclick=()=>guarded(async()=>{log("PASS локальное состояние актуально")});
$("dropAck").onchange=()=>{dropNext=$("dropAck").checked;};
$("simulate").onchange=()=>{sim=$("simulate").checked;render();if(online())guarded(syncPending)};
window.addEventListener("online",()=>{render();if(auth&&rec)guarded(syncPending)});window.addEventListener("offline",render);
$("archive").onclick=()=>guarded(async()=>{if(!rec.pending?.conflict||!confirm("Сохранить конфликтное занятие в локальном архиве, не отправляя его повторно?"))return;const snapshot=await cloudSnapshot();await persist({snapshot,archive:[...(rec.archive||[]),rec.pending],pending:null});log("Конфликт сохранён в архиве. Автоматического слияния нет.")});
function downloadExport(out,name){const blob=new Blob([JSON.stringify(out,null,2)],{type:"application/json"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
$("export").onclick=()=>guarded(async()=>{downloadExport({schema_version:1,collection:rec.snapshot.cards,settings:rec.snapshot.settings,progress:rec.snapshot.progress,draft:rec.draft,pending:rec.pending,last:rec.last,archive:rec.archive},"lalepro-dev-sync-export.json")});
$("exportV2").onclick=()=>guarded(async()=>{
 if(!auth||!rec||!online())throw Error("Для квитанций требуется онлайн-вход; локальный JSON доступен офлайн.");
 if(!confirm("Скачать незашифрованный синтетический DEV JSON с квитанциями? Храните локально и зашифруйте инструментом Backup v2."))return;
 const uid=auth.uid,rev=rec.snapshot.revision;
 assert(contractInt(rev,0,512),"DEV backup history exceeds limit");
 const rows=await request("/rest/v1/lp_sessions?collection_id=eq.DEV-041&revision=lte."+encodeURIComponent(rev)+"&select=owner_id,revision,request,summary,committed_at&order=revision.asc&limit=513");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("lalepro-dev/profile/v2:"+uid));
 const profile=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
 const out=backupSource(rec,rows,uid,profile);
 downloadExport(out,"lalepro-dev-backup-source-v2.json");log("PASS DEV source export · "+rev+" · "+rows.length+" receipts; JSON is not encrypted");
});
$("testRpc").onclick=()=>guarded(async()=>{if(!rec.last||rec.pending||rec.draft)return;const before=await cloudSnapshot(),r=rec.last.request;if(before.revision<=r.p_session.base_revision)throw Error("Не выполнено условие устаревшей ревизии");
 const response=await request("/rest/v1/rpc/lp_commit_session",{method:"POST",body:r});verifyReceipt({request:r,candidate:rec.last.candidate},response,rec.snapshot);
 if(response.status!=="already_applied")throw Error("Повтор не распознан");log("PASS exact retry (already_applied)");
 const stale={...r,p_session:{...r.p_session,session_id:crypto.randomUUID()}};
 try{await request("/rest/v1/rpc/lp_commit_session",{method:"POST",body:stale});throw Error("Устаревший запрос принят")}catch(e){if(e.message!=="STALE_REVISION"&&e.code!=="40001")throw e;log("PASS STALE_REVISION rejected")}
 const conflicting={...r,p_session:{...r.p_session,events:r.p_session.events.map((e,i)=>i===0?{...e,rating:e.rating==="known"?"hard":"known"}:e)}};
 try{await request("/rest/v1/rpc/lp_commit_session",{method:"POST",body:conflicting});throw Error("Конфликтующий повтор принят")}catch(e){if(e.message!=="SESSION_ID_CONFLICT"&&e.code!=="23505")throw e;log("PASS SESSION_ID_CONFLICT rejected")}
 const after=await cloudSnapshot();if(after.revision!==before.revision||!same(after.progress,before.progress))throw Error("Облачный снимок изменился; возможна параллельная сессия");await persist({snapshot:after});log("PASS revision unchanged "+after.revision+" · "+r.p_session.session_id)});
(async()=>{try{db=await openDB();render();if("serviceWorker"in navigator){
 const sw=navigator.serviceWorker;
 sw.addEventListener("controllerchange",checkOfflineShell);
 window.addEventListener("pageshow",checkOfflineShell);
 window.addEventListener("online",checkOfflineShell);
 try{
  await sw.register("./sw.js",{scope:"./",updateViaCache:"none"});
  checkOfflineShell();
 }catch(_){shellStatus="офлайн-оболочка не подтверждена: ошибка регистрации";render();log("STOP: регистрация DEV service worker не выполнена")}
}}catch(e){report("STOP: "+e.message)}})();
