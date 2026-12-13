import { project, deliver } from './export-core.mjs';
async function runTests(project,deliver) {
  const eq=(x,y)=>{if(JSON.stringify(x)!==JSON.stringify(y))throw Error("ASSERT_EQUAL")};
  const rejects=async(fn,msg)=>{try{await fn()}catch(e){if(e.message===msg)return;throw e}throw Error("EXPECTED_"+msg)};
  const receipt=(revision,over={})=>({environment:"synthetic",status:"applied",profile:"GB2-DEV-A",revision,session_id:`GB2-DEMO-${String(revision).padStart(4,"0")}`,date:"2026-12-10",direction:"es-ru",first_known:12,first_hard:5,first_unknown:3,retry_known:6,retry_hard:1,retry_unknown:0,...over});
  let writes=0,mode="normal";const data=new Map();
  const t={read:async r=>mode==="read_fail"?Promise.reject(Error("NETWORK")):(data.get(r)||[]).slice(),writeRaw:async(r,v)=>{writes++;if(mode==="write_fail")throw Error("NETWORK");if(mode!=="lost_write")data.set(r,v.slice());if(mode==="lost_ack")throw Error("NETWORK")}};
  const passed=[];
  eq((await deliver(receipt(2),t)).status,"verified");passed.push("initial delivery");
  await deliver(receipt(2),t);eq(writes,1);passed.push("repeat no second write");
  await deliver(receipt(1),t);eq(data.size,2);eq(data.get(project(receipt(2)).range),project(receipt(2)).values);passed.push("out-of-order no overwrite");
  await rejects(()=>deliver(receipt(2,{first_known:13}),t),"ROW_CONFLICT");passed.push("conflicting replay");
  for(const [over,msg] of [[{status:"pending"},"NOT_ADMITTED"],[{environment:"production"},"NOT_ADMITTED"],[{profile:"GB2-DEV-B"},"NOT_ADMITTED"],[{password:"no"},"INVALID_RECEIPT_SHAPE"],[{revision:0},"REVISION_OUT_OF_RANGE"],[{session_id:"=IMPORTDATA(x)"},"INVALID_DEMO_ID"],[{first_known:-1},"INVALID_COUNTS"]]){await rejects(()=>deliver(receipt(3,over),t),msg);passed.push(msg+":"+Object.keys(over)[0])}
  mode="write_fail";await rejects(()=>deliver(receipt(3),t),"NETWORK");mode="normal";await deliver(receipt(3),t);passed.push("retry after failed write");
  mode="lost_ack";await rejects(()=>deliver(receipt(4),t),"NETWORK");mode="normal";const prev=writes;await deliver(receipt(4),t);eq(writes,prev);passed.push("retry after lost acknowledgement");
  mode="lost_write";await rejects(()=>deliver(receipt(5),t),"VERIFY_FAILED");mode="normal";await deliver(receipt(5),t);passed.push("readback verification");
  mode="read_fail";await rejects(()=>deliver(receipt(6),t),"NETWORK");mode="normal";await deliver(receipt(6),t);passed.push("retry after failed read");
  return passed;
}
const passed=await runTests(project,deliver); for(const name of passed) console.log('PASS',name); console.log(`${passed.length}/${passed.length} PASS`);
