"use strict";
const PERSONAL_ORIGIN="__PERSONAL_ORIGIN__", BUILD="__PERSONAL_BUILD__";
if(globalThis.location?.origin!==PERSONAL_ORIGIN||!["/","/index.html"].includes(globalThis.location?.pathname)||globalThis.isSecureContext!==true||!globalThis.crypto?.subtle||!globalThis.indexedDB||!navigator.locks?.request){
 document.getElementById("network").textContent="STOP: неподтверждённый origin или небезопасная среда personal pilot.";throw Error("PERSONAL_ENVIRONMENT_DENIED");
}
const API="https://dlnvoxuvsrhbpygixhsa.supabase.co", KEY="sb_publishable_OVfXi2fHNCTmqv_aUJZQ8w_t5Zy6yIs", DB="lalepro-learning-v050", STORE="profiles";
const $=id=>document.getElementById(id);
let db,auth=null,rec=null,busy=false,revealed=false,settingsShown=null;
let shellStatus="офлайн-оболочка не подтверждена",shellCheck=0;
let practiceState=null,practiceOwner=null;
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
 const rows=await request("/rest/v1/lp_learning?collection_id=eq.ES-CAFE-A1&select=owner_id,collection_id,catalog_version,settings,progress,revision");
 if(!Array.isArray(rows)||rows.length!==1||rows[0].owner_id!==auth.uid||rows[0].collection_id!=="ES-CAFE-A1")throw Error("PILOT_ACCESS_DENIED");
 const x=rows[0],cats=await request("/rest/v1/lp_collections?collection_id=eq.ES-CAFE-A1&version=eq."+encodeURIComponent(x.catalog_version)+"&select=document");
 if(!Array.isArray(cats)||cats.length!==1)throw Error("Коллекция недоступна");
 if(x.catalog_version!==2||!same(cats[0].document,ACCEPTED_CATALOG)||x.progress?.note!=="Synthetic learning QA only")throw Error("QA_ONLY");
 return checkSnapshot({collection_id:x.collection_id,catalog_version:x.catalog_version,settings:x.settings,progress:x.progress,revision:x.revision,cards:cats[0].document});
}
async function syncPending(){
 if(!rec?.pending||!online())return;
 if(rec.pending.conflict){log("Очередь остановлена: требуется согласование.");return}
 const p=rec.pending;
 let response;
 try{response=await request("/rest/v1/rpc/lp_commit_session",{method:"POST",body:p.request})}
 catch(e){const kind=classify(e);if(kind==="conflict"||kind==="blocked"){await persist({pending:{...p,conflict:{kind,code:e.code||null,message:e.message}}});log("STOP "+kind+": "+e.message)}else {log("Очередь сохранена: "+(kind==="auth"?"войдите заново":e.message));if(kind==="auth"){auth=null;rec=null;revealed=false;settingsShown=null;stopSpeech()}}return}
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
  if(d?.version!=="0.5.4-qa1"||d.build!==BUILD||d.total!==9||!Number.isInteger(d.cached)||d.cached<0||d.cached>9){finish("офлайн-оболочка не подтверждена: другая версия worker");return}
  finish(d.ready===true&&d.cached===9?"офлайн-оболочка готова · кеш 9/9":"офлайн-кеш неполный · "+d.cached+"/9");
 };
 try{c.postMessage("PERSONAL_OFFLINE_STATUS",[ch.port2])}catch(_){finish("офлайн-оболочка не подтверждена: ошибка worker")}
}
function render(){
 $("network").textContent=(online()?"Online":"Offline")+" · "+shellStatus;
 $("login").hidden=!!auth;$("workspace").hidden=!auth||!rec;$("loginButton").disabled=busy||!db;
 if(!auth||!rec){clearTeacher();clearPractice();return;}
 renderLearning();
 renderTeacher();
 renderPractice();
 const d=rec.draft,p=rec.pending; $("state").textContent="Облачная ревизия (последняя подтверждённая): "+rec.snapshot.revision+" · карточек "+rec.snapshot.cards.cards.length;
 $("detail").textContent=(d?"Черновик: "+ratingCount(d.events.length):p?"Очередь: 1 занятие · локальная ревизия "+p.candidate.revision:"Нет незавершённых занятий")+" · архив "+(rec.archive?.length||0);
 $("idle").hidden=!!d; $("start").disabled=busy||!!p;$("refresh").disabled=busy||!online()||!!d||!!p;$("sync").disabled=busy||!online()||!p||!!p.conflict;$("logout").disabled=busy;$("reloadLocal").disabled=busy;
 $("card").hidden=!d;$("pending").hidden=!p;
 if(p){$("pendingText").textContent=p.request.p_session.session_id+" · "+ratingCount(p.request.p_session.events.length)+(p.conflict?" · "+p.conflict.message:" · ожидает отправки");$("archive").hidden=!p.conflict;$("archive").disabled=busy||!online()}
 if(d){const t=d.queue[0];$("counter").textContent="Оценок "+d.events.length+" / максимум "+d.cap+" · осталось "+d.queue.length;$("finish").disabled=busy||!d.events.length;$("reveal").hidden=!t||revealed;$("reveal").disabled=busy;$("answer").hidden=!t||!revealed;
 if(t){const c=rec.snapshot.cards.cards.find(c=>c.id===t.card_id);$("front").textContent=t.direction==="es-ru"?c.text:c.meaning;$("back").textContent=t.direction==="es-ru"?c.meaning:c.text;$("examples").textContent=rec.snapshot.settings.show_examples?c.examples.map(e=>e.text+" — "+e.translation).join("\n"):"";$("audio").hidden=t.direction==="ru-es"&&!revealed;$("audio").disabled=busy||!globalThis.speechSynthesis||!globalThis.SpeechSynthesisUtterance}else {$("front").textContent="Занятие завершено";$("audio").hidden=true};
 document.querySelectorAll("[data-rating]").forEach(b=>b.disabled=busy)}
}
$("login").onsubmit=e=>{e.preventDefault();guarded(async()=>{report("Вход в PERSONAL");const email=$("email").value,password=$("password").value;$("password").value="";
 if(!["pilot-qa-a@lalepro.example","pilot-qa-b@lalepro.example"].includes(email.trim().toLowerCase()))throw Error("QA_ONLY");
 const a=await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password},token:null});
 if(typeof a?.access_token!=="string"||!a.access_token||a.access_token.length>16384||typeof a?.user?.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.user.id)||a.user.is_anonymous!==false||!a.user.email_confirmed_at)throw Error("Требуется подтверждённый тестовый аккаунт");
 auth={uid:a.user.id,token:a.access_token};rec=null;try{
 if(!["pilot-qa-a@lalepro.example","pilot-qa-b@lalepro.example"].includes(a.user.email))throw Error("QA_ONLY");
 const admitted=await cloudSnapshot();
 await request("/auth/v1/logout?scope=others",{method:"POST",body:{}});
 log("PASS предыдущие сессии отозваны");
 await recoveryLock(navigator.locks,auth.uid,async()=>{
 const cached=await readLocal(auth.uid);
 if(!cached){const snapshot=admitted;rec=await saveLocal({uid:auth.uid,snapshot,draft:null,pending:null,last:null,archive:[]},0)}
 else{rec=recoveryCheck(cached,auth.uid);if(!rec.draft&&!rec.pending)await persist({snapshot:await cloudSnapshot()});else log("PASS восстановление сохранённого черновика или очереди")}
 log("PASS Auth + учебный каталог QA + IndexedDB");
 if(rec.pending&&!rec.pending.conflict)await syncPending();
 });
 }catch(e){if(auth){try{await request("/auth/v1/logout?scope=global",{method:"POST",body:{}})}catch(_){log("Серверный выход не подтверждён.")}}auth=null;rec=null;revealed=false;throw e}})};
$("logout").onclick=async()=>{
 if(busy)return;busy=true;render();
 let revoked=false;
 try{if(auth&&online()){await request("/auth/v1/logout?scope=global",{method:"POST",body:{}});revoked=true}}
 catch(_){/* do not claim server revocation */}
 finally{auth=null;rec=null;revealed=false;busy=false;$("email").value="";$("password").value="";settingsShown=null;$("backupFile").value="";stopSpeech();report((revoked?"Серверный и локальный выход подтверждены.":"Только локальный выход; серверный отзыв не подтверждён.")+" Черновик и очередь сохранены; при следующем онлайн-входе старые сессии будут отозваны.");render()}
};
function ratingCount(n){return n+" "+(n%100>=11&&n%100<=14?"оценок":n%10===1?"оценка":n%10>=2&&n%10<=4?"оценки":"оценок")}
function stopSpeech(){try{globalThis.speechSynthesis?.cancel()}catch(_){}}
function renderLearning(){
 const s=rec.snapshot.settings, d=rec.draft,p=rec.pending,locked=busy||!!d||!!p||!online();
 const key=auth.uid+":"+s.revision;
 if(settingsShown!==key){settingsShown=key;
  for(const name of ["level","direction","cards_per_session","new_cards_percent"])$(name).value=String(s[name]);
  for(const name of ["show_examples","adaptive_load"])$(name).checked=s[name];
  $("topics").replaceChildren();
  for(const t of ACCEPTED_CATALOG.topics){const l=document.createElement("label"),b=document.createElement("input");b.type="checkbox";b.value=t.id;b.checked=s.topic_ids.includes(t.id);l.append(b,document.createTextNode(t.title));$("topics").append(l)}
 }
 $("settingsFields").disabled=locked;$("backupExport").disabled=locked||!!rec.archive.length;
 for(const id of ["backupFile","backupVerify","backupRestore"])$(id).disabled=busy||!!d||!!p;
 const q=learningStats(rec.snapshot.cards,s,rec.snapshot.progress,dayIn(s.timezone));
 $("stats").textContent="Занятий: "+q.sessions+" · дней: "+q.days+" · карточек встречено: "+q.uniqueCards+"\nОценок: "+q.attempts+" · знаю с первой попытки: "+(q.knownRate===null?"—":q.knownRate+"%")+"\nВ выбранных темах: "+q.eligible+" · к повторению (направления): "+q.due+(q.difficult.length?"\nСложные: "+q.difficult.map(x=>x.text+" ("+x.direction+")").join(", "):"");
}
$("settings").onsubmit=e=>{e.preventDefault();guarded(async()=>{
 if(rec.draft||rec.pending||!online())throw Error("Сначала завершите занятие и синхронизируйте");
 const s=rec.snapshot.settings;
 const patch={level:$("level").value,topic_ids:[...$("topics").querySelectorAll("input:checked")].map(b=>b.value),cards_per_session:Number($("cards_per_session").value),new_cards_percent:Number($("new_cards_percent").value),direction:$("direction").value,show_examples:$("show_examples").checked,adaptive_load:$("adaptive_load").checked};
 const expected=learningSettings(rec.snapshot.cards,s,patch);
 if(same(expected,s)){log("Настройки не изменились");return}
 const res=await request("/rest/v1/rpc/lp_change_learning_settings",{method:"POST",body:{p_base_revision:rec.snapshot.revision,p_settings_revision:s.revision,p_patch:patch}});
 const fresh=await cloudSnapshot();
 if(!["applied","unchanged"].includes(res?.status)||!same(res.settings,fresh.settings)||!same(fresh.settings,{...expected,revision:s.revision+1})||!same(fresh.progress,rec.snapshot.progress))throw Error("Настройки изменились; обновите облако");
 await persist({snapshot:fresh});log("PASS Настройки · ревизия "+fresh.settings.revision);
})};
$("audio").onclick=()=>{try{const t=rec?.draft?.queue[0];if(!t||busy||t.direction==="ru-es"&&!revealed)return;const c=rec.snapshot.cards.cards.find(c=>c.id===t.card_id);if(!learningSpeak(c.text))log("Озвучивание недоступно в браузере")}catch(_){log("Озвучивание недоступно в браузере")}};
$("backupExport").onclick=()=>guarded(async()=>{
 if(rec.draft||rec.pending||rec.archive.length||!online())throw Error("Экспорт доступен после синхронизации, без незавершённых занятий и конфликтов");
 if(!confirm("JSON содержит личную историю оценок и не зашифрован. Храните файл в защищённом месте; не отправляйте его в чат или GitHub. Продолжить?"))return;
 const source=await learningCapture(),archive=await learningPack(source);learningDownload(archive);log("PASS JSON экспорт подготовлен · ревизия "+source.progress.revision+". Проверьте сохранённый файл.");
});
async function checkLocalBackup(restore){
 if(rec.draft||rec.pending)throw Error("Сначала завершите занятие");
 const file=$("backupFile").files?.[0];$("backupFile").value="";
 if(!file||file.size>16*1024*1024)throw Error("Выберите JSON LaLePro размером до 16 МБ");
 const source=await learningUnpack(await file.text(),auth.uid);
 log("PASS резервная копия проверена · ревизия "+source.progress.revision+" · в облаке ничего не изменено");
 if(restore){
  if(!confirm("Сохранить отдельный незашифрованный файл восстановления? Действующий профиль не изменится."))return;
  learningDownload(source,"lalepro-restored-");log("PASS отдельный файл восстановления подготовлен. Проверьте сохранение в Файлах.");
 }
}
$("backupVerify").onclick=()=>guarded(()=>checkLocalBackup(false));
$("backupRestore").onclick=()=>guarded(()=>checkLocalBackup(true));
window.addEventListener("pagehide",stopSpeech);
$("refresh").onclick=()=>guarded(async()=>{if(rec.draft||rec.pending)return;await persist({snapshot:await cloudSnapshot()});log("PASS Refresh")});
$("start").onclick=()=>guarded(async()=>{if(rec.draft||rec.pending)return;const d=beginDraft(rec.snapshot,crypto.randomUUID(),dayIn(rec.snapshot.settings.timezone));if(!d.queue.length){log("Нет карточек на сегодня.");return}revealed=false;await persist({draft:d})});
$("reveal").onclick=()=>{if(!busy){revealed=true;render()}};
document.querySelectorAll("[data-rating]").forEach(b=>b.onclick=()=>guarded(async()=>{if(!revealed||!rec.draft?.queue.length)return;const d=addRating(rec.draft,b.dataset.rating);stopSpeech();revealed=false;await persist({draft:d});if(!d.queue.length)await finish()}));
async function finish(){if(!rec.draft?.events.length)return;stopSpeech();const pending=makePending(rec.snapshot,rec.draft);await persist({draft:null,pending});log("PASS IndexedDB outbox "+pending.request.p_session.session_id);if(online())await syncPending()}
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

function clearTeacher(){
 $("teacherPanel").hidden=true;
 for(const id of ["teacherSummary","teacherAdvice","teacherNext","teacherDifficult","teacherAdaptive","teacherFocus","teacherWeek","teacherTasks"])$(id).replaceChildren();
 $("teacherHandoff").value="";$("teacherPrepareHandoff").disabled=true;
}
function renderTeacher(){
 clearTeacher();
 // Do not expose study answers during an active draft, or treat unconfirmed ratings as facts.
 if(!auth||!rec||rec.draft||rec.pending||busy)return;
 const {cards,settings,progress}=rec.snapshot;
 try{
  const q=teacherAnalytics(cards,settings,progress,dayIn(settings.timezone));
  const fmt=m=>m.sample?m.known+" из "+m.sample+" ("+m.known_percent+"%)":"нет наблюдений";
  $("teacherSummary").textContent="Подтверждённая локальная копия · ревизия "+q.source_revision+" · "+q.window_start+" — "+q.as_of+
   "\nПервые попытки: "+fmt(q.recent_first_pass)+"\nES → RU: "+fmt(q.directions["es-ru"])+"\nRU → ES: "+fmt(q.directions["ru-es"])+
   "\nВспоминание в другой день: "+fmt(q.later_day_recall)+"\nПосле трудности в предыдущий день: "+fmt(q.later_day_after_difficulty);
  $("teacherAdvice").textContent={insufficient_sample:"Мало данных: пока сохраняйте привычную нагрузку.",prioritize_review:"Рекомендация: уделите больше внимания повторению. Настройки не изменены.",continue_current_load:"Рекомендация: продолжайте текущую нагрузку. Настройки не изменены."}[q.advice];
  const w=teacherCalendarWeek(cards,settings,progress,dayIn("Europe/Madrid"));
  const ratingText=m=>m.sample?"Знаю: "+m.known+" · сложно: "+m.hard+" · не знаю: "+m.unknown+" ("+fmt(m)+")":"нет наблюдений";
  $("teacherWeek").textContent=w.window_start+" — "+w.as_of+" · Europe/Madrid · подтверждённая локальная ревизия "+w.source_revision+
   "\nЗанятий: "+w.sessions+" · дней: "+w.days+" · разных карточек: "+w.unique_cards+
   "\nПервые попытки: "+ratingText(w.first_pass)+"\nПовторные попытки: "+ratingText(w.retry)+
   "\nES → RU: "+fmt(w.directions["es-ru"])+" · RU → ES: "+fmt(w.directions["ru-es"])+
   "\nБез учёта несохранённых занятий. Обновите облачную копию для актуальности.";
  const a=teacherAdaptive(cards,settings,progress,q.as_of);
  const reason={disabled:"Адаптивная нагрузка выключена.",insufficient:"Недостаточно данных в выбранном уровне, темах и направлении (нужно 10 наблюдений, 3 дня и 5 карточек).",reduce:"Сократите долю новой лексики.",review:"Уделите больше внимания повторению.",increase:"Можно осторожно увеличить долю новой лексики.",maintain:"Сохраните текущую нагрузку.",maintain_available:"Сохраняйте доступное занятие: предложенное ограничение оставило бы пустой план."}[a.decision];
  $("teacherAdaptive").textContent=reason+"\nВыбранная программа: "+a.metric.sample+" первых ответов за "+a.days+" дн., "+a.unique+" разных карточек; вспоминание в другой день: "+fmt(a.recall)+".\nНовые карточки: "+a.current_percent+"% → "+a.suggested_percent+"% (рекомендация). План: "+a.current.first_pass+" → "+a.preview.first_pass+" первых попыток, новых "+a.current.new_count+" → "+a.preview.new_count+". Настройки не изменены; при желании сохраните их вручную.";
  $("teacherFocus").textContent=a.decision==="disabled"?"":(a.weaker_direction?"Слабее направление: "+a.weaker_direction+". ":"")+(a.weak_topics.length?"Темы для внимания: "+a.weak_topics.map(t=>t.title+" ("+fmt(t)+")").join(", ")+".":"");
  const assignment=teacherAssignments(cards,settings,progress,q.as_of);
  $("teacherTasks").textContent=(assignment.lesson.first_pass?"1. Проведите обычное занятие по текущему плану: "+assignment.lesson.first_pass+" первых попыток, максимум "+assignment.lesson.attempt_cap+".":"1. По текущему плану нет доступных карточек.")+"\n"+(assignment.focus_direction?"Обратите внимание на направление "+assignment.focus_direction+". ":"")+(assignment.practice?"2. Необязательная разговорная практика: "+assignment.practice.title+(assignment.practice.reason==="weak_topic"?" (тема с подтверждёнными трудностями).": " (из выбранной программы)."):"2. Для выбранного уровня и тем пока нет готового диалога.")+"\nДополнительная практика не меняет оценки и расписание повторений.";
  $("teacherPrepareHandoff").disabled=false;
  const n=q.next_lesson;
  $("teacherNext").textContent="По текущим настройкам: "+n.first_pass_count+" первых попыток, из них новых "+n.new_count+"; максимум "+n.attempt_cap+" попыток. К повторению (направления): "+n.due_directions+".";
  for(const x of q.difficult){
   const li=document.createElement("li");li.textContent=x.spanish+" — "+x.russian+" · "+x.direction+" · повтор "+x.due;
   $("teacherDifficult").append(li);
  }
  if(!q.difficult.length){const li=document.createElement("li");li.textContent="Нет карточек с последней первой оценкой «сложно» или «не знаю»."; $("teacherDifficult").append(li)}
  $("teacherPanel").hidden=false;
 }catch(_){clearTeacher();$("teacherSummary").textContent="Отчёт недоступен: не удалось подтвердить историю или дату."; $("teacherPanel").hidden=false}
}

$("teacherPrepareHandoff").onclick=()=>{
 $("teacherHandoff").value="";
 if(!auth||!rec||busy||rec.draft||rec.pending||$("teacherPanel").hidden||$("teacherPrepareHandoff").disabled)return;
 try{const {cards,settings,progress}=rec.snapshot;$("teacherHandoff").value=teacherHandoff(cards,settings,progress,dayIn("Europe/Madrid"));}
 catch(_){$("teacherHandoff").value="Отчёт недоступен: обновите облачную копию."}
};

function practiceAllowed(){return !!(auth&&rec&&!busy&&!rec.draft&&!rec.pending)}
function clearPractice(){
 practiceState=null;practiceOwner=null;
 $("practicePanel").hidden=true;$("practiceTurn").hidden=true;
 $("practiceSelect").replaceChildren();$("practiceAnswer").value="";$("practiceChat").value="";
 $("practiceFeedback").textContent="";$("practicePrompt").textContent="";$("practiceTask").textContent="";$("practiceCounter").textContent="";
}
function renderPractice(){
 if(!practiceAllowed()){clearPractice();return}
 if(practiceOwner!==auth.uid||!$("practiceSelect").options.length){
  clearPractice();practiceOwner=auth.uid;
  for(const s of PRACTICE_SCENARIOS){
   const opt=document.createElement("option");opt.value=s.id;opt.textContent=s.level+" · "+s.title;$("practiceSelect").append(opt);
  }
  const settings=rec.snapshot.settings,preferred=PRACTICE_SCENARIOS.find(s=>s.level===settings.level&&settings.topic_ids.includes(s.topic));
  if(preferred)$("practiceSelect").value=preferred.id;
 }
 $("practicePanel").hidden=false;
}
function showPracticeTurn(){
 const s=practiceScenario(practiceState.id),t=s.turns[practiceState.step];
 $("practiceAnswer").value="";$("practiceFeedback").textContent="";
 $("practiceAnswer").disabled=false;$("practiceCheck").disabled=false;$("practiceNext").hidden=true;
 $("practiceCounter").textContent=(practiceState.step+1)+" / "+s.turns.length;
 $("practicePrompt").textContent=t.prompt;$("practiceTask").textContent=t.task;
 $("practiceListen").disabled=!globalThis.speechSynthesis||!globalThis.SpeechSynthesisUtterance;
 $("practiceTurn").hidden=false;
}
$("practiceSelect").onchange=()=>{
 if(!practiceAllowed())return;stopSpeech();practiceState=null;$("practiceTurn").hidden=true;
 $("practiceAnswer").value="";$("practiceFeedback").textContent="";$("practiceChat").value="";
};
$("practiceStart").onclick=()=>{
 if(!practiceAllowed())return;stopSpeech();
 practiceState={id:practiceScenario($("practiceSelect").value).id,step:0,checked:false};
 $("practiceChat").value="";showPracticeTurn();
};
$("practiceListen").onclick=()=>{
 if(!practiceAllowed()||!practiceState)return;
 try{learningSpeak(practiceScenario(practiceState.id).turns[practiceState.step].prompt)}catch(_){$("practiceFeedback").textContent="Озвучивание недоступно."}
};
$("practiceCheck").onclick=()=>{
 if(!practiceAllowed()||!practiceState||practiceState.checked)return;
 try{
  const result=practiceCheck(practiceState.id,practiceState.step,$("practiceAnswer").value);
  $("practiceFeedback").textContent=(result.match?"Совпадает с одним из образцов.":"Не совпадает с образцами; ваш вариант может быть правильным. Сравните самостоятельно.")+"\nВарианты: "+result.examples.join(" / ")+"\n"+result.tip;
  practiceState.checked=true;$("practiceAnswer").disabled=true;$("practiceCheck").disabled=true;$("practiceNext").hidden=false;
 }catch(_){$("practiceFeedback").textContent="Введите непустой ответ до 500 символов."}
};
$("practiceNext").onclick=()=>{
 if(!practiceAllowed()||!practiceState?.checked)return;stopSpeech();
 const s=practiceScenario(practiceState.id);
 if(practiceState.step+1>=s.turns.length){
  practiceState=null;$("practiceAnswer").value="";$("practicePrompt").textContent="";$("practiceTask").textContent="";
  $("practiceCounter").textContent="";$("practiceFeedback").textContent="Диалог завершён. Оценки в учебную историю не записаны.";
  $("practiceListen").disabled=true;$("practiceNext").hidden=true;return;
 }
 practiceState.step++;practiceState.checked=false;showPracticeTurn();
};
$("practicePrepareChat").onclick=()=>{
 if(!practiceAllowed())return;
 $("practiceChat").value=practiceChatPrompt($("practiceSelect").value);
};
