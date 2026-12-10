import nodeAssert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const dir=process.argv[2],read=n=>readFileSync(dir+"/"+n,"utf8");
runInNewContext(["catalog.js","engine.js","features.js"].map(read).join("\n")+`
nodeAssert.equal(PRACTICE_SCENARIOS.length,14);
nodeAssert.equal(new Set(PRACTICE_SCENARIOS.map(s=>s.id)).size,14);
nodeAssert.equal(new Set(PRACTICE_SCENARIOS.map(s=>s.topic)).size,12);
for(const s of PRACTICE_SCENARIOS){
 nodeAssert.ok(ACCEPTED_CATALOG.topics.some(t=>t.id===s.topic));
 nodeAssert.ok(["A1","A2"].includes(s.level));
 nodeAssert.equal(s.turns.length,2);
 for(let i=0;i<s.turns.length;i++){
  const t=s.turns[i];
  for(const a of t.examples)nodeAssert.equal(practiceCheck(s.id,i,a).match,true);
  nodeAssert.equal(practiceCheck(s.id,i,"otra respuesta").match,false);
 }
 nodeAssert.ok(practiceChatPrompt(s.id).includes(s.title));
}
nodeAssert.equal(practiceCheck("cafe",0," UN CAFÉ CON LECHE, POR FAVOR! ").match,true);
nodeAssert.equal(practiceCheck("cafe",0,"Un cafe con leche, por favor").match,false);
for(const args of [["missing",0,"x"],["cafe",-1,"x"],["cafe",2,"x"],["cafe",0,""],["cafe",0,"???"],["cafe",0,"x".repeat(501)]])nodeAssert.throws(()=>practiceCheck(...args));
nodeAssert.throws(()=>practiceChatPrompt("missing"));
console.log("PASS practice: 14 scenarios, 12 topics, examples, no automatic grading, input limits, public prompt");
`,{nodeAssert,console});
