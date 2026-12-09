"use strict";
// DEV-only recovery helpers. Keep the v042 IndexedDB database and record format.
function recoveryOpenDb(idb,name,store){return new Promise((resolve,reject)=>{
 const r=idb.open(name,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(store))r.result.createObjectStore(store,{keyPath:"uid"})};
 r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result)};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Закройте другую вкладку DEV"));
})}
function recoveryRead(db,store,uid){return new Promise((resolve,reject)=>{
 const t=db.transaction(store,"readonly"),r=t.objectStore(store).get(uid);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);t.onabort=()=>reject(t.error||Error("IndexedDB: чтение прервано"));
})}
function recoverySave(db,store,next,expected){return new Promise((resolve,reject)=>{
 const t=db.transaction(store,"readwrite"),s=t.objectStore(store),r=s.get(next.uid);let saved,conflict=false;
 r.onsuccess=()=>{if((r.result?.gen??0)!==expected){conflict=true;t.abort();return}saved={...next,gen:expected+1};try{s.put(saved)}catch(_){t.abort()}};
 t.oncomplete=()=>resolve(saved);t.onabort=()=>reject(Error(conflict?"Другая вкладка изменила данные. Обновите локальное состояние.":"IndexedDB: сохранение не выполнено"));
})}
async function recoveryLock(locks,uid,fn){
 if(!locks||typeof locks.request!=="function")throw Error("Web Locks недоступен. Используйте поддерживаемый браузер DEV.");
 if(typeof uid!=="string"||!uid)throw Error("Профиль не подтверждён");
 return locks.request("lalepro-dev-sync-v044c:"+uid,{mode:"exclusive",ifAvailable:true},async lock=>{
  if(!lock)throw Error("Другая вкладка занята. Повторите действие после её завершения.");return await fn();
 });
}
function recoveryReplay(snapshot,id,day,events){
 if(typeof id!=="string"||!id||id.length>128||id.includes(":")||!Array.isArray(events))throw Error("Некорректный черновик DEV");
 let d=beginDraft(snapshot,id,day);
 for(const e of events){if(!e||!same(d.queue[0],{card_id:e.card_id,direction:e.direction,pass:e.pass}))throw Error("Очередь не соответствует плану");d=addRating(d,e.rating)}
 if(!same(d.events,events))throw Error("Оценки черновика не совпали");return d;
}
function recoveryCheck(rec,uid){
 if(!rec||rec.uid!==uid||!Number.isSafeInteger(rec.gen)||rec.gen<1||!Array.isArray(rec.archive)||rec.draft&&rec.pending)throw Error("Неверная локальная запись DEV");
 const s=checkSnapshot(rec.snapshot);
 if(rec.draft){const d=rec.draft;if(!same(recoveryReplay(s,d.id,d.day,d.events),d))throw Error("Повреждён черновик DEV")}
 if(rec.pending){const p=rec.pending,t=p.request?.p_session;if(!t)throw Error("Нет пакета очереди");const candidate=makePending(s,recoveryReplay(s,t.session_id,t.date,t.events));if(!same(candidate.request,p.request)||!same(candidate.candidate,p.candidate))throw Error("Повреждён пакет очереди DEV")}
 return rec;
}
// Do not replay a clicked rating or archive action after another tab advanced the state.
async function recoveryAction({locks,uid,memory,read,changed,run}){
 return recoveryLock(locks,uid,async()=>{const current=recoveryCheck(await read(uid),uid);if(!same(current,memory)){await changed(current);return false}await run();return true});
}
function recoveryConfirm(pending,receiptProgress,fresh){
 checkSnapshot(fresh);const t=pending.request.p_session;
 function confirmed(progress){const receipt=progress.sessions[t.base_revision];return receipt?.session_id===t.session_id&&receipt.date===t.date&&same(receipt.events,t.events)}
 if(!confirmed(receiptProgress)||fresh.revision<receiptProgress.revision||!confirmed(fresh.progress)||fresh.revision===receiptProgress.revision&&!same(fresh.progress,receiptProgress))throw Error("Облачное подтверждение не совпало; очередь сохранена");
 return fresh;
}
