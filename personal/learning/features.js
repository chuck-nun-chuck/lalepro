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

/* v0.6.3: conservative, scoped, advisory only. Thresholds are policy, not validated proficiency measures. */
function adaptiveDecision(m,recall,days,unique,pct,due,enabled){
 if(!enabled)return {code:"disabled",percent:pct};
 if(m.sample<10||days<3||unique<5)return {code:"insufficient",percent:pct};
 const below=(x,threshold)=>x.known*100<x.sample*threshold;
 if(below(m,50))return {code:"reduce",percent:Math.min(pct,10)};
 if(below(m,70)||recall.sample>=5&&below(recall,70))return {code:"review",percent:Math.min(pct,20)};
 if(m.known*100>m.sample*85&&recall.sample>=5&&!below(recall,80)&&due===0&&pct<40)
  return {code:"increase",percent:Math.min(40,pct+5)};
 return {code:"maintain",percent:pct};
}
function teacherAdaptive(cards,s,p,day){
 validate(cards,s,p);contractDay(day);
 assert(p.sessions.every(x=>x.date<=day),"Дата отчёта раньше истории");
 const start=addDays(day,-6),dirs=s.direction==="forward"?["es-ru"]:s.direction==="reverse"?["ru-es"]:["es-ru","ru-es"];
 const eligible=new Map(cards.cards.filter(c=>c.language===s.language&&c.level===s.level&&c.topics.some(t=>s.topic_ids.includes(t))).map(c=>[c.id,c]));
 const daily=new Set(),prior=new Map(),recent=[],delayed=[];
 for(const e of p.review_log){
  if(e.pass!==1||!eligible.has(e.card_id)||!dirs.includes(e.direction))continue;
  const k=e.card_id+":"+e.direction,dk=k+":"+e.date;
  if(daily.has(dk))continue;daily.add(dk);
  if(e.date>=start&&e.date<=day){recent.push(e);if(prior.has(k)&&prior.get(k)<e.date)delayed.push(e)}
  prior.set(k,e.date);
 }
 const metric=teacherMetric(recent),recall=teacherMetric(delayed),days=new Set(recent.map(e=>e.date)).size,unique=new Set(recent.map(e=>e.card_id)).size;
 const now=plan(cards,s,p,day,"adaptive-current");
 let decision=adaptiveDecision(metric,recall,days,unique,s.new_cards_percent,now.due_count,s.adaptive_load);
 let next=plan(cards,{...s,new_cards_percent:decision.percent},p,day,"adaptive-preview");
 // Do not suggest a setting that makes a currently available lesson empty.
 if(!next.first_pass.length&&now.first_pass.length){decision={code:"maintain_available",percent:s.new_cards_percent};next=now}
 const directionStats=Object.fromEntries(dirs.map(d=>[d,teacherMetric(recent.filter(e=>e.direction===d))]));
 let weaker=null;
 if(dirs.length===2){
  const a=directionStats["es-ru"],b=directionStats["ru-es"];
  if(a.sample>=5&&b.sample>=5&&Math.abs(a.known/a.sample-b.known/b.sample)>=0.20-1e-12)weaker=a.known/a.sample<b.known/b.sample?"es-ru":"ru-es";
 }
 const topics=s.topic_ids.map(id=>{
  const ev=recent.filter(e=>eligible.get(e.card_id).topics.includes(id));
  return {id,title:cards.topics.find(t=>t.id===id).title,...teacherMetric(ev),unique:new Set(ev.map(e=>e.card_id)).size};
 }).filter(x=>x.sample>=5&&x.unique>=3&&x.known*100<x.sample*70)
   .sort((a,b)=>a.known/a.sample-b.known/b.sample||b.sample-a.sample||(a.id<b.id?-1:a.id>b.id?1:0)).slice(0,3);
 const counts=x=>({first_pass:x.first_pass.length,new_count:x.new_count,due_directions:x.due_count,attempt_cap:x.attempt_cap});
 return {window_start:start,as_of:day,source_revision:p.revision,settings_revision:s.revision,metric,recall,days,unique,
  decision:decision.code,current_percent:s.new_cards_percent,suggested_percent:decision.percent,
  weaker_direction:weaker,weak_topics:topics,current:counts(now),preview:counts(next)};
}
