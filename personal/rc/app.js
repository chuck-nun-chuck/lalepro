"use strict";
const PERSONAL_ORIGIN="__PERSONAL_ORIGIN__", BUILD="__PERSONAL_BUILD__";
if(globalThis.location?.origin!==PERSONAL_ORIGIN||!["/","/index.html"].includes(globalThis.location?.pathname)||globalThis.isSecureContext!==true||!globalThis.crypto?.subtle||!globalThis.indexedDB||!navigator.locks?.request){
 document.getElementById("network").textContent="STOP: неподтверждённый origin или небезопасная среда personal pilot.";throw Error("PERSONAL_ENVIRONMENT_DENIED");
}
const API="https://dlnvoxuvsrhbpygixhsa.supabase.co", KEY="sb_publishable_OVfXi2fHNCTmqv_aUJZQ8w_t5Zy6yIs", DB="lalepro-personal-f32", STORE="profiles";
const $=id=>document.getElementById(id);
let db,auth=null,rec=null,busy=false,revealed=false;
let shellStatus="офлайн-оболочка не подтверждена",shellCheck=0;
function log(line){$("report").textContent+=line+"\n";}
function report(line){$("report").textContent=line+"\n";}
function openDB(){return recoveryOpenDb(indexedDB,DB,STORE)}
function readLocal(uid){return recoveryRead(db,STORE,uid)}
function saveLocal(next,expected){return recoverySave(db,STORE,next,expected)}
async function persist(patch){if(!auth||!rec||rec.uid!==auth.uid)throw Error("Профиль изменился");const next={...rec,...patch};recoveryCheck(next,auth.uid);rec=await saveLocal(next,rec.gen);render()}
function online(){return navigator.onLine}
async function request(path,{method="GET",body,token=auth?.token}={}){
 if(!online())throw Object.assign(Error("Офлайн"),{network:true});
 const headers={apikey:KEY,Accept:"application/json"};if(body!==undefined)headers["Content-Type"]="application/json";if(token)headers.Authorization="Bearer "+token;
 const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),15000);
 let res,data;
 try{res=await fetch(API+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",redirect:"error",credentials:"omit",signal:ac.signal});data=await res.json().catch(()=>null)}
 catch(_){throw Object.assign(Error("Сеть недоступна или тайм-аут"),{network:true})}finally{clearTimeout(timer)}
 if(!res.ok){
  const known=["STALE_REVISION","SNAPSHOT_CONFLICT","SESSION_ID_CONFLICT","PILOT_ACCESS_DENIED","PILOT_ACCESS_DENIED","AUTH_REQUIRED"];
  const message=known.includes(data?.message)?data.message:"HTTP "+res.status;
  const code=typeof data?.code==="string"&&/^[A-Z0-9]{5}$/.test(data.code)?data.code:null;
  throw Object.assign(Error(message),{status:res.status,code});
 }
 return data;
}
async function cloudSnapshot(){
 if(!auth||!online())throw Error("Требуется онлайн-вход в персональный пилот");
 const rows=await request("/rest/v1/lp_learning?collection_id=eq.DEV-041&select=owner_id,collection_id,catalog_version,settings,progress,revision");
 if(!Array.isArray(rows)||rows.length!==1||rows[0].owner_id!==auth.uid||rows[0].collection_id!=="DEV-041")throw Error("PILOT_ACCESS_DENIED");
 const x=rows[0],cats=await request("/rest/v1/lp_collections?collection_id=eq.DEV-041&version=eq."+encodeURIComponent(x.catalog_version)+"&select=document");
 if(!Array.isArray(cats)||cats.length!==1)throw Error("Коллекция недоступна");
 if(cats[0].document?.cards?.some(c=>c.source!=="synthetic_test")||x.progress?.note!=="Synthetic test only")throw Error("SYNTHETIC_ONLY");
 return checkSnapshot({collection_id:x.collection_id,catalog_version:x.catalog_version,settings:x.settings,progress:x.progress,revision:x.revision,cards:cats[0].document});
}
async function syncPending(){
 if(!rec?.pending||!online())return;
 if(rec.pending.conflict){log("Очередь остановлена: требуется согласование.");return}
 const p=rec.pending;
 let response;
 try{response=await request("/rest/v1/rpc/lp_commit_session",{method:"POST",body:p.request})}
 catch(e){const kind=classify(e);if(kind==="conflict"||kind==="blocked"){await persist({pending:{...p,conflict:{kind,code:e.code||null,message:e.message}}});log("STOP "+kind+": "+e.message)}else {log("Очередь сохранена: "+(kind==="auth"?"войдите заново":e.message));if(kind==="auth"){auth=null;rec=null;revealed=false}}return}
 let progress;try{progress=verifyReceipt(p,response,rec.snapshot)}catch(e){await persist({pending:{...p,conflict:{kind:"verify",message:e.message}}});log("STOP: "+e.message);return}
 // RPC may return a newer snapshot after a late retry. Refresh matching versions
 // before clearing pending; if refresh fails, the exact request remains durable.
 const fresh=recoveryConfirm(p,progress,await cloudSnapshot());const sid=p.request.p_session.session_id;
 await persist({snapshot:fresh,pending:null,last:{request:p.request,candidate:p.candidate,receipt:response.status}});
 log("PASS RPC "+response.status+" · "+sid+" · ревизия "+fresh.revision);
}
async function guarded(fn){if(busy)return;busy=true;render();try{
 if(auth&&rec){await recoveryAction({locks:navigator.locks,uid:auth.uid,memory:rec,read:readLocal,changed:async current=>{rec=current;revealed=false;log("RECOVERED: другая вкладка изменила запись. Действие отменено; проверьте состояние и повторите.")},run:fn})}
 else await fn()
 }catch(e){log("STOP: "+e.message)}finally{busy=false;render()}}
function checkOfflineShell(){
 const seq=++shellCheck,sw=navigator.serviceWorker,c=sw?.controller;
 const show=text=>{if(seq===shellCheck){shellStatus=text;render()}};
 if(!c||c.scriptURL!==new URL("./sw.js",location.href).href||typeof MessageChannel!=="function"){show("офлайн-оболочка не подтверждена: нет контроллера PERSONAL");return}
 show("проверка офлайн-кеша…");
 const ch=new MessageChannel();let timer;
 const finish=text=>{clearTimeout(timer);ch.port1.close();show(text)};
 timer=setTimeout(()=>finish("офлайн-оболочка не подтверждена: нет ответа worker"),3000);
 ch.port1.onmessage=e=>{
  const d=e.data;
  if(d?.version!=="0.4.4f.7-rc1"||d.build!==BUILD||d.total!==7||!Number.isInteger(d.cached)||d.cached<0||d.cached>7){finish("офлайн-оболочка не подтверждена: другая версия worker");return}
  finish(d.ready===true&&d.cached===7?"офлайн-оболочка готова · кеш 7/7":"офлайн-кеш неполный · "+d.cached+"/7");
 };
 try{c.postMessage("PERSONAL_OFFLINE_STATUS",[ch.port2])}catch(_){finish("офлайн-оболочка не подтверждена: ошибка worker")}
}
function render(){
 $("network").textContent=(online()?"Online":"Offline")+" · "+shellStatus;
 $("login").hidden=!!auth;$("workspace").hidden=!auth||!rec;$("loginButton").disabled=busy||!db;
 if(!auth||!rec)return;
 $("backupKey").disabled=busy||!online();$("backupGenerate").disabled=busy||!online();$("backupExport").disabled=busy||!online();
 const d=rec.draft,p=rec.pending; $("state").textContent="Облачная ревизия (последняя подтверждённая): "+rec.snapshot.revision+" · карточек "+rec.snapshot.cards.cards.length;
 $("detail").textContent=(d?"Черновик: "+ratingsText(d.events.length):p?"Очередь: 1 занятие · локальная ревизия "+p.candidate.revision:"Нет незавершённых занятий")+" · архив "+(rec.archive?.length||0);
 $("idle").hidden=!!d; $("start").disabled=busy||!!p;$("refresh").disabled=busy||!online()||!!d||!!p;$("sync").disabled=busy||!online()||!p||!!p.conflict;$("logout").disabled=busy;$("reloadLocal").disabled=busy;
 $("card").hidden=!d;$("pending").hidden=!p;
 if(p){$("pendingText").textContent=p.request.p_session.session_id+" · "+ratingsText(p.request.p_session.events.length)+(p.conflict?" · "+p.conflict.message:" · ожидает отправки");$("archive").hidden=!p.conflict;$("archive").disabled=busy||!online()}
 if(d){const t=d.queue[0];$("counter").textContent="Оценок "+d.events.length+" / максимум "+d.cap+" · осталось "+d.queue.length;$("finish").disabled=busy||!d.events.length;$("reveal").hidden=!t||revealed;$("reveal").disabled=busy;$("answer").hidden=!t||!revealed;
 if(t){const c=rec.snapshot.cards.cards.find(c=>c.id===t.card_id);$("front").textContent=t.direction==="es-ru"?c.text:c.meaning;$("back").textContent=t.direction==="es-ru"?c.meaning:c.text;$("examples").textContent=c.examples.map(e=>e.text+" — "+e.translation).join("\n")}else $("front").textContent="Занятие завершено";
 document.querySelectorAll("[data-rating]").forEach(b=>b.disabled=busy)}
}
$("login").onsubmit=e=>{e.preventDefault();guarded(async()=>{report("Вход в PERSONAL");const email=$("email").value,password=$("password").value;$("password").value="";
 const a=await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password},token:null});
 if(typeof a?.access_token!=="string"||!a.access_token||a.access_token.length>16384||typeof a?.user?.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.user.id)||a.user.is_anonymous!==false||!a.user.email_confirmed_at)throw Error("Требуется подтверждённый тестовый аккаунт");
 auth={uid:a.user.id,token:a.access_token};rec=null;try{
 const admitted=await cloudSnapshot();
 await request("/auth/v1/logout?scope=others",{method:"POST",body:{}});
 log("PASS предыдущие сессии отозваны");
 await recoveryLock(navigator.locks,auth.uid,async()=>{
 const cached=await readLocal(auth.uid);
 if(!cached){const snapshot=admitted;rec=await saveLocal({uid:auth.uid,snapshot,draft:null,pending:null,last:null,archive:[]},0)}
 else{rec=recoveryCheck(cached,auth.uid);if(!rec.draft&&!rec.pending)await persist({snapshot:await cloudSnapshot()});else log("PASS восстановление сохранённого черновика или очереди")}
 log("PASS Auth + синтетическая коллекция + IndexedDB");
 if(rec.pending&&!rec.pending.conflict)await syncPending();
 });
 }catch(e){if(auth){try{await request("/auth/v1/logout?scope=global",{method:"POST",body:{}})}catch(_){log("Серверный выход не подтверждён.")}}auth=null;rec=null;revealed=false;throw e}})};
$("logout").onclick=async()=>{
 if(busy)return;busy=true;render();
 let revoked=false;
 try{if(auth&&online()){await request("/auth/v1/logout?scope=global",{method:"POST",body:{}});revoked=true}}
 catch(_){/* do not claim server revocation */}
 finally{auth=null;rec=null;revealed=false;busy=false;$("email").value="";$("password").value="";$("backupKey").value="";report((revoked?"Серверный и локальный выход подтверждены.":"Только локальный выход; серверный отзыв не подтверждён.")+" Черновик и очередь сохранены; при следующем онлайн-входе старые сессии будут отозваны.");render()}
};
$("backupGenerate").onclick=()=>guarded(async()=>{
 if(!online())throw Error("Требуется интернет");
 await cloudSnapshot();
 if(!confirm("Создать новый отдельный ключ? Сохраните две защищённые копии ключа отдельно от резервных копий. Старые копии требуют прежний ключ."))return;
 const k=crypto.getRandomValues(new Uint8Array(32));try{backupDownload("lalepro-personal-"+crypto.randomUUID()+".lpkey",k,"application/octet-stream");log("Ключ подготовлен к сохранению. Проверьте файл и его резервную копию.");}finally{k.fill(0)}
});
$("backupExport").onclick=()=>guarded(async()=>{
 const file=$("backupKey").files?.[0];$("backupKey").value="";
 if(!file||file.size!==32)throw Error("Выберите отдельный файл ключа .lpkey (32 байта)");
 if(!confirm("Создать зашифрованную резервную копию? Ключ храните отдельно; восстановление только изолированное."))return;
 const keyBytes=new Uint8Array(await file.arrayBuffer());try{
  const source=await backupCapture(),sealed=await backupSeal(source,keyBytes,source.profile);
  backupDownload("lalepro-personal-"+sealed.header.backup_id+".personal.lpbackup.json",backupBytes(sealed),"application/json");
  log("PASS зашифрованный экспорт подготовлен · ревизия "+source.snapshot.progress.revision+" · профиль "+source.profile+" · проверьте сохранённый файл.");
 }finally{keyBytes.fill(0)}
});
$("refresh").onclick=()=>guarded(async()=>{if(rec.draft||rec.pending)return;await persist({snapshot:await cloudSnapshot()});log("PASS Refresh")});
$("start").onclick=()=>guarded(async()=>{if(rec.draft||rec.pending)return;const d=beginDraft(rec.snapshot,crypto.randomUUID(),dayIn(rec.snapshot.settings.timezone));if(!d.queue.length){log("Нет карточек на сегодня.");return}revealed=false;await persist({draft:d})});
$("reveal").onclick=()=>{if(!busy){revealed=true;render()}};
document.querySelectorAll("[data-rating]").forEach(b=>b.onclick=()=>guarded(async()=>{if(!revealed||!rec.draft?.queue.length)return;const d=addRating(rec.draft,b.dataset.rating);revealed=false;await persist({draft:d});if(!d.queue.length)await finish()}));
async function finish(){if(!rec.draft?.events.length)return;const pending=makePending(rec.snapshot,rec.draft);await persist({draft:null,pending});log("PASS IndexedDB outbox "+pending.request.p_session.session_id);if(online())await syncPending()}
$("finish").onclick=()=>guarded(finish);
$("sync").onclick=()=>guarded(syncPending);
$("reloadLocal").onclick=()=>guarded(async()=>{log("PASS локальное состояние актуально")});
window.addEventListener("online",()=>{render();if(auth&&rec)guarded(syncPending)});window.addEventListener("offline",render);
$("archive").onclick=()=>guarded(async()=>{if(!rec.pending?.conflict||!confirm("Сохранить конфликтное занятие в локальном архиве, не отправляя его повторно?"))return;const snapshot=await cloudSnapshot();await persist({snapshot,archive:[...(rec.archive||[]),rec.pending],pending:null});log("Конфликт сохранён в архиве. Автоматического слияния нет.")});
(async()=>{try{db=await openDB();render();if("serviceWorker"in navigator){
 const sw=navigator.serviceWorker;
 sw.addEventListener("controllerchange",checkOfflineShell);
 window.addEventListener("pageshow",checkOfflineShell);
 window.addEventListener("online",checkOfflineShell);
 try{
  await sw.register("./sw.js",{scope:"./",updateViaCache:"none"});
  checkOfflineShell();
 }catch(_){shellStatus="офлайн-оболочка не подтверждена: ошибка регистрации";render();log("STOP: регистрация PERSONAL service worker не выполнена")}
}}catch(e){report("STOP: "+e.message)}})();
