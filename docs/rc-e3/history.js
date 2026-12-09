"use strict";
// Immutable historical settings exported from RLS-protected rows. DEV catalog 1 only.
function historyRequest(r){
 contractFields(r,"p_collection p_catalog_version p_settings_revision p_session p_cap");
 assert(r.p_collection==="DEV-041","Wrong packet collection");
 return {session:r.p_session,catalog_version:r.p_catalog_version,settings_revision:r.p_settings_revision,temporary_attempt_cap:r.p_cap};
}
function backupSourceHistory(rec,rows,registry,uid,profile){
 recoveryCheck(rec,uid);
 const snap=rec.snapshot,c=snap.cards,rev=snap.revision,cv=snap.catalog_version,sv=snap.settings.revision;
 assert(rec.uid===uid&&typeof uid==="string"&&/^[0-9a-f]{64}$/.test(profile),"Wrong export owner");
 assert(cv===1&&snap.progress.note==="Synthetic test only"&&contractInt(rev,0,512)&&contractInt(sv,0,127)&&Array.isArray(rows)&&rows.length===rev,"Incomplete synthetic receipt history");
 assert(Array.isArray(registry)&&registry.length===sv+1,"Incomplete settings registry");
 const p0={schema_version:1,revision:0,collection_id:"DEV-041",states:{},review_log:[],sessions:[],note:"Synthetic test only"};
 const editable=new Set(["revision","cards_per_session","new_cards_percent","direction","adaptive_load","remedial_reserve_percent","show_examples"]);
 const stable=s=>Object.fromEntries(Object.entries(s).filter(([k])=>!editable.has(k)));
 const versions=registry.map((r,i)=>{
  contractFields(r,"owner_id collection_id settings_revision document");
  assert(r.owner_id===uid&&r.collection_id==="DEV-041"&&r.settings_revision===i&&r.document?.revision===i,"Settings owner/version mismatch");
  assert(same(Object.keys(r.document).sort(),Object.keys(snap.settings).sort())&&same(stable(r.document),stable(snap.settings))&&typeof r.document.show_examples==="boolean","Incompatible historical settings");
  validate(c,r.document,p0);
  return {revision:i,document:r.document};
 });
 assert(same(versions[sv].document,snap.settings),"Current settings mismatch");
 function effective(q){
  contractFields(q,"session catalog_version settings_revision temporary_attempt_cap");
  contractFields(q.session,"session_id date base_revision events");
  assert(q.catalog_version===cv&&contractInt(q.settings_revision,0,sv),"Missing historical version");
  assert(q.temporary_attempt_cap===null||contractInt(q.temporary_attempt_cap,5,100),"Invalid historical cap");
  const s=versions[q.settings_revision].document;
  return {...s,cards_per_session:q.temporary_attempt_cap===null?s.cards_per_session:q.temporary_attempt_cap};
 }
 let p=p0,lastVersion=0;const prefixes=[p0];
 const receipts=rows.map((r,i)=>{
  contractFields(r,"owner_id revision request summary committed_at");
  assert(r.owner_id===uid&&r.revision===i+1,"Receipt owner/order mismatch");
  const q=r.request,s=effective(q);
  assert(q.session.base_revision===i&&q.settings_revision>=lastVersion,"Receipt base/version mismatch");
  assert(typeof r.committed_at==="string"&&/(?:Z|\+00:00)$/.test(r.committed_at)&&Number.isFinite(Date.parse(r.committed_at)),"Invalid commit timestamp");
  p=apply(c,s,p,q.session);assert(same(p.sessions[i],r.summary),"Receipt summary mismatch");
  prefixes.push(p);lastVersion=q.settings_revision;
  return {revision:r.revision,request:q,summary:r.summary,committed_at:r.committed_at};
 });
 assert(same(p,snap.progress),"Receipt history differs from cached snapshot");
 assert(rec.archive.length<=64,"Archive too large");
 for(const [mode,packet] of [["pending",rec.pending],["last",rec.last],...rec.archive.map(x=>["archive",x])]){
  if(packet===null){assert(mode!=="archive","Null archive packet");continue}
  contractFields(packet,"request candidate "+(mode==="last"?"receipt":"conflict"));
  const q=historyRequest(packet.request),s=effective(q),t=q.session,n=t.base_revision;
  assert(contractInt(n,0,rev)&&!prefixes[n].sessions.some(x=>x.session_id===t.session_id),"Invalid local packet base");
  const base={...snap,progress:prefixes[n],revision:n,settings:s};
  recoveryReplay(base,t.session_id,t.date,t.events);
  const candidate=apply(c,s,prefixes[n],t);
  assert(same(candidate,packet.candidate),"Local packet history mismatch");
  if(mode==="last")assert(n<rev&&same(q,receipts[n].request)&&["applied","already_applied"].includes(packet.receipt),"Last receipt mismatch");
  if(mode==="pending")assert(n===rev&&q.settings_revision===sv&&q.temporary_attempt_cap===null,"Pending version mismatch");
  if(mode==="archive")assert(packet.conflict!==null,"Archive conflict missing");
 }
 return JSON.parse(JSON.stringify({schema_version:2,environment:"lalepro-dev",collection_id:"DEV-041",profile,catalogs:[{version:cv,document:c}],settings:versions,snapshot:{catalog_version:cv,settings_revision:sv,progress:p},receipts,local:{draft:rec.draft,pending:rec.pending,last:rec.last,archive:rec.archive}}));
}
