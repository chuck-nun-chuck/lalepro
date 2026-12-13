import test from "node:test";
import assert from "node:assert/strict";
import {handle} from "./probe.mjs";
const url="https://example.test/mcp";
const call=(method,params={},headers={})=>handle(new Request(url,{method:"POST",headers:{"content-type":"application/json",...headers},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})}));
test("initialization and tool list",async()=>{const a=await (await call("initialize",{protocolVersion:"2025-06-18"})).json();assert.equal(a.result.protocolVersion,"2025-06-18");const b=await (await call("tools/list")).json();assert.equal(b.result.tools.length,1);assert.equal(b.result.tools[0].annotations.readOnlyHint,true)});
test("status is fixed, no identity trust",async()=>{const a=await (await call("tools/call",{name:"get_linking_probe",arguments:{}},{"oai-authenticated-user-id":"forged"})).json();assert.equal(a.result.structuredContent.account_linked,false);assert.equal(a.result.structuredContent.live_data,false);assert.equal(a.result.structuredContent.environment,"DEV")});
test("reject credentials, profile selector and unknown tool",async()=>{assert.equal((await call("tools/list",{},{"authorization":"Bearer fake"})).status,400);for(const p of [{name:"get_linking_probe",arguments:{owner_id:"fake"}},{name:"commit_session"}])assert.equal((await (await call("tools/call",p)).json()).error.code,-32602)});
test("methods and invalid JSON",async()=>{assert.equal((await handle(new Request(url,{method:"DELETE"}))).status,405);assert.equal((await (await handle(new Request(url,{method:"POST",headers:{"content-type":"application/json"},body:"{"}))).json()).error.code,-32700)});
