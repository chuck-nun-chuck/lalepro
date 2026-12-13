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

/* v0.6.4: authored practice, not LLM grading. No storage or network. */
const PRACTICE_SCENARIOS=[
  {
    "id": "cafe",
    "topic": "cafe_restaurant",
    "level": "A1",
    "title": "Заказ в кафе",
    "learner": "клиент",
    "partner": "официант",
    "turns": [
      {
        "prompt": "Buenos días, ¿qué le pongo?",
        "task": "Закажите кофе с молоком.",
        "examples": [
          "Un café con leche, por favor.",
          "Quiero un café con leche, por favor."
        ],
        "tip": "por favor — вежливая просьба; un café — мужской род."
      },
      {
        "prompt": "¿Algo más?",
        "task": "Скажите, что больше ничего не нужно, и поблагодарите.",
        "examples": [
          "Nada más, gracias.",
          "No, gracias."
        ],
        "tip": "Nada más — больше ничего."
      }
    ]
  },
  {
    "id": "car",
    "topic": "car_service",
    "level": "A1",
    "title": "В автосервисе",
    "learner": "водитель",
    "partner": "механик",
    "turns": [
      {
        "prompt": "Buenos días, ¿en qué puedo ayudarle?",
        "task": "Скажите, что у машины проблема.",
        "examples": [
          "Mi coche tiene un problema.",
          "Tengo un problema con el coche."
        ],
        "tip": "tener un problema con — иметь проблему с."
      },
      {
        "prompt": "¿Cuándo quiere traer el coche?",
        "task": "Спросите, можно ли завтра.",
        "examples": [
          "¿Puedo traerlo mañana?",
          "¿Puede ser mañana?"
        ],
        "tip": "traerlo — привезти его (автомобиль)."
      }
    ]
  },
  {
    "id": "transport",
    "topic": "city_transport",
    "level": "A1",
    "title": "На автобусной остановке",
    "learner": "пассажир",
    "partner": "местный житель",
    "turns": [
      {
        "prompt": "Hola, ¿necesita ayuda?",
        "task": "Спросите, где автобусная остановка.",
        "examples": [
          "¿Dónde está la parada de autobús?",
          "¿Dónde está la parada del autobús?"
        ],
        "tip": "Dónde está — где находится."
      },
      {
        "prompt": "Está al final de la calle.",
        "task": "Спросите, далеко ли это.",
        "examples": [
          "¿Está lejos?",
          "¿Está muy lejos?"
        ],
        "tip": "lejos — далеко."
      }
    ]
  },
  {
    "id": "routine",
    "topic": "daily_routine",
    "level": "A1",
    "title": "Распорядок дня",
    "learner": "собеседник",
    "partner": "знакомый",
    "turns": [
      {
        "prompt": "¿A qué hora te levantas?",
        "task": "Скажите, что встаёте в семь.",
        "examples": [
          "Me levanto a las siete.",
          "Me levanto a las siete de la mañana."
        ],
        "tip": "levantarse — возвратный глагол; a las siete."
      },
      {
        "prompt": "¿Qué haces después?",
        "task": "Скажите, что завтракаете.",
        "examples": [
          "Desayuno.",
          "Después desayuno."
        ],
        "tip": "desayunar — завтракать."
      }
    ]
  },
  {
    "id": "documents",
    "topic": "documents_public_offices",
    "level": "A1",
    "title": "В учреждении",
    "learner": "посетитель",
    "partner": "сотрудник",
    "turns": [
      {
        "prompt": "Buenos días, ¿tiene cita?",
        "task": "Скажите, что у вас назначена встреча.",
        "examples": [
          "Sí, tengo cita.",
          "Sí, tengo una cita."
        ],
        "tip": "tener cita — иметь запись на приём."
      },
      {
        "prompt": "¿Me puede enseñar su pasaporte?",
        "task": "Скажите: вот мой паспорт.",
        "examples": [
          "Aquí tiene mi pasaporte.",
          "Aquí está mi pasaporte."
        ],
        "tip": "Aquí tiene — вежливое «вот, пожалуйста»."
      }
    ]
  },
  {
    "id": "dog",
    "topic": "dog_walks",
    "level": "A1",
    "title": "Прогулка с собакой",
    "learner": "владелец собаки",
    "partner": "прохожий",
    "turns": [
      {
        "prompt": "¡Qué perro tan bonito! ¿Cómo se llama?",
        "task": "Скажите, что собаку зовут Луна (условное имя).",
        "examples": [
          "Se llama Luna.",
          "Mi perro se llama Luna."
        ],
        "tip": "llamarse — называться."
      },
      {
        "prompt": "¿Es tranquilo?",
        "task": "Скажите, что он очень спокойный.",
        "examples": [
          "Sí, es muy tranquilo.",
          "Es muy tranquilo."
        ],
        "tip": "ser + прилагательное — описание характера."
      }
    ]
  },
  {
    "id": "housing",
    "topic": "housing_rental",
    "level": "A1",
    "title": "Просмотр квартиры",
    "learner": "арендатор",
    "partner": "агент",
    "turns": [
      {
        "prompt": "¿Qué tipo de piso busca?",
        "task": "Скажите, что ищете квартиру с двумя спальнями.",
        "examples": [
          "Busco un piso con dos dormitorios.",
          "Estoy buscando un piso con dos dormitorios."
        ],
        "tip": "buscar — искать; dormitorio — спальня."
      },
      {
        "prompt": "Este piso tiene dos dormitorios.",
        "task": "Спросите, сколько стоит аренда.",
        "examples": [
          "¿Cuánto cuesta el alquiler?",
          "¿Cuánto es el alquiler?"
        ],
        "tip": "alquiler — аренда, арендная плата."
      }
    ]
  },
  {
    "id": "intro",
    "topic": "introductions_socializing",
    "level": "A1",
    "title": "Знакомство",
    "learner": "новый знакомый",
    "partner": "собеседник",
    "turns": [
      {
        "prompt": "Hola, me llamo Ana. ¿Y tú?",
        "task": "Представьтесь условным именем Алекс.",
        "examples": [
          "Me llamo Álex.",
          "Soy Álex."
        ],
        "tip": "Me llamo / Soy — два способа представиться."
      },
      {
        "prompt": "Encantada. ¿De dónde eres?",
        "task": "Скажите, что вы из России (учебный пример).",
        "examples": [
          "Soy de Rusia.",
          "Vengo de Rusia."
        ],
        "tip": "ser de — быть родом из."
      }
    ]
  },
  {
    "id": "pharmacy",
    "topic": "pharmacy_health",
    "level": "A1",
    "title": "В аптеке",
    "learner": "посетитель",
    "partner": "фармацевт",
    "turns": [
      {
        "prompt": "Buenos días, ¿qué necesita?",
        "task": "Скажите, что у вас болит горло.",
        "examples": [
          "Me duele la garganta.",
          "Tengo dolor de garganta."
        ],
        "tip": "me duele + существительное в единственном числе."
      },
      {
        "prompt": "¿Desde cuándo?",
        "task": "Скажите, что со вчерашнего дня.",
        "examples": [
          "Desde ayer.",
          "Me duele desde ayer."
        ],
        "tip": "desde — с какого момента."
      }
    ]
  },
  {
    "id": "phone",
    "topic": "phone_utilities",
    "level": "A1",
    "title": "В салоне связи",
    "learner": "клиент",
    "partner": "сотрудник",
    "turns": [
      {
        "prompt": "Hola, ¿qué necesita?",
        "task": "Скажите, что вам нужна SIM-карта.",
        "examples": [
          "Necesito una tarjeta SIM.",
          "Quiero una tarjeta SIM."
        ],
        "tip": "necesitar — нуждаться в."
      },
      {
        "prompt": "¿La quiere con datos móviles?",
        "task": "Скажите, что нужны мобильные данные.",
        "examples": [
          "Sí, necesito datos móviles.",
          "Sí, con datos móviles."
        ],
        "tip": "datos móviles — мобильный интернет."
      }
    ]
  },
  {
    "id": "shopping",
    "topic": "shopping",
    "level": "A1",
    "title": "В магазине",
    "learner": "покупатель",
    "partner": "продавец",
    "turns": [
      {
        "prompt": "Hola, ¿puedo ayudarle?",
        "task": "Спросите, сколько это стоит.",
        "examples": [
          "¿Cuánto cuesta esto?",
          "¿Cuánto vale esto?"
        ],
        "tip": "cuánto cuesta / vale — сколько стоит."
      },
      {
        "prompt": "Son veinte euros.",
        "task": "Спросите, можно ли оплатить картой.",
        "examples": [
          "¿Puedo pagar con tarjeta?",
          "¿Se puede pagar con tarjeta?"
        ],
        "tip": "pagar con tarjeta — платить картой."
      }
    ]
  },
  {
    "id": "work",
    "topic": "work_communication",
    "level": "A1",
    "title": "На работе",
    "learner": "сотрудник",
    "partner": "коллега",
    "turns": [
      {
        "prompt": "¿Tienes un momento?",
        "task": "Скажите, что сейчас не можете.",
        "examples": [
          "Ahora no puedo.",
          "No puedo ahora."
        ],
        "tip": "poder + инфинитив — мочь что-то сделать."
      },
      {
        "prompt": "¿Hablamos después?",
        "task": "Предложите поговорить завтра.",
        "examples": [
          "¿Hablamos mañana?",
          "Podemos hablar mañana."
        ],
        "tip": "hablar mañana — поговорить завтра."
      }
    ]
  },
  {
    "id": "housing2",
    "topic": "housing_rental",
    "level": "A2",
    "title": "Условия аренды",
    "learner": "арендатор",
    "partner": "агент",
    "turns": [
      {
        "prompt": "El alquiler son mil euros al mes.",
        "task": "Спросите, включены ли коммунальные расходы.",
        "examples": [
          "¿Están incluidos los gastos?",
          "¿Los gastos están incluidos?"
        ],
        "tip": "estar incluido — быть включённым; согласование множественного числа."
      },
      {
        "prompt": "No, se pagan aparte.",
        "task": "Спросите, когда можно подписать договор.",
        "examples": [
          "¿Cuándo podemos firmar el contrato?",
          "¿Cuándo se puede firmar el contrato?"
        ],
        "tip": "firmar el contrato — подписать договор."
      }
    ]
  },
  {
    "id": "work2",
    "topic": "work_communication",
    "level": "A2",
    "title": "Перенос встречи",
    "learner": "сотрудник",
    "partner": "коллега",
    "turns": [
      {
        "prompt": "Tenemos una reunión a las diez.",
        "task": "Вежливо попросите перенести её на завтра.",
        "examples": [
          "¿Podemos dejar la reunión para mañana?",
          "¿Podemos pasar la reunión a mañana?"
        ],
        "tip": "dejar algo para mañana — отложить на завтра."
      },
      {
        "prompt": "Vale, ¿a qué hora te viene bien?",
        "task": "Скажите, что вам удобно в одиннадцать.",
        "examples": [
          "Me viene bien a las once.",
          "A las once me viene bien."
        ],
        "tip": "venirle bien a alguien — быть удобным."
      }
    ]
  }
];

function practiceScenario(id){
 const s=PRACTICE_SCENARIOS.find(x=>x.id===id);assert(s,"Неизвестный сценарий");return s;
}
function practiceNormalize(text){
 return text.normalize("NFC").toLocaleLowerCase("es-ES").replace(/[¿?¡!.,;:]/g," ").replace(/\s+/gu," ").trim();
}
function practiceCheck(id,step,answer){
 const s=practiceScenario(id);
 assert(contractInt(step,0,s.turns.length-1)&&typeof answer==="string"&&answer.length<=500&&answer.trim().length>0,"Введите ответ до 500 символов");
 const t=s.turns[step],normalized=practiceNormalize(answer);
 assert(normalized.length>0,"Введите слова ответа");
 return {match:t.examples.some(x=>practiceNormalize(x)===normalized),examples:t.examples.slice(),tip:t.tip};
}
function practiceChatPrompt(id){
 const s=practiceScenario(id);
 // Only public, authored scenario metadata. Never include typed answers, account, settings or history.
 return "Проведи со мной ролевой диалог на испанском (Испания), уровень "+s.level+". Ситуация: "+s.title+". Моя роль: "+s.learner+". Твоя роль: "+s.partner+". Задавай по одной реплике на испанском, жди моего ответа, не подсказывай заранее. После ответа кратко исправь существенные ошибки по-русски, предложи естественный вариант и продолжай. Не считай допустимые варианты ошибками. После 5 реплик подведи итог и предложи 3 полезных выражения. Не записывай результаты в LaLePro.";
}

/* v0.7: calendar-week report, read-only on the confirmed snapshot. The caller
 * supplies the Madrid-local ISO date; UTC is only used for calendar arithmetic. */
function teacherCalendarWeek(cards,s,p,day){
 validate(cards,s,p);contractDay(day);
 assert(p.sessions.every(x=>x.date<=day),"Дата отчёта раньше истории");
 const weekday=new Date(day+"T00:00:00Z").getUTCDay();
 const start=addDays(day,-((weekday+6)%7));
 const inWeek=e=>e.date>=start&&e.date<=day;
 const sessions=p.sessions.filter(inWeek),events=p.review_log.filter(inWeek);
 const first=events.filter(e=>e.pass===1),retry=events.filter(e=>e.pass===2);
 return {window_start:start,as_of:day,source_revision:p.revision,settings_revision:s.revision,
  sessions:sessions.length,days:new Set(sessions.map(e=>e.date)).size,
  unique_cards:new Set(events.map(e=>e.card_id)).size,
  first_pass:teacherMetric(first),retry:teacherMetric(retry),
  directions:{"es-ru":teacherMetric(first.filter(e=>e.direction==="es-ru")),
    "ru-es":teacherMetric(first.filter(e=>e.direction==="ru-es"))}};
}

/* v0.7.3: optional, deterministic personal assignments. No writes or network.
 * Select only from the active level/topics; never add ratings or extra scheduler work. */
function teacherAssignments(cards,s,p,day){
 const a=teacherAdaptive(cards,s,p,day);
 const eligible=PRACTICE_SCENARIOS.filter(x=>x.level===s.level&&s.topic_ids.includes(x.topic));
 const weak=s.adaptive_load?a.weak_topics.map(t=>t.id):[];
 const targeted=weak.map(id=>eligible.find(x=>x.topic===id)).find(Boolean);
 const practice=targeted||eligible[0]||null;
 return {source_revision:p.revision,settings_revision:s.revision,as_of:day,
  lesson:{...a.current},decision:a.decision,
  focus_direction:s.adaptive_load?a.weaker_direction:null,
  practice:practice?{id:practice.id,title:practice.title,reason:targeted?"weak_topic":"selected_program"}:null};
}
function teacherHandoff(cards,s,p,madridDay){
 // Explicit local preview only. Whitelist aggregates; no identifiers, raw events, dates,
 // revisions, answers, tokens, settings object or archive. User copies manually.
 const w=teacherCalendarWeek(cards,s,p,madridDay);
 const metric=m=>"первых/повторных оценок "+m.sample+", знаю "+m.known+", сложно "+m.hard+", не знаю "+m.unknown;
 return "Помоги составить короткое дополнительное задание по испанскому (Испания), уровень "+s.level+". "+
  "Мои добровольно предоставленные агрегаты за текущую календарную неделю: занятий "+w.sessions+", дней "+w.days+", разных карточек "+w.unique_cards+
  ". Первые попытки: "+metric(w.first_pass)+". Повторные: "+metric(w.retry)+
  ". ES→RU: "+metric(w.directions["es-ru"])+". RU→ES: "+metric(w.directions["ru-es"])+
  ". Это самооценки; нулевая выборка означает отсутствие наблюдений. Не делай вывод о владении языком без достаточных данных. "+
  "Предложи одно короткое упражнение, жди моего ответа, не меняй LaLePro, не записывай оценки и не запрашивай личные данные.";
}
