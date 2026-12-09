"use strict";
const STAGE_ORIGIN="https://chuck-nun-chuck.github.io", BUILD="29ee98d0405042db16faff7e";
if(globalThis.location?.origin!==STAGE_ORIGIN||!["/lalepro/rc-e3/","/lalepro/rc-e3/index.html"].includes(globalThis.location?.pathname)||globalThis.isSecureContext!==true||!globalThis.crypto?.subtle||!globalThis.indexedDB||!navigator.locks?.request){
 document.getElementById("network").textContent="STOP: неподтверждённый origin или небезопасная среда staging.";throw Error("STAGING_ENVIRONMENT_DENIED");
}
const API="https://mbciqpgsyxgamdxxlwtw.supabase.co", KEY="sb_publishable_Rl-CnCyvvqcPQCPkOeUVoQ_TYeEGK_9", DB="lalepro-pages-rc-e3", STORE="profiles";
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
  const known=["STALE_REVISION","SNAPSHOT_CONFLICT","SESSION_ID_CONFLICT","STAGE_ACCESS_DENIED","DELEGATED_WRITE_DENIED","AUTH_REQUIRED"];
  const message=known.includes(data?.message)?data.message:"HTTP "+res.status;
  const code=typeof data?.code==="string"&&/^[A-Z0-9]{5}$/.test(data.code)?data.code:null;
  throw Object.assign(Error(message),{status:res.status,code});
 }
 return data;
}
async function requireStageMember(){
 if(!auth||!online())throw Error("Требуется онлайн-вход в staging");
 const rows=await request("/rest/v1/lp_stage_members?collection_id=eq.DEV-041&select=owner_id,collection_id");
 if(!Array.isArray(rows)||rows.length!==1||rows[0].owner_id!==auth.uid||rows[0].collection_id!=="DEV-041")throw Error("STAGE_ACCESS_DENIED");
}
async function cloudSnapshot(){
 await requireStageMember();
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
 try{response=await request("/rest/v1/rpc/lp_stage_commit_session",{method:"POST",body:p.request})}
 catch(e){const kind=classify(e);if(kind==="conflict"||kind==="blocked"){await persist({pending:{...p,conflict:{kind,code:e.code||null,message:e.message}}});log("STOP "+kind+": "+e.message)}else log("Очередь сохранена: "+(kind==="auth"?"войдите заново":e.message));return}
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
 if(!c||c.scriptURL!==new URL("./sw.js",location.href).href||typeof MessageChannel!=="function"){show("офлайн-оболочка не подтверждена: нет контроллера STAGING");return}
 show("проверка офлайн-кеша…");
 const ch=new MessageChannel();let timer;
 const finish=text=>{clearTimeout(timer);ch.port1.close();show(text)};
 timer=setTimeout(()=>finish("офлайн-оболочка не подтверждена: нет ответа worker"),3000);
 ch.port1.onmessage=e=>{
  const d=e.data;
  if(d?.version!=="0.4.4e.3"||d.build!==BUILD||d.total!==7||!Number.isInteger(d.cached)||d.cached<0||d.cached>7){finish("офлайн-оболочка не подтверждена: другая версия worker");return}
  finish(d.ready===true&&d.cached===7?"офлайн-оболочка готова · кеш 7/7":"офлайн-кеш неполный · "+d.cached+"/7");
 };
 try{c.postMessage("STAGE_OFFLINE_STATUS",[ch.port2])}catch(_){finish("офлайн-оболочка не подтверждена: ошибка worker")}
}
function render(){
 $("network").textContent=(online()?"Online":"Offline")+" · "+shellStatus;
 $("login").hidden=!!auth;$("workspace").hidden=!auth||!rec;$("loginButton").disabled=busy||!db;
 if(!auth||!rec)return;
 const d=rec.draft,p=rec.pending; $("state").textContent="Облачная ревизия (последняя подтверждённая): "+rec.snapshot.revision+" · карточек "+rec.snapshot.cards.cards.length;
 $("detail").textContent=(d?"Черновик: "+d.events.length+" оценок":p?"Очередь: 1 занятие · локальная ревизия "+p.candidate.revision:"Нет незавершённых занятий")+" · архив "+(rec.archive?.length||0);
 $("idle").hidden=!!d; $("start").disabled=busy||!!p;$("refresh").disabled=busy||!online()||!!d||!!p;$("sync").disabled=busy||!online()||!p||!!p.conflict;$("logout").disabled=busy;$("reloadLocal").disabled=busy;$("export").disabled=busy;$("exportV2").disabled=busy||!online();
 $("card").hidden=!d;$("pending").hidden=!p;
 if(p){$("pendingText").textContent=p.request.p_session.session_id+" · "+p.request.p_session.events.length+" оценок"+(p.conflict?" · "+p.conflict.message:" · ожидает отправки");$("archive").hidden=!p.conflict;$("archive").disabled=busy||!online()}
 if(d){const t=d.queue[0];$("counter").textContent="Оценок "+d.events.length+" / максимум "+d.cap+" · осталось "+d.queue.length;$("finish").disabled=busy||!d.events.length;$("reveal").hidden=!t||revealed;$("reveal").disabled=busy;$("answer").hidden=!t||!revealed;
 if(t){const c=rec.snapshot.cards.cards.find(c=>c.id===t.card_id);$("front").textContent=t.direction==="es-ru"?c.text:c.meaning;$("back").textContent=t.direction==="es-ru"?c.meaning:c.text;$("examples").textContent=c.examples.map(e=>e.text+" — "+e.translation).join("\n")}else $("front").textContent="Занятие завершено";
 document.querySelectorAll("[data-rating]").forEach(b=>b.disabled=busy)}
}
$("login").onsubmit=e=>{e.preventDefault();guarded(async()=>{report("Вход в STAGING");const email=$("email").value,password=$("password").value;$("password").value="";
 const a=await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password},token:null});
 if(typeof a?.access_token!=="string"||!a.access_token||a.access_token.length>16384||typeof a?.user?.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.user.id)||a.user.is_anonymous!==false||!a.user.email_confirmed_at)throw Error("Требуется подтверждённый тестовый аккаунт");
 auth={uid:a.user.id,token:a.access_token};rec=null;try{
 await requireStageMember();
 await recoveryLock(navigator.locks,auth.uid,async()=>{
 const cached=await readLocal(auth.uid);
 if(!cached){const snapshot=await cloudSnapshot();rec=await saveLocal({uid:auth.uid,snapshot,draft:null,pending:null,last:null,archive:[]},0)}
 else{rec=recoveryCheck(cached,auth.uid);if(!rec.draft&&!rec.pending)await persist({snapshot:await cloudSnapshot()});else log("PASS восстановление сохранённого черновика или очереди")}
 log("PASS Auth + чтение DEV-041 + IndexedDB");
 if(rec.pending&&!rec.pending.conflict)await syncPending();
 });
 }catch(e){if(!rec){auth=null}throw e}})};
$("logout").onclick=async()=>{
 if(busy)return;busy=true;render();
 try{if(auth&&online())await request("/auth/v1/logout?scope=local",{method:"POST",body:{}})}
 catch(_){/* local sign-out still happens; no claim of server revocation */}
 finally{auth=null;rec=null;revealed=false;busy=false;$("email").value="";$("password").value="";report("Локальный выход. Черновик и очередь сохранены; для нового входа нужен интернет.");render()}
};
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
function downloadExport(out,name){const blob=new Blob([JSON.stringify(out,null,2)],{type:"application/json"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
$("export").onclick=()=>guarded(async()=>{downloadExport({schema_version:1,collection:rec.snapshot.cards,settings:rec.snapshot.settings,progress:rec.snapshot.progress,draft:rec.draft,pending:rec.pending,last:rec.last,archive:rec.archive},"lalepro-stage-export.json")});
$("exportV2").onclick=()=>guarded(async()=>{
 if(!auth||!rec||!online())throw Error("Для квитанций требуется онлайн-вход; локальный JSON доступен офлайн.");
 if(!confirm("Скачать незашифрованный синтетический DEV JSON с квитанциями? Храните локально и зашифруйте инструментом Backup v2."))return;
 await requireStageMember();
 const uid=auth.uid,rev=rec.snapshot.revision,sv=rec.snapshot.settings.revision;
 assert(contractInt(rev,0,512)&&contractInt(sv,0,127),"STAGE backup history exceeds limit");
 const rows=await request("/rest/v1/lp_sessions?collection_id=eq.DEV-041&revision=lte."+encodeURIComponent(rev)+"&select=owner_id,revision,request,summary,committed_at&order=revision.asc&limit=513");
 const registry=await request("/rest/v1/lp_settings_history?collection_id=eq.DEV-041&settings_revision=lte."+encodeURIComponent(sv)+"&select=owner_id,collection_id,settings_revision,document&order=settings_revision.asc&limit=128");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("lalepro-dev/profile/v2:"+uid));
 const profile=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
 const out=backupSourceHistory(rec,rows,registry,uid,profile);
 downloadExport(out,"lalepro-stage-backup-source-v2.json");log("PASS DEV source export · "+rev+" · "+rows.length+" receipts; JSON is not encrypted");
});
(async()=>{try{db=await openDB();render();if("serviceWorker"in navigator){
 const sw=navigator.serviceWorker;
 sw.addEventListener("controllerchange",checkOfflineShell);
 window.addEventListener("pageshow",checkOfflineShell);
 window.addEventListener("online",checkOfflineShell);
 try{
  await sw.register("./sw.js",{scope:"./",updateViaCache:"none"});
  checkOfflineShell();
 }catch(_){shellStatus="офлайн-оболочка не подтверждена: ошибка регистрации";render();log("STOP: регистрация STAGING service worker не выполнена")}
}}catch(e){report("STOP: "+e.message)}})();
