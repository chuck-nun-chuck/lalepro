"use strict";
const API="https://mbciqpgsyxgamdxxlwtw.supabase.co", KEY="sb_publishable_Rl-CnCyvvqcPQCPkOeUVoQ_TYeEGK_9", DB="lalepro-dev-sync-v042", STORE="profiles";
const $=id=>document.getElementById(id);
let db,auth=null,rec=null,busy=false,revealed=false,sim=false;
function log(line){$("report").textContent+=line+"\n";}
function report(line){$("report").textContent=line+"\n";}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:"uid"});r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result)};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Закройте другую вкладку DEV"))})}
function readLocal(uid){return new Promise((resolve,reject)=>{const t=db.transaction(STORE,"readonly"),r=t.objectStore(STORE).get(uid);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error)})}
function saveLocal(next,expected){return new Promise((resolve,reject)=>{const t=db.transaction(STORE,"readwrite"),s=t.objectStore(STORE),r=s.get(next.uid);let saved,conflict=false;r.onsuccess=()=>{if((r.result?.gen??0)!==expected){conflict=true;t.abort();return}saved={...next,gen:expected+1};s.put(saved)};t.oncomplete=()=>resolve(saved);t.onabort=()=>reject(Error(conflict?"Другая вкладка изменила данные. Войдите заново.": "IndexedDB: сохранение не выполнено"));t.onerror=()=>reject(t.error)})}
async function persist(patch){if(!auth||!rec||rec.uid!==auth.uid)throw Error("Профиль изменился");rec=await saveLocal({...rec,...patch},rec.gen);render()}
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
 let progress;try{progress=verifyReceipt(p,response,rec.snapshot)}catch(e){await persist({pending:{...p,conflict:{kind:"verify",message:e.message}}});log("STOP: "+e.message);return}
 // RPC may return a newer snapshot after a late retry. Refresh matching versions
 // before clearing pending; if refresh fails, the exact request remains durable.
 const fresh=await cloudSnapshot();const sid=p.request.p_session.session_id;
 if(fresh.revision<progress.revision||!fresh.progress.sessions.some(s=>s.session_id===sid&&same(s.events,p.request.p_session.events)))throw Error("Облачное подтверждение не совпало; очередь сохранена");
 await persist({snapshot:fresh,pending:null,last:{request:p.request,candidate:p.candidate,receipt:response.status}});
 log("PASS RPC "+response.status+" · "+sid+" · ревизия "+fresh.revision);
}
async function guarded(fn){if(busy)return;busy=true;render();try{await fn()}catch(e){log("STOP: "+e.message)}finally{busy=false;render()}}
function render(){
 $("network").textContent=(online()?"Online":"Offline")+" · "+(navigator.serviceWorker?.controller?"офлайн-оболочка активна":"офлайн-оболочка не подтверждена");
 $("login").hidden=!!auth;$("workspace").hidden=!auth||!rec;$("loginButton").disabled=busy||!db;
 if(!auth||!rec)return;
 const d=rec.draft,p=rec.pending; $("state").textContent="Облачная ревизия (последняя подтверждённая): "+rec.snapshot.revision+" · карточек "+rec.snapshot.cards.cards.length;
 $("detail").textContent=(d?"Черновик: "+d.events.length+" оценок":p?"Очередь: 1 занятие · локальная ревизия "+p.candidate.revision:"Нет незавершённых занятий")+" · архив "+(rec.archive?.length||0);
 $("idle").hidden=!!d; $("start").disabled=busy||!!p;$("refresh").disabled=busy||!online()||!!d||!!p;$("sync").disabled=busy||!online()||!p||!!p.conflict;$("logout").disabled=busy;$("simulate").disabled=busy;$("testRpc").disabled=busy||!online()||!rec.last||!!d||!!p;$("export").disabled=busy;
 $("card").hidden=!d;$("pending").hidden=!p;
 if(p){$("pendingText").textContent=p.request.p_session.session_id+" · "+p.request.p_session.events.length+" оценок"+(p.conflict?" · "+p.conflict.message:" · ожидает отправки");$("archive").hidden=!p.conflict;$("archive").disabled=busy||!online()}
 if(d){const t=d.queue[0];$("counter").textContent="Оценок "+d.events.length+" / максимум "+d.cap+" · осталось "+d.queue.length;$("finish").disabled=busy||!d.events.length;$("reveal").hidden=!t||revealed;$("reveal").disabled=busy;$("answer").hidden=!t||!revealed;
 if(t){const c=rec.snapshot.cards.cards.find(c=>c.id===t.card_id);$("front").textContent=t.direction==="es-ru"?c.text:c.meaning;$("back").textContent=t.direction==="es-ru"?c.meaning:c.text;$("examples").textContent=c.examples.map(e=>e.text+" — "+e.translation).join("\n")}else $("front").textContent="Занятие завершено";
 document.querySelectorAll("[data-rating]").forEach(b=>b.disabled=busy)}
}
$("login").onsubmit=e=>{e.preventDefault();guarded(async()=>{report("Вход в DEV");const email=$("email").value,password=$("password").value;$("password").value="";
 const a=await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password},token:null});
 if(!a?.access_token||!a?.user?.id)throw Error("Авторизация не подтверждена");
 auth={uid:a.user.id,token:a.access_token};rec=null;try{rec=await readLocal(auth.uid);
 if(!rec){const snapshot=await cloudSnapshot();rec=await saveLocal({uid:auth.uid,snapshot,draft:null,pending:null,last:null,archive:[]},0)}
 else{checkSnapshot(rec.snapshot);if(!rec.draft&&!rec.pending)await persist({snapshot:await cloudSnapshot()})}
 log("PASS Auth + чтение DEV-041 + IndexedDB");
 if(rec.pending&&!rec.pending.conflict)await syncPending();
 }catch(e){if(!rec){auth=null}throw e}})};
$("logout").onclick=()=>guarded(async()=>{if(online())try{await request("/auth/v1/logout?scope=local",{method:"POST",body:{}})}catch(_){}auth=null;rec=null;revealed=false;sim=false;$("simulate").checked=false;$("email").value="";report("Выход. Локальная очередь сохранена.");});
$("refresh").onclick=()=>guarded(async()=>{if(rec.draft||rec.pending)return;await persist({snapshot:await cloudSnapshot()});log("PASS Refresh")});
$("start").onclick=()=>guarded(async()=>{if(rec.draft||rec.pending)return;const d=beginDraft(rec.snapshot,crypto.randomUUID(),dayIn(rec.snapshot.settings.timezone));if(!d.queue.length){log("Нет карточек на сегодня.");return}revealed=false;await persist({draft:d})});
$("reveal").onclick=()=>{if(!busy){revealed=true;render()}};
document.querySelectorAll("[data-rating]").forEach(b=>b.onclick=()=>guarded(async()=>{if(!revealed||!rec.draft?.queue.length)return;const d=addRating(rec.draft,b.dataset.rating);revealed=false;await persist({draft:d});if(!d.queue.length)await finish()}));
async function finish(){if(!rec.draft?.events.length)return;const pending=makePending(rec.snapshot,rec.draft);await persist({draft:null,pending});log("PASS IndexedDB outbox "+pending.request.p_session.session_id);if(online())await syncPending()}
$("finish").onclick=()=>guarded(finish);
$("sync").onclick=()=>guarded(syncPending);
$("simulate").onchange=()=>{sim=$("simulate").checked;render();if(online())guarded(syncPending)};
window.addEventListener("online",()=>{render();if(auth&&rec)guarded(syncPending)});window.addEventListener("offline",render);
$("archive").onclick=()=>guarded(async()=>{if(!rec.pending?.conflict||!confirm("Сохранить конфликтное занятие в локальном архиве, не отправляя его повторно?"))return;const snapshot=await cloudSnapshot();await persist({snapshot,archive:[...(rec.archive||[]),rec.pending],pending:null});log("Конфликт сохранён в архиве. Автоматического слияния нет.")});
$("export").onclick=()=>guarded(async()=>{const out={schema_version:1,collection:rec.snapshot.cards,settings:rec.snapshot.settings,progress:rec.snapshot.progress,draft:rec.draft,pending:rec.pending,last:rec.last,archive:rec.archive};const blob=new Blob([JSON.stringify(out,null,2)],{type:"application/json"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="lalepro-dev-sync-export.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)});
$("testRpc").onclick=()=>guarded(async()=>{if(!rec.last||rec.pending||rec.draft)return;const before=await cloudSnapshot(),r=rec.last.request;if(before.revision<=r.p_session.base_revision)throw Error("Не выполнено условие устаревшей ревизии");
 const response=await request("/rest/v1/rpc/lp_commit_session",{method:"POST",body:r});verifyReceipt({request:r,candidate:rec.last.candidate},response,rec.snapshot);
 if(response.status!=="already_applied")throw Error("Повтор не распознан");log("PASS exact retry (already_applied)");
 const stale={...r,p_session:{...r.p_session,session_id:crypto.randomUUID()}};
 try{await request("/rest/v1/rpc/lp_commit_session",{method:"POST",body:stale});throw Error("Устаревший запрос принят")}catch(e){if(e.message!=="STALE_REVISION"&&e.code!=="40001")throw e;log("PASS STALE_REVISION rejected")}
 const conflicting={...r,p_session:{...r.p_session,events:r.p_session.events.map((e,i)=>i===0?{...e,rating:e.rating==="known"?"hard":"known"}:e)}};
 try{await request("/rest/v1/rpc/lp_commit_session",{method:"POST",body:conflicting});throw Error("Конфликтующий повтор принят")}catch(e){if(e.message!=="SESSION_ID_CONFLICT"&&e.code!=="23505")throw e;log("PASS SESSION_ID_CONFLICT rejected")}
 const after=await cloudSnapshot();if(after.revision!==before.revision||!same(after.progress,before.progress))throw Error("Облачный снимок изменился; возможна параллельная сессия");await persist({snapshot:after});log("PASS revision unchanged "+after.revision+" · "+r.p_session.session_id)});
(async()=>{try{db=await openDB();render();if("serviceWorker"in navigator){await navigator.serviceWorker.register("./sw.js",{scope:"./"});navigator.serviceWorker.addEventListener("controllerchange",render);render()}}catch(e){report("STOP: "+e.message)}})();
