"use strict";
const LEARNING_COLLECTION="ES-CAFE-A1";
const LEARNING_FIELDS=["level","topic_ids","cards_per_session","new_cards_percent","direction","show_examples","adaptive_load"];
function learningSettings(cards,base,patch){
 assert(contractObject(patch)&&Object.keys(patch).length===LEARNING_FIELDS.length&&LEARNING_FIELDS.every(k=>Object.hasOwn(patch,k)),"Неверные настройки");
 assert(["A1","A2"].includes(patch.level)&&["forward","reverse","mixed"].includes(patch.direction),"Неверный уровень или направление");
 assert(contractInt(patch.cards_per_session,5,100)&&contractInt(patch.new_cards_percent,0,100)&&typeof patch.show_examples==="boolean"&&typeof patch.adaptive_load==="boolean","Неверная нагрузка");
 assert(Array.isArray(patch.topic_ids)&&patch.topic_ids.length>0&&new Set(patch.topic_ids).size===patch.topic_ids.length&&patch.topic_ids.every(t=>cards.topics.some(x=>x.id===t)),"Выберите темы");
 assert(cards.cards.some(c=>c.level===patch.level&&c.topics.some(t=>patch.topic_ids.includes(t))),"Нет карточек для выбранного уровня и тем");
 return {...base,...patch};
}
function learningStats(cards,settings,progress,day){
 validate(cards,settings,progress);contractDay(day);
 const first=progress.review_log.filter(x=>x.pass===1);
 const counts={known:0,hard:0,unknown:0};for(const e of first)counts[e.rating]++;
 const words=new Set(first.map(e=>e.card_id));
 const eligible=cards.cards.filter(c=>c.level===settings.level&&c.topics.some(t=>settings.topic_ids.includes(t)));
 const dirs=settings.direction==="forward"?["es-ru"]:settings.direction==="reverse"?["ru-es"]:["es-ru","ru-es"];
 const states=eligible.flatMap(c=>dirs.map(d=>({c,d,state:progress.states[c.id+":"+d]})));
 return {sessions:progress.sessions.length,attempts:progress.review_log.length,firstPass:first.length,counts,uniqueCards:words.size,
  days:new Set(progress.sessions.map(s=>s.date)).size,eligible:eligible.length,due:states.filter(x=>x.state&&x.state.due<=day).length,
  knownRate:first.length?Math.round(counts.known/first.length*100):null,
  difficult:states.filter(x=>x.state&&x.state.last_rating!=="known").sort((a,b)=>b.state.lapses-a.state.lapses||a.state.stage-b.state.stage||a.c.id.localeCompare(b.c.id)).slice(0,8).map(x=>({text:x.c.text,direction:x.d,rating:x.state.last_rating}))};
}
function learningSpeak(text,api=globalThis.speechSynthesis,Utterance=globalThis.SpeechSynthesisUtterance){
 if(!api||!Utterance||typeof api.speak!=="function")return false;
 const u=new Utterance(text);u.lang="es-ES";u.rate=0.9;
 const voices=api.getVoices?.()||[];const voice=voices.find(v=>v.lang.toLowerCase().replace("_","-")==="es-es");
 if(voice)u.voice=voice;api.cancel();api.speak(u);return true;
}

function validateLearningSettings(s){
 assert(contractObject(s)&&contractInt(s.revision,0,2147483647),"Неверная ревизия настроек");
 const patch=Object.fromEntries(LEARNING_FIELDS.map(k=>[k,s[k]]));
 assert(same({...learningSettings(ACCEPTED_CATALOG,BASE_SETTINGS,patch),revision:s.revision},s),"Несовместимые настройки");
 return s;
}

/* v0.6.2: local-only teacher analytics. Input is a validated confirmed snapshot. */
function teacherMetric(events){
 const counts={known:0,hard:0,unknown:0};for(const e of events)counts[e.rating]++;
 return {sample:events.length,...counts,known_percent:events.length?Math.round(1000*counts.known/events.length)/10:null};
}
function teacherAnalytics(cards,s,p,day){
 validate(cards,s,p);contractDay(day);
 assert(p.sessions.every(x=>x.date<=day),"Дата отчёта раньше истории");
 const start=addDays(day,-6),first=p.review_log.filter(x=>x.pass===1);
 const recent=first.filter(e=>e.date>=start&&e.date<=day);
 const prior=new Map(),groups=new Map(),delayed=[],recovered=[];
 for(const e of first){
  const k=e.card_id+":"+e.direction,old=prior.get(k);
  if(!old||old.date<e.date){
   if(old&&e.date>=start&&e.date<=day){delayed.push(e);if(old.rating!=="known")recovered.push(e)}
   prior.set(k,e);
  }
  if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);
 }
 const lookup=new Map(cards.cards.map(c=>[c.id,c])), difficult=[];
 for(const [k,ev] of groups){
  const st=p.states[k];if(st.last_rating==="known")continue;
  const {card_id,direction}=ev[0],c=lookup.get(card_id),m=teacherMetric(ev);
  difficult.push({card_id,direction,spanish:c.text,russian:c.meaning,last_rating:st.last_rating,due:st.due,unknown_count:m.unknown,hard_count:m.hard});
 }
 const cmp=(a,b)=>a<b?-1:a>b?1:0;
 difficult.sort((a,b)=>Number(a.due>day)-Number(b.due>day)||b.unknown_count-a.unknown_count||b.hard_count-a.hard_count||cmp(a.due,b.due)||cmp(a.card_id,b.card_id)||cmp(a.direction,b.direction));
 const next=plan(cards,s,p,day,"teacher-preview"),weak=teacherMetric(recent);
 return {as_of:day,window_start:start,source_revision:p.revision,settings_revision:s.revision,
  recent_first_pass:weak,directions:{"es-ru":teacherMetric(recent.filter(e=>e.direction==="es-ru")),"ru-es":teacherMetric(recent.filter(e=>e.direction==="ru-es"))},
  later_day_recall:teacherMetric(delayed),later_day_after_difficulty:teacherMetric(recovered),
  difficult:difficult.slice(0,10),advice:weak.sample<10?"insufficient_sample":weak.known_percent<70?"prioritize_review":"continue_current_load",
  next_lesson:{attempt_cap:next.attempt_cap,new_count:next.new_count,due_directions:next.due_count,first_pass_count:next.first_pass.length}};
}
