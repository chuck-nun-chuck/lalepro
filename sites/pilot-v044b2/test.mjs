import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tools,callTool} from './tools.mjs';
test('only two read-only tools',()=>{assert.deepEqual(tools.map(t=>t.name),['get_status','get_demo_progress']); assert.ok(tools.every(t=>t.annotations.readOnlyHint&&!t.annotations.openWorldHint));});
test('explicit mock status',()=>assert.deepEqual(callTool('get_status'),{name:'LaLePro DEV Reader',version:'0.4.4b2',mode:'read-only',source:'mock',live:false}));
test('synthetic counters',()=>assert.deepEqual(callTool('get_demo_progress'),{collection_id:'DEV-041',revision:3,sessions:3,ratings:17,source:'mock',live:false}));
test('write and arbitrary tools denied',()=>{for(const n of ['commit_session','execute_sql','get_progress','__proto__','constructor'])assert.throws(()=>callTool(n),/TOOL_NOT_ALLOWED/)});
test('profile overrides and invalid arguments denied',()=>{for(const a of [{owner_id:'other'},{collection:'PROD'},{token:'fake'},null,[],42])assert.throws(()=>callTool('get_demo_progress',a),/INVALID_ARGUMENTS/)});
test('repeated calls do not mutate state',()=>{const r=callTool('get_demo_progress');r.revision=999;assert.equal(callTool('get_demo_progress').revision,3)});
