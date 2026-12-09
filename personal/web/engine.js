function dayIn(tz){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());return ["year","month","day"].map(k=>parts.find(p=>p.type===k).value).join("-")}

function addDays(day,n){const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}

function emptyProgress(c){return {schema_version:1,revision:0,collection_id:c.collection_id,states:{},review_log:[],sessions:[],note:"Локальный прогресс веб-приложения."}}

function assert(ok,msg){if(!ok)throw new Error(msg)}

function validDay(d){return typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d}

function contractObject(x){return x!==null&&typeof x==="object"&&!Array.isArray(x)}
function contractFields(x,keys){const expected=keys.split(" ");assert(contractObject(x)&&Object.keys(x).length===expected.length&&expected.every(k=>Object.hasOwn(x,k)),"Unexpected fields")}
function contractInt(x,lo,hi){return Number.isSafeInteger(x)&&x>=lo&&x<=hi}
function contractText(x){return typeof x==="string"&&x.trim().length>0}
function contractId(x){assert(contractText(x)&&Array.from(x).length<=128&&!x.includes(":"),"Invalid ID")}
function contractDay(x){assert(validDay(x)&&!x.startsWith("0000"),"Invalid date")}
function contractCanonical(x){
 if(Array.isArray(x))return x.map(contractCanonical);
 if(contractObject(x))return Object.fromEntries(Object.keys(x).sort().map(k=>[k,contractCanonical(x[k])]));
 assert(x===null||typeof x==="string"||typeof x==="boolean"||typeof x==="number"&&Number.isFinite(x),"Invalid JSON value");return x;
}
function contractEqual(a,b){return JSON.stringify(contractCanonical(a))===JSON.stringify(contractCanonical(b))}
function contractEvent(e,ids){
 contractFields(e,"card_id direction rating pass");
 assert(typeof e.card_id==="string"&&ids.has(e.card_id)&&["es-ru","ru-es"].includes(e.direction)&&["known","hard","unknown"].includes(e.rating)&&contractInt(e.pass,1,2),"Invalid event");
}
function contractTransition(states,day,events,ids,intervals){
 assert(Array.isArray(events)&&events.length>=1&&events.length<=100,"Invalid events");
 const first=new Map(),used=new Set(),repeated=new Set(),counts={};
 for(const e of events){
  contractEvent(e,ids);const k=e.card_id+":"+e.direction,r=e.rating;
  if(e.pass===1){
   assert(!used.has(e.card_id),"Duplicate first pass");used.add(e.card_id);first.set(k,r);counts[r]=(counts[r]||0)+1;
   const old=states[k]||{stage:0,reviews:0,lapses:0};assert(!old.last_review||old.last_review<=day,"Out-of-order review");
   let stage=old.stage,interval=1;
   if(r==="known"){stage=Math.min(stage+1,intervals.length);interval=intervals[stage-1]}
   else if(r==="unknown"){stage=0}else{stage=Math.max(0,stage-1);interval=Math.min(3,Math.max(1,intervals[Math.max(0,stage-1)]))}
   const due=addDays(day,interval);contractDay(due);
   states[k]={stage,due,last_review:day,last_rating:r,reviews:old.reviews+1,lapses:old.lapses+Number(r==="unknown")};
  }else{
   assert(first.has(k)&&first.get(k)!=="known"&&!repeated.has(k),"Invalid remedial pass");repeated.add(k);
   if(r==="unknown"){const due=addDays(day,1);contractDay(due);states[k].stage=0;states[k].due=due}
  }
 }
 return counts;
}
function validate(c,s,p){
 assert([c,s,p].every(x=>contractObject(x)&&x.schema_version===1),"Unsupported schema");
 assert(contractText(c.collection_id)&&c.collection_id===p.collection_id&&Array.isArray(c.cards),"Wrong collection");
 const ids=new Set(),words=new Set();
 for(const x of c.cards){
  assert(contractObject(x)&&["id","text","meaning","language","level"].every(k=>contractText(x[k])),"Invalid card");contractId(x.id);
  assert(Array.isArray(x.topics)&&x.topics.every(contractText),"Invalid topics");
  const word=x.text.trim().toLowerCase();assert(!ids.has(x.id)&&!words.has(word),"Duplicate card");ids.add(x.id);words.add(word);
 }
 for(const [k,lo,hi] of [["cards_per_session",5,100],["new_cards_percent",0,100],["remedial_reserve_percent",0,100]])assert(contractInt(s[k],lo,hi),"Invalid setting "+k);
 assert(["forward","reverse","mixed"].includes(s.direction)&&typeof s.adaptive_load==="boolean"&&contractText(s.language)&&contractText(s.level)&&Array.isArray(s.topic_ids)&&s.topic_ids.every(contractText),"Invalid settings");
 assert(Array.isArray(s.interval_days)&&s.interval_days.length>=1&&s.interval_days.length<=100&&s.interval_days.every(i=>contractInt(i,1,36500)),"Invalid intervals");
 contractFields(p,"schema_version revision collection_id states review_log sessions note");
 assert(contractObject(p.states)&&Array.isArray(p.review_log)&&Array.isArray(p.sessions)&&typeof p.note==="string"&&contractInt(p.revision,0,Number.MAX_SAFE_INTEGER)&&p.revision===p.sessions.length,"Invalid progress");
 const states=Object.create(null),log=[],seen=new Set();
 for(const a of p.sessions){
  contractFields(a,"session_id date events first_pass_counts");contractId(a.session_id);contractDay(a.date);
  assert(!seen.has(a.session_id),"Duplicate session");seen.add(a.session_id);
  const counts=contractTransition(states,a.date,a.events,ids,s.interval_days);assert(contractEqual(counts,a.first_pass_counts),"Invalid counts");
  a.events.forEach((e,i)=>log.push({...e,event_id:a.session_id+":"+(i+1),session_id:a.session_id,date:a.date}));
 }
 assert(contractEqual(states,p.states)&&contractEqual(log,p.review_log),"History mismatch");
}

function plan(c,s,p,day,id){
 validate(c,s,p);contractDay(day);contractId(id);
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
 validate(c,s,p);contractFields(session,"session_id date base_revision events");
 contractId(session.session_id);contractDay(session.date);
 assert(contractInt(session.base_revision,0,Number.MAX_SAFE_INTEGER)&&Array.isArray(session.events)&&session.events.length>=1&&session.events.length<=100,"Invalid session");
 const ids=new Set(c.cards.map(x=>x.id));session.events.forEach(e=>contractEvent(e,ids));
 const out=JSON.parse(JSON.stringify(p)),i=out.sessions.findIndex(x=>x.session_id===session.session_id);
 if(i>=0){const old=out.sessions[i];assert(i===session.base_revision&&old.date===session.date&&contractEqual(old.events,session.events),"Session ID conflict");return out}
 assert(p.revision===session.base_revision,"Stale progress");
 const expected=plan(c,s,p,session.date,session.session_id),allowed=new Set(expected.first_pass.map(x=>x.card_id+":"+x.direction));
 assert(session.events.length<=expected.attempt_cap,"Load exceeded");assert(session.events.every(e=>allowed.has(e.card_id+":"+e.direction)),"Invalid event");
 const counts=contractTransition(out.states,session.date,session.events,ids,s.interval_days);
 session.events.forEach((e,i)=>out.review_log.push({...e,event_id:session.session_id+":"+(i+1),session_id:session.session_id,date:session.date}));
 out.sessions.push({session_id:session.session_id,date:session.date,events:JSON.parse(JSON.stringify(session.events)),first_pass_counts:counts});
 out.revision++;validate(c,s,out);return out;
}
