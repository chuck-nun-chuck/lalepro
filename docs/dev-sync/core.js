"use strict";
// Pure transitions. A single unresolved session per profile; no silent rebase.
const DEV_COLLECTION="DEV-041";
function checkSnapshot(x){
 if(!x||x.collection_id!==DEV_COLLECTION||x.cards?.collection_id!==DEV_COLLECTION||x.progress?.collection_id!==DEV_COLLECTION||x.cards.schema_version!==1||x.settings.schema_version!==1||!Number.isInteger(x.catalog_version)||x.revision!==x.progress.revision)throw Error("Неверная DEV-база");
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
 return {request:{p_collection:DEV_COLLECTION,p_catalog_version:d.catalog_version,p_settings_revision:d.settings_revision,p_session:session,p_cap:null},candidate,conflict:null};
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
 if(!["applied","already_applied"].includes(response?.status)||!p||p.collection_id!==DEV_COLLECTION||p.revision<session.base_revision+1)throw Error("Некорректный ответ RPC");
 validate(snapshot.cards,snapshot.settings,p);
 const receipt=p.sessions[session.base_revision];
 if(!receipt||receipt.session_id!==session.session_id||receipt.date!==session.date||!same(receipt.events,session.events))throw Error("Нет подтверждения занятия");
 if(p.revision===pending.candidate.revision&&!same(p,pending.candidate))throw Error("Расхождение серверного и локального алгоритмов");
 return p;
}

/* Read-only receipt export. Missing historical documents must never be guessed.
   The current DEV schema has fixed catalog/settings; future version registry is separate. */
function backupSource(rec,rows,uid,profile){
 const snap=checkSnapshot(rec.snapshot), rev=snap.revision, cv=snap.catalog_version, sv=snap.settings.revision;
 assert(rec.uid===uid&&typeof uid==="string"&&/^[0-9a-f]{64}$/.test(profile),"Wrong export owner");
 assert(contractInt(rev,0,512)&&contractInt(cv,1,2147483647)&&contractInt(sv,0,2147483647)&&Array.isArray(rows)&&rows.length===rev,"Incomplete receipt history");
 const receipts=rows.map((row,i)=>{
  contractFields(row,"owner_id revision request summary committed_at");
  assert(row.owner_id===uid&&row.revision===i+1,"Receipt owner/order mismatch");
  const q=row.request;contractFields(q,"session catalog_version settings_revision temporary_attempt_cap");
  contractFields(q.session,"session_id date base_revision events");
  assert(q.catalog_version===cv&&q.settings_revision===sv,"Historical version missing; keep legacy export");
  assert(q.temporary_attempt_cap===null||contractInt(q.temporary_attempt_cap,5,100),"Invalid historical cap");
  const a=snap.progress.sessions[i];
  assert(q.session.base_revision===i&&a.session_id===q.session.session_id&&a.date===q.session.date&&same(a.events,q.session.events)&&same(a,row.summary),"Receipt/snapshot mismatch");
  assert(typeof row.committed_at==="string"&&/(?:Z|\+00:00)$/.test(row.committed_at)&&Number.isFinite(Date.parse(row.committed_at)),"Invalid commit timestamp");
  return {revision:row.revision,request:q,summary:row.summary,committed_at:row.committed_at};
 });
 if(rec.draft)assert(rec.draft.catalog_version===cv&&rec.draft.settings_revision===sv,"Missing draft version");
 for(const packet of [rec.pending,rec.last,...rec.archive])if(packet)assert(packet.request.p_catalog_version===cv&&packet.request.p_settings_revision===sv,"Missing local packet version");
 return JSON.parse(JSON.stringify({schema_version:2,environment:"lalepro-dev",collection_id:"DEV-041",profile,catalogs:[{version:cv,document:snap.cards}],settings:[{revision:sv,document:snap.settings}],snapshot:{catalog_version:cv,settings_revision:sv,progress:snap.progress},receipts,local:{draft:rec.draft,pending:rec.pending,last:rec.last,archive:rec.archive}}));
}
