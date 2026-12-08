// node supabase/test_v042_web.js
const fs=require("fs"),vm=require("vm"),assertNode=require("node:assert/strict"),path=require("path");
const root=path.join(__dirname,".."), dir=path.join(root,"docs/dev-sync");
const ctx=vm.createContext({console,Intl,Date});for(const file of ["engine.js","core.js"])vm.runInContext(fs.readFileSync(path.join(dir,file),"utf8"),ctx);
ctx.fixture=JSON.parse(fs.readFileSync(path.join(__dirname,"v041_fixture.json"),"utf8"));
vm.runInContext(`
const f=fixture, snap={collection_id:"DEV-041",catalog_version:1,settings:f.settings,progress:f.progress,revision:0,cards:f.cards};
checkSnapshot(snap);
let d=beginDraft(snap,"dev041-01","2026-12-08");
for(const e of f.session1.events){assert(same(d.queue[0],{card_id:e.card_id,direction:e.direction,pass:e.pass}),"queue parity");d=addRating(d,e.rating)}
const p=makePending(snap,d);assert(same(p.request.p_session,f.session1),"session parity");
assert(same(p.candidate,apply(f.cards,f.settings,f.progress,f.session1)),"candidate parity");
assert(same(verifyReceipt(p,{status:"applied",progress:p.candidate},snap),p.candidate),"receipt");
assert(same(verifyReceipt(p,{status:"already_applied",progress:p.candidate},snap),p.candidate),"retry");
const next=apply(f.cards,f.settings,p.candidate,f.session2);
assert(same(verifyReceipt(p,{status:"already_applied",progress:next},snap),next),"late retry");
assert(classify({message:"STALE_REVISION"})==="conflict","stale");
assert(classify({code:"23505"})==="conflict","id conflict");
assert(classify({network:true})==="retry","network");
assert(classify({status:401})==="auth","auth");
let rejected=false;try{verifyReceipt(p,{status:"applied",progress:{...p.candidate,note:"tamper"}},snap)}catch(_){rejected=true}assert(rejected,"parity mismatch");
rejected=false;try{makePending({...snap,revision:1},d)}catch(_){rejected=true}assert(rejected,"stale draft");
console.log("PASS: queue, schema, candidate, receipt, retry, late retry, conflicts, network, auth, mismatch, stale draft");
`,ctx);
for(const file of ["app.js","sw.js"])new vm.Script(fs.readFileSync(path.join(dir,file),"utf8"));
console.log("PASS: app.js/sw.js parse");
