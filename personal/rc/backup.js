"use strict";
// F7: exact synthetic profile only; browser AES-GCM wire format is interoperable with Personal Backup v2.
const BACKUP_PROJECT="dlnvoxuvsrhbpygixhsa",BACKUP_FORMAT="lalepro-personal-encrypted-backup";
const BACKUP_LIMIT=8*1024*1024, BACKUP_FIXTURE={"cards":{"schema_version":1,"collection_id":"DEV-041","title":"Synthetic DEV 0.4.1","level_note":"test only","topics":[{"id":"dev041","title":"Test topic","parent":"dev"}],"cards":[{"id":"DEV-001","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 001","meaning":"тест 001","examples":[{"text":"Prueba 001.","translation":"Тест 001."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-002","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 002","meaning":"тест 002","examples":[{"text":"Prueba 002.","translation":"Тест 002."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-003","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 003","meaning":"тест 003","examples":[{"text":"Prueba 003.","translation":"Тест 003."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-004","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 004","meaning":"тест 004","examples":[{"text":"Prueba 004.","translation":"Тест 004."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-005","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 005","meaning":"тест 005","examples":[{"text":"Prueba 005.","translation":"Тест 005."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-006","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 006","meaning":"тест 006","examples":[{"text":"Prueba 006.","translation":"Тест 006."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-007","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 007","meaning":"тест 007","examples":[{"text":"Prueba 007.","translation":"Тест 007."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-008","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 008","meaning":"тест 008","examples":[{"text":"Prueba 008.","translation":"Тест 008."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-009","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 009","meaning":"тест 009","examples":[{"text":"Prueba 009.","translation":"Тест 009."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-010","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 010","meaning":"тест 010","examples":[{"text":"Prueba 010.","translation":"Тест 010."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-011","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 011","meaning":"тест 011","examples":[{"text":"Prueba 011.","translation":"Тест 011."}],"content_version":1,"source":"synthetic_test"},{"id":"DEV-012","type":"word","language":"es","translation_language":"ru","level":"A1","region":"ES","register":"neutral_colloquial","topics":["dev041"],"text":"prueba 012","meaning":"тест 012","examples":[{"text":"Prueba 012.","translation":"Тест 012."}],"content_version":1,"source":"synthetic_test"}]},"settings":{"schema_version":1,"language":"es","translation_language":"ru","region":"ES","timezone":"Europe/Madrid","level":"A1","topic_ids":["dev041"],"cards_per_session":20,"new_cards_percent":30,"direction":"mixed","show_examples":true,"adaptive_load":true,"ratings":["unknown","hard","known"],"interval_days":[1,3,7,14,30,60,120],"remedial_reserve_percent":20,"max_remedial_per_card":1,"enabled_modules":["flashcards"],"schedule_enabled":false,"revision":0},"progress":{"schema_version":1,"revision":0,"collection_id":"DEV-041","states":{},"review_log":[],"sessions":[],"note":"Synthetic test only"},"session1":{"session_id":"dev041-01","date":"2026-12-08","base_revision":0,"events":[{"card_id":"DEV-001","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-002","direction":"es-ru","pass":1,"rating":"hard"},{"card_id":"DEV-003","direction":"es-ru","pass":1,"rating":"unknown"},{"card_id":"DEV-004","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-005","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-006","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-002","direction":"es-ru","pass":2,"rating":"known"},{"card_id":"DEV-003","direction":"es-ru","pass":2,"rating":"unknown"}]},"session2":{"session_id":"dev041-02","date":"2026-12-09","base_revision":1,"events":[{"card_id":"DEV-001","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-002","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-003","direction":"es-ru","pass":1,"rating":"hard"},{"card_id":"DEV-004","direction":"es-ru","pass":1,"rating":"unknown"},{"card_id":"DEV-005","direction":"es-ru","pass":1,"rating":"hard"},{"card_id":"DEV-006","direction":"es-ru","pass":1,"rating":"known"},{"card_id":"DEV-004","direction":"es-ru","pass":2,"rating":"known"},{"card_id":"DEV-005","direction":"es-ru","pass":2,"rating":"unknown"},{"card_id":"DEV-007","direction":"es-ru","pass":1,"rating":"known"}]},"expected_postgres_jsonb_md5":["01b085967c8fdef9b643691879307ca7","1395597a3fc2e513b504bb466658817e"]};
const backupBytes=x=>new TextEncoder().encode(JSON.stringify(contractCanonical(x)));
const backupHex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
const backupHash=async b=>backupHex(await crypto.subtle.digest("SHA-256",b));
function ratingsText(n){assert(contractInt(n,0,100),"Invalid count");const a=n%100,b=n%10;return n+" "+(a>=11&&a<=14?"оценок":b===1?"оценка":b>=2&&b<=4?"оценки":"оценок")}
function backupPacket(packet,base,mode,receipts){
 contractFields(packet,"request candidate "+(mode==="last"?"receipt":"conflict"));
 const r=packet.request;contractFields(r,"p_collection p_catalog_version p_settings_revision p_session p_cap");
 assert(r.p_collection==="DEV-041"&&r.p_catalog_version===1&&r.p_settings_revision===0&&r.p_cap===null,"Неизвестная версия очереди");
 const t=r.p_session;const d=recoveryReplay(base,t.session_id,t.date,t.events),expected=makePending(base,d);
 assert(same(expected.request,r)&&same(expected.candidate,packet.candidate),"Повреждён пакет");
 if(mode==="last"){assert(["applied","already_applied"].includes(packet.receipt)&&same(receipts[t.base_revision]?.request,{session:t,catalog_version:1,settings_revision:0,temporary_attempt_cap:null}),"Нет квитанции")}
 else if(packet.conflict!==null){
 const c=packet.conflict;assert(contractObject(c)&&["conflict","blocked","verify"].includes(c.kind)&&["STALE_REVISION","SNAPSHOT_CONFLICT","SESSION_ID_CONFLICT","Некорректный ответ RPC","Нет подтверждения занятия","Расхождение серверного и локального алгоритмов"].includes(c.message)&&[undefined,null,"40001","23505"].includes(c.code)&&Object.keys(c).every(k=>["kind","message","code"].includes(k)),"Неизвестный конфликт");
 }else assert(mode!=="archive","Архив без конфликта");
}
async function backupValidate(s,expectedProfile){
 contractFields(s,"schema_version environment project_id origin build capture_kind captured_at collection_id owner_id profile catalogs settings snapshot receipts cloud_events local");
 assert(s.schema_version===2&&s.environment==="lalepro-personal"&&s.project_id===BACKUP_PROJECT&&s.origin===PERSONAL_ORIGIN&&s.build===BUILD&&s.capture_kind==="browser"&&s.collection_id==="DEV-041","Неверный контур резервной копии");
 assert(typeof s.owner_id==="string"&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s.owner_id)&&s.profile===expectedProfile&&s.profile===await backupHash(new TextEncoder().encode("lalepro-personal/profile/v2:"+BACKUP_PROJECT+":"+s.owner_id)),"Чужой профиль");
 assert(same(s.catalogs,[{version:1,document:BACKUP_FIXTURE.cards}])&&same(s.settings,[{revision:0,document:BACKUP_FIXTURE.settings}]),"Непринятая версия");
 contractFields(s.snapshot,"catalog_version settings_revision progress");assert(s.snapshot.catalog_version===1&&s.snapshot.settings_revision===0,"Неверная версия");
 assert(Array.isArray(s.receipts)&&s.receipts.length<=512&&Array.isArray(s.cloud_events)&&s.cloud_events.length<=51200,"Слишком большая история");
 const c=BACKUP_FIXTURE.cards,settings=BACKUP_FIXTURE.settings,base=BACKUP_FIXTURE.progress;
 let p=base;const prefix=[base],ledger=[],seen=new Set();
 for(const [i,row] of s.receipts.entries()){
  contractFields(row,"owner_id collection_id session_id revision request summary committed_at");
  const q=row.request;contractFields(q,"session catalog_version settings_revision temporary_attempt_cap");
  const t=q.session;assert(row.owner_id===s.owner_id&&row.collection_id==="DEV-041"&&row.revision===i+1&&row.session_id===t.session_id&&t.base_revision===i&&!seen.has(t.session_id)&&q.catalog_version===1&&q.settings_revision===0,"Нарушена история квитанций");seen.add(t.session_id);
  const ts=Date.parse(row.committed_at);assert(Number.isFinite(ts)&&ts<=Date.parse(s.captured_at)&&validDay(t.date)&&t.date<=new Intl.DateTimeFormat("en-CA",{timeZone:settings.timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(ts)),"Неверное время квитанции");
  assert(q.temporary_attempt_cap===null||contractInt(q.temporary_attempt_cap,5,100),"Неверный лимит");
  p=apply(c,{...settings,cards_per_session:q.temporary_attempt_cap??settings.cards_per_session},p,t);
  assert(same(row.summary,p.sessions[i]),"Квитанция не совпадает");prefix.push(p);
  for(const [j,e] of t.events.entries())ledger.push({owner_id:s.owner_id,collection_id:"DEV-041",session_id:t.session_id,ordinal:j+1,card_id:e.card_id,direction:e.direction,pass:e.pass,rating:e.rating,review_date:t.date});
 }
 assert(same(p,s.snapshot.progress),"Облачный снимок не совпадает");
 const cmp=(a,b)=>a.session_id<b.session_id?-1:a.session_id>b.session_id?1:a.ordinal-b.ordinal;
 assert(same([...ledger].sort(cmp),[...s.cloud_events].sort(cmp)),"Журнал оценок не совпадает");
 const l=s.local;
 if(l!==null){
  contractFields(l,"uid gen snapshot draft pending last archive");
  assert(l.uid===s.owner_id&&contractInt(l.gen,1,Number.MAX_SAFE_INTEGER)&&Array.isArray(l.archive)&&l.archive.length<=64&&!(l.draft&&l.pending),"Некорректная локальная запись");
  const n=l.snapshot.revision;assert(contractInt(n,0,p.revision),"Неизвестная локальная ревизия");
  const at=i=>({collection_id:"DEV-041",catalog_version:1,settings,progress:prefix[i],revision:i,cards:c});
  assert(same(l.snapshot,at(n)),"Локальный снимок не совпадает");
  recoveryCheck(l,l.uid);
  const ids=new Set();
  if(l.draft){assert(!seen.has(l.draft.id),"Черновик уже сохранён");ids.add(l.draft.id)}
  for(const [mode,packet] of [["pending",l.pending],["last",l.last],...l.archive.map(a=>["archive",a])]){
   if(packet===null){assert(mode!=="archive","Пустой архив");continue}
   const t=packet.request.p_session;assert(contractInt(t.base_revision,0,n)&&!ids.has(t.session_id),"Неверная локальная очередь");ids.add(t.session_id);
   assert(mode==="pending"?t.base_revision===n:mode==="last"?t.base_revision<n:true,"Неверная ревизия очереди");
   backupPacket(packet,at(t.base_revision),mode,s.receipts);
  }
 }
 return s;
}
async function backupSeal(source,keyBytes,expectedProfile){
 await backupValidate(source,expectedProfile);
 assert(keyBytes instanceof Uint8Array&&keyBytes.length===32,"Требуется ключ из 32 байт");
 const nonce=crypto.getRandomValues(new Uint8Array(12)),header={format:BACKUP_FORMAT,version:2,algorithm:"AES-256-GCM",project_id:BACKUP_PROJECT,origin:PERSONAL_ORIGIN,backup_id:crypto.randomUUID(),created_at:new Date().toISOString(),nonce:backupHex(nonce)};
 const payload=backupBytes({source,sha256:await backupHash(backupBytes(source))});assert(payload.length<=BACKUP_LIMIT,"Копия слишком большая");
 const key=await crypto.subtle.importKey("raw",keyBytes,"AES-GCM",false,["encrypt","decrypt"]);
 const ct=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce,additionalData:backupBytes(header),tagLength:128},key,payload));
 const checked=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:nonce,additionalData:backupBytes(header),tagLength:128},key,ct));
 assert(await backupHash(checked)===await backupHash(payload),"Проверка шифрования не выполнена");
 let raw="";for(let i=0;i<ct.length;i+=16384)raw+=String.fromCharCode(...ct.subarray(i,i+16384));
 const result={header,ciphertext:btoa(raw),sha256:await backupHash(ct)};
 payload.fill(0);checked.fill(0);return result;
}
async function backupRows(table,order){
 const all=[];
 for(let offset=0;offset<=52000;offset+=200){
  const r=await request("/rest/v1/"+table+"?collection_id=eq.DEV-041&select=*&order="+order+"&limit=200&offset="+offset);
  assert(Array.isArray(r)&&r.length<=200,"Некорректная история");all.push(...r);if(r.length<200)return all;
 }
 throw Error("Слишком большая история");
}
async function backupCapture(){
 const before=await cloudSnapshot(),uid=auth.uid,profile=await backupHash(new TextEncoder().encode("lalepro-personal/profile/v2:"+BACKUP_PROJECT+":"+uid));
 const cat=await backupRows("lp_collections","version"),hist=await backupRows("lp_settings_history","settings_revision"),receipts=await backupRows("lp_sessions","revision"),events=await backupRows("lp_review_events","session_id,ordinal");
 const after=await cloudSnapshot();assert(same(before,after)&&auth.uid===uid,"Облако изменилось; повторите экспорт");
 assert(cat.every(r=>r.collection_id==="DEV-041")&&hist.every(r=>r.owner_id===uid&&r.collection_id==="DEV-041"),"Чужая история");
 const local=await readLocal(uid);assert(same(local,rec),"Локальная запись изменилась");
 return {schema_version:2,environment:"lalepro-personal",project_id:BACKUP_PROJECT,origin:PERSONAL_ORIGIN,build:BUILD,capture_kind:"browser",captured_at:new Date().toISOString(),collection_id:"DEV-041",owner_id:uid,profile,catalogs:cat.map(({version,document})=>({version,document})),settings:hist.map(({settings_revision,document})=>({revision:settings_revision,document})),snapshot:{catalog_version:before.catalog_version,settings_revision:before.settings.revision,progress:before.progress},receipts,cloud_events:events,local};
}
function backupDownload(name,bytes,type){
 const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
