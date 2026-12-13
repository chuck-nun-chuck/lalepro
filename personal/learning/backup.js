"use strict";
const learningBytes=x=>new TextEncoder().encode(JSON.stringify(contractCanonical(x)));
const learningHash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",learningBytes(x))),b=>b.toString(16).padStart(2,"0")).join("");
function validateLearningSource(s){
 contractFields(s,"format version collection_id catalog_version owner_id settings_history receipts events progress current_settings");
 assert(s.format==="lalepro-learning-json"&&s.version===1&&s.collection_id===LEARNING_COLLECTION&&s.catalog_version===2&&typeof s.owner_id==="string"&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s.owner_id),"Неверный формат");
 assert(Array.isArray(s.settings_history)&&s.settings_history.length>0&&s.settings_history.length<=1000&&Array.isArray(s.receipts)&&s.receipts.length<=10000&&Array.isArray(s.events),"Неверная история");
 let prev=BASE_SETTINGS;const histories=s.settings_history.map((h,i)=>{
  contractFields(h,"owner_id collection_id settings_revision document");
  assert(h.owner_id===s.owner_id&&h.collection_id===s.collection_id&&h.settings_revision===i&&h.document.revision===i,"Неверная ревизия настроек");
  const patch=Object.fromEntries(LEARNING_FIELDS.map(k=>[k,h.document[k]])),expected={...learningSettings(ACCEPTED_CATALOG,prev,patch),revision:i};
  assert(same(expected,h.document)&&(i!==0||same(h.document,BASE_SETTINGS)),"Несовместимые настройки");prev=h.document;return h.document;
 });
 assert(same(prev,s.current_settings),"Не совпали настройки");
 let p={schema_version:1,revision:0,collection_id:s.collection_id,states:{},review_log:[],sessions:[],note:"Synthetic learning QA only"};
 const ledger=[];let prior=0;
 for(const [i,row] of s.receipts.entries()){
  contractFields(row,"owner_id collection_id session_id revision request summary committed_at");
  const q=row.request;contractFields(q,"session catalog_version settings_revision temporary_attempt_cap");
  const t=q.session;
  assert(row.owner_id===s.owner_id&&row.collection_id===s.collection_id&&row.revision===i+1&&row.session_id===t.session_id&&t.base_revision===i&&q.catalog_version===2&&contractInt(q.settings_revision,prior,histories.length-1),"Некорректная квитанция");
  prior=q.settings_revision;assert(q.temporary_attempt_cap===null||contractInt(q.temporary_attempt_cap,5,100),"Неверный лимит");
  assert(Number.isFinite(Date.parse(row.committed_at))&&t.date<=learningCommitDay(row.committed_at),"Неверная дата");
  const settings=histories[prior];p=apply(ACCEPTED_CATALOG,{...settings,cards_per_session:q.temporary_attempt_cap??settings.cards_per_session},p,t);
  assert(same(p.sessions[i],row.summary),"Квитанция не совпала");
  t.events.forEach((e,j)=>ledger.push({owner_id:s.owner_id,collection_id:s.collection_id,session_id:t.session_id,ordinal:j+1,card_id:e.card_id,direction:e.direction,pass:e.pass,rating:e.rating,review_date:t.date}));
 }
 const cmp=(a,b)=>a.session_id<b.session_id?-1:a.session_id>b.session_id?1:a.ordinal-b.ordinal;
 assert(same(p,s.progress)&&same(ledger.sort(cmp),[...s.events].sort(cmp)),"История не совпала");return s;
}
async function learningRows(table,order){
 const all=[];for(let i=0;i<1000;i++){const rows=await request("/rest/v1/"+table+"?collection_id=eq.ES-CAFE-A1&select=*&order="+order+"&limit=200&offset="+(i*200));assert(Array.isArray(rows)&&rows.length<=200,"Неверный ответ");all.push(...rows);if(rows.length<200)return all}throw Error("История слишком большая");
}
async function learningCapture(){
 const before=await cloudSnapshot(),uid=auth.uid;
 assert(!rec.draft&&!rec.pending&&!rec.archive.length&&same(before,rec.snapshot),"Обновите облако и завершите занятие");
 const settings_history=await learningRows("lp_settings_history","settings_revision"),receipts=await learningRows("lp_sessions","revision"),events=await learningRows("lp_review_events","session_id,ordinal");
 assert(auth.uid===uid&&same(before,await cloudSnapshot())&&same(await readLocal(uid),rec),"Данные изменились");
 return validateLearningSource({format:"lalepro-learning-json",version:1,collection_id:LEARNING_COLLECTION,catalog_version:2,owner_id:uid,settings_history,receipts,events,progress:before.progress,current_settings:before.settings});
}
async function learningPack(source){validateLearningSource(source);const payload={catalog_sha256:await learningHash(ACCEPTED_CATALOG),source};const archive={payload,sha256:await learningHash(payload)};assert(learningBytes(archive).length<=16*1024*1024,"Копия слишком большая");return archive}
async function learningUnpack(raw,uid){
 const archive=JSON.parse(raw);
 // Exact canonical bytes prevent duplicate keys and ambiguous representations.
 assert(raw===JSON.stringify(contractCanonical(archive)),"Требуется исходный файл экспорта LaLePro");
 contractFields(archive,"payload sha256");contractFields(archive.payload,"catalog_sha256 source");
 assert(archive.sha256===await learningHash(archive.payload)&&archive.payload.catalog_sha256===await learningHash(ACCEPTED_CATALOG),"Неверная контрольная сумма или каталог");
 assert(archive.payload.source?.owner_id===uid,"Резервная копия другого профиля");
 return validateLearningSource(archive.payload.source);
}
function learningDownload(archive,prefix="lalepro-learning-"){const url=URL.createObjectURL(new Blob([learningBytes(archive)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download=prefix+crypto.randomUUID()+".json";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}

function learningCommitDay(stamp){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Madrid",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(stamp));return ["year","month","day"].map(k=>parts.find(p=>p.type===k).value).join("-")}
