import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const dir=process.argv[2],read=n=>readFileSync(dir+"/"+n,"utf8");
runInNewContext(["catalog.js","engine.js","features.js"].map(read).join("\n")+ `
const c=ACCEPTED_CATALOG,s=BASE_SETTINGS;
let p={schema_version:1,revision:0,collection_id:c.collection_id,states:{},review_log:[],sessions:[],note:"Synthetic learning QA only"};
const run=(day,rating,repeat)=>{
 const sid="qa-"+p.revision,t=plan(c,s,p,day,sid).first_pass[0];
 const events=[{...t,pass:1,rating}];if(repeat)events.push({...t,pass:2,rating:repeat});
 p=apply(c,s,p,{session_id:sid,date:day,base_revision:p.revision,events});return t;
};
const first=run("2026-12-09","unknown","known");
let q=teacherAnalytics(c,s,p,"2026-12-09");
assert.equal(q.recent_first_pass.sample,1);assert.equal(q.recent_first_pass.known,0);assert.equal(q.later_day_recall.sample,0);
assert.equal(q.difficult[0].card_id,first.card_id);
const second=run("2026-12-10","known");assert.equal(second.card_id,first.card_id);assert.equal(second.direction,first.direction);
const before=JSON.stringify(p);
q=teacherAnalytics(c,s,p,"2026-12-10");
assert.equal(q.recent_first_pass.known_percent,50);assert.equal(q.later_day_recall.known_percent,100);assert.equal(q.later_day_after_difficulty.sample,1);
assert.equal(q.difficult.length,0);assert.equal(q.advice,"insufficient_sample");
assert.equal(q.next_lesson.first_pass_count,plan(c,s,p,"2026-12-10","expected").first_pass.length);
assert.equal(JSON.stringify(p),before);assert.throws(()=>teacherAnalytics(c,s,p,"2026-12-09"));
q=teacherAnalytics(c,s,p,"2026-12-17");assert.equal(q.recent_first_pass.sample,0);assert.equal(q.recent_first_pass.known_percent,null);assert.equal(q.later_day_recall.sample,0);
console.log("PASS teacher analytics: actual engine, remedial exclusion, different-day recall, window, no writes");
`,{assert,console});
