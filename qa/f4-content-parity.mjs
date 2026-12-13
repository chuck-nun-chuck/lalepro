import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const [enginePath]=process.argv.slice(2);
assert(enginePath,'Pass exact JS engine path');
const input=JSON.parse(readFileSync(0,'utf8'));
const ctx=vm.createContext({});
vm.runInContext(readFileSync(enginePath,'utf8'),ctx,{filename:enginePath});
const canonical=x=>JSON.stringify(ctx.contractCanonical(x));
const sha=x=>createHash('sha256').update(canonical(x),'utf8').digest('hex');
let sessions=0, events=0, negative=0;
for(const scenario of input.scenarios){
 const cards=input.catalogs[scenario.catalog],s=scenario.settings;
 let p=JSON.parse(JSON.stringify(scenario.initial));
 ctx.validate(cards,s,p);
 for(const row of scenario.rows){
  const before=sha(p),settings=sha(s),catalog=sha(cards);
  const q=ctx.plan(cards,s,p,row.session.date,row.session.session_id);
  assert.equal(sha(q),row.plan_sha,scenario.name+' plan parity');
  const next=ctx.apply(cards,s,p,row.session);
  assert.equal(sha(next),row.progress_sha,scenario.name+' progress parity');
  assert.equal(sha(ctx.apply(cards,s,next,row.session)),row.progress_sha,'retry idempotency');
  assert.equal(sha(p),before,'input progress mutated');assert.equal(sha(s),settings,'settings mutated');assert.equal(sha(cards),catalog,'catalog mutated');
  if(row.negatives){
   const first=row.session.events[0];
   assert.throws(()=>ctx.apply(cards,s,p,{...row.session,base_revision:p.revision+1}),/Stale progress/);negative++;
   assert.throws(()=>ctx.apply(cards,s,p,{...row.session,events:[{...first,card_id:'FAKE-NOT-IN-CATALOG'}]}),/Invalid event/);negative++;
   assert.throws(()=>ctx.apply(cards,s,next,{...row.session,events:[{...first,rating:first.rating==='known'?'unknown':'known'}]}),/Session ID conflict/);negative++;
   const broken=JSON.parse(JSON.stringify(next));broken.review_log=[];
   assert.throws(()=>ctx.validate(cards,s,broken),/History mismatch/);negative++;
  }
  p=next;sessions++;events+=row.session.events.length;
 }
 assert.equal(sha(p),scenario.final_sha,scenario.name+' final progress parity');
}
console.log(JSON.stringify({scenarios:input.scenarios.length,sessions,events,negative,engine:'js',status:'PASS'}));
