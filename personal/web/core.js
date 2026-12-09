"use strict";
// Pure transitions. A single unresolved session per profile; no silent rebase.
const PILOT_COLLECTION="DEV-041";
function checkSnapshot(x){
 if(!x||x.collection_id!==PILOT_COLLECTION||x.cards?.collection_id!==PILOT_COLLECTION||x.progress?.collection_id!==PILOT_COLLECTION||x.cards.schema_version!==1||x.settings.schema_version!==1||!Number.isInteger(x.catalog_version)||x.revision!==x.progress.revision)throw Error("Неверная база персонального пилота");
 validate(x.cards,x.settings,x.progress);return x;
}
function beginDraft(snap,id,day){
 checkSnapshot(snap);const p=plan(snap.cards,snap.settings,snap.progress,day,id);
 return {id,day,base_revision:snap.revision,catalog_version:snap.catalog_version,settings_revision:snap.settings.revision,queue:p.first_pass.map(x=>({...x,pass:1})),cap:p.attempt_cap,events:[]};
}
function addRating(d,rating){
 if(!["known","hard","unknown"].includes(rating)||!d.queue.length||d.events.length>=d.cap)throw Error("Недопустимая оценка");
 const [card,...rest]=d.queue;const events=[...d.events,{...card,rating}];
 if(card.pass===1&&rating!=="known"&&events.length+rest.length<d.cap)rest.push({...card,pass:2});
 return {...d,events,queue:rest};
}
function makePending(snap,d){
 if(!d.events.length||d.base_revision!==snap.revision||d.catalog_version!==snap.catalog_version||d.settings_revision!==snap.settings.revision)throw Error("Снимок изменился");
 const session={session_id:d.id,date:d.day,base_revision:d.base_revision,events:d.events};
 const candidate=apply(snap.cards,snap.settings,snap.progress,session);
 return {request:{p_collection:PILOT_COLLECTION,p_catalog_version:d.catalog_version,p_settings_revision:d.settings_revision,p_session:session,p_cap:null},candidate,conflict:null};
}
function classify(err){
 if(["STALE_REVISION","SNAPSHOT_CONFLICT","SESSION_ID_CONFLICT"].includes(err?.message)||["40001","23505"].includes(err?.code))return "conflict";
 if(err?.status===401||err?.status===403)return "auth";
 if(err?.network||err?.status>=500||err?.status===429)return "retry";
 return "blocked";
}
function canonical(x){return contractCanonical(x)}
function same(a,b){return contractEqual(a,b)}
function verifyReceipt(pending,response,snapshot){
 const p=response?.progress,session=pending.request.p_session;
 if(!["applied","already_applied"].includes(response?.status)||!p||p.collection_id!==PILOT_COLLECTION||p.revision<session.base_revision+1)throw Error("Некорректный ответ RPC");
 validate(snapshot.cards,snapshot.settings,p);
 const receipt=p.sessions[session.base_revision];
 if(!receipt||receipt.session_id!==session.session_id||receipt.date!==session.date||!same(receipt.events,session.events))throw Error("Нет подтверждения занятия");
 if(p.revision===pending.candidate.revision&&!same(p,pending.candidate))throw Error("Расхождение серверного и локального алгоритмов");
 return p;
}

