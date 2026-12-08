function dayIn(tz){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());return ["year","month","day"].map(k=>parts.find(p=>p.type===k).value).join("-")}

function addDays(day,n){const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}

function emptyProgress(c){return {schema_version:1,revision:0,collection_id:c.collection_id,states:{},review_log:[],sessions:[],note:"Локальный прогресс веб-приложения."}}

function assert(ok,msg){if(!ok)throw new Error(msg)}

function validDay(d){return typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d}

function validate(c,s,p){
 const ids=new Set(c.cards.map(x=>x.id)), dirs=["es-ru","ru-es"], ratings=["unknown","hard","known"];
 assert(p&&p.schema_version===1&&p.collection_id===c.collection_id&&Number.isInteger(p.revision)&&p.revision>=0,"Несовместимая база");
 assert(p.states&&typeof p.states==="object"&&!Array.isArray(p.states)&&Array.isArray(p.review_log)&&Array.isArray(p.sessions),"Неверный формат прогресса");
 const pair=(id,d)=>ids.has(id)&&dirs.includes(d);
 for(const [k,v] of Object.entries(p.states)){const [id,d,...extra]=k.split(":");assert(!extra.length&&pair(id,d)&&Number.isInteger(v.stage)&&v.stage>=0&&v.stage<=s.interval_days.length&&validDay(v.due)&&validDay(v.last_review)&&ratings.includes(v.last_rating)&&Number.isInteger(v.reviews)&&v.reviews>0&&Number.isInteger(v.lapses)&&v.lapses>=0&&v.lapses<=v.reviews,"Некорректное состояние карточки")}
 const eids=new Set(), sids=new Set(), flattened=[];
 for(const a of p.sessions){assert(typeof a.session_id==="string"&&a.session_id&&!sids.has(a.session_id)&&validDay(a.date)&&Array.isArray(a.events)&&a.events.length>0,"Некорректное занятие");sids.add(a.session_id);const first=new Map(),retry=new Set(),counts={};a.events.forEach((e,i)=>{const k=e.card_id+":"+e.direction;assert(pair(e.card_id,e.direction)&&ratings.includes(e.rating)&&[1,2].includes(e.pass),"Некорректная оценка");if(e.pass===1){assert(!first.has(k),"Повтор первого прохода");first.set(k,e.rating);counts[e.rating]=(counts[e.rating]||0)+1}else{assert(first.has(k)&&first.get(k)!=="known"&&!retry.has(k),"Некорректное закрепление");retry.add(k)}flattened.push({...e,event_id:a.session_id+":"+(i+1),session_id:a.session_id,date:a.date})});assert(a.first_pass_counts&&ratings.every(k=>(a.first_pass_counts[k]||0)===(counts[k]||0)),"Несовпадение статистики")}
 assert(flattened.length===p.review_log.length,"Несовпадение журнала");
 p.review_log.forEach((e,i)=>{const f=flattened[i];assert(!eids.has(e.event_id)&&["card_id","direction","rating","pass","event_id","session_id","date"].every(k=>e[k]===f[k]),"Несовпадение событий");eids.add(e.event_id)});
 assert(p.revision===p.sessions.length,"Несовпадение ревизии");
}

function plan(c,s,p,day,id){
 validate(c,s,p);assert(validDay(day),"Некорректная дата");
 const cap=s.cards_per_session,reserve=Math.min(cap-1,Math.ceil(cap*s.remedial_reserve_percent/100)),base=cap-reserve;
 let pct=s.new_cards_percent;const recent=new Set(p.sessions.slice(-3).map(x=>x.session_id));const ev=p.review_log.filter(x=>recent.has(x.session_id)&&x.pass===1);if(s.adaptive_load&&ev.length>=10){const r=ev.filter(x=>x.rating==="known").length/ev.length;if(r<.5)pct=Math.min(pct,10);else if(r<.7)pct=Math.min(pct,20)}
 const fresh=[],due=[],cmp=(a,b)=>a<b?-1:a>b?1:0;
 for(const x of c.cards){if(x.language!==s.language||x.level!==s.level||!x.topics.some(t=>s.topic_ids.includes(t)))continue;const dirs=s.direction==="forward"?["es-ru"]:s.direction==="reverse"?["ru-es"]:["es-ru","ru-es"];for(const d of dirs){const state=p.states[x.id+":"+d],item={card_id:x.id,direction:d};if(state){if(state.due<=day)due.push({...item,due:state.due,stage:state.stage})}else if(d!=="ru-es"||s.direction==="reverse"||(p.states[x.id+":es-ru"]?.stage||0)>=1)fresh.push(item)}}
 due.sort((a,b)=>cmp(a.due,b.due)||a.stage-b.stage||cmp(a.card_id,b.card_id)||cmp(a.direction,b.direction));fresh.sort((a,b)=>Number(a.direction==="ru-es")-Number(b.direction==="ru-es")||cmp(a.card_id,b.card_id)||cmp(a.direction,b.direction));
 const used=new Set(),tasks=[];let n=0;
 for(const t of due){if(tasks.length>=base)break;if(!used.has(t.card_id)){tasks.push({card_id:t.card_id,direction:t.direction});used.add(t.card_id)}}
 for(const t of fresh){if(tasks.length>=base||n>=Math.min(base,Math.ceil(cap*pct/100)))break;if(!used.has(t.card_id)){tasks.push(t);used.add(t.card_id);n++}}
 return {schema_version:1,session_id:id,date:day,base_revision:p.revision,attempt_cap:cap,first_pass:tasks,new_count:n,due_count:due.length,remaining_attempts:cap-tasks.length}
}

function apply(c,s,p,session){
 validate(c,s,p);const out=JSON.parse(JSON.stringify(p));const old=out.sessions.find(x=>x.session_id===session.session_id);if(old){assert(old.date===session.date&&JSON.stringify(old.events)===JSON.stringify(session.events),"Конфликт ID");return out}
 assert(p.revision===session.base_revision,"Ревизия изменилась");const expected=plan(c,s,p,session.date,session.session_id);const allowed=new Set(expected.first_pass.map(x=>x.card_id+":"+x.direction));assert(session.events.length>0&&session.events.length<=expected.attempt_cap,"Некорректная нагрузка");
 const first=new Map(),retries=new Set(),counts={};session.events.forEach((e,i)=>{const k=e.card_id+":"+e.direction,r=e.rating;assert(allowed.has(k)&&["known","hard","unknown"].includes(r)&&[1,2].includes(e.pass),"Недопустимая попытка");if(e.pass===1){assert(!first.has(k),"Дублирование");first.set(k,r);counts[r]=(counts[r]||0)+1;const prior=out.states[k]||{stage:0,reviews:0,lapses:0};assert(!prior.last_review||prior.last_review<=session.date,"Дата раньше предыдущего повторения");let stage=prior.stage,interval=1;if(r==="known"){stage=Math.min(stage+1,s.interval_days.length);interval=s.interval_days[stage-1]}else if(r==="unknown"){stage=0}else{stage=Math.max(0,stage-1);interval=Math.min(3,Math.max(1,s.interval_days[Math.max(0,stage-1)]))}out.states[k]={stage,due:addDays(session.date,interval),last_review:session.date,last_rating:r,reviews:prior.reviews+1,lapses:prior.lapses+Number(r==="unknown")}}else{assert(first.has(k)&&first.get(k)!=="known"&&!retries.has(k),"Некорректное закрепление");retries.add(k);if(r==="unknown"){out.states[k].stage=0;out.states[k].due=addDays(session.date,1)}}out.review_log.push({...e,event_id:session.session_id+":"+(i+1),session_id:session.session_id,date:session.date})});out.sessions.push({session_id:session.session_id,date:session.date,events:session.events,first_pass_counts:counts});out.revision++;validate(c,s,out);return out
}
