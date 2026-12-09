import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../docs/rc-e3/engine.js',import.meta.url),'utf8');
const engine=runInNewContext(source+'\n;({plan,apply,emptyProgress,validate})');
const fixture=()=>({
 c:{schema_version:1,collection_id:'QA-LOCAL',cards:Array.from({length:12},(_,i)=>({id:'QA-'+String(i+1).padStart(2,'0'),text:'synthetic-'+i,meaning:'fixture-'+i,language:'es',level:'A1',topics:['qa']}))},
 s:{schema_version:1,cards_per_session:20,new_cards_percent:30,remedial_reserve_percent:20,direction:'mixed',adaptive_load:true,language:'es',level:'A1',topic_ids:['qa'],interval_days:[1,3,7,14,30,60,120]}
});
const day='2026-12-09';
function advance(c,s,p,i,date=day){
 const id='qa-'+i, task=engine.plan(c,s,p,date,id).first_pass[0];
 assert.ok(task,'fixture unexpectedly exhausted');
 const session={session_id:id,date,base_revision:p.revision,events:[{...task,rating:'known',pass:1}]};
 const next=engine.apply(c,s,p,session);
 assert.equal(next.revision,p.revision+1);
 assert.equal(JSON.stringify(engine.apply(c,s,next,session)),JSON.stringify(next));
 return next;
}
test('same-day exhaustion is correct; next day makes reviews due',()=>{
 const {c,s}=fixture(); let p=engine.emptyProgress(c);
 for(let i=0;i<24;i++)p=advance(c,s,p,i);
 assert.equal(Object.keys(p.states).length,24);
 assert.equal(engine.plan(c,s,p,day,'exhausted').first_pass.length,0);
 assert.equal(engine.plan(c,s,p,'2026-12-10','tomorrow').due_count,24);
 engine.validate(c,s,p);
});
test('fresh isolated fixture repeats identically without resetting shared data',()=>{
 const run=()=>{const {c,s}=fixture();let p=engine.emptyProgress(c);for(let i=0;i<4;i++)p=advance(c,s,p,i);return JSON.stringify(p)};
 assert.equal(run(),run());
});
