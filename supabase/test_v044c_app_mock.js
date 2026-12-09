// Run: node --test supabase/test_v044c_app_mock.js
// Exact v044c app/recovery/core/engine code, simulated DOM, IndexedDB and Data API.
// This is not a real browser, network or Supabase integration test.
const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../docs/dev-sync');
const source=['engine.js','core.js','recovery.js','app.js'].map(x=>fs.readFileSync(path.join(dir,x),'utf8')).join('\n');
const clone=x=>structuredClone(x);
const A='synthetic-a', B='synthetic-b', collection='DEV-041';
const cards={schema_version:1,collection_id:collection,cards:Array.from({length:12},(_,i)=>({id:`DEV-${String(i+1).padStart(3,'0')}`,language:'es',level:'A1',topics:['dev041'],text:`prueba ${i+1}`,meaning:`тест ${i+1}`,examples:[]}))};
const settings={schema_version:1,revision:0,language:'es',level:'A1',topic_ids:['dev041'],timezone:'Europe/Madrid',cards_per_session:20,new_cards_percent:30,direction:'mixed',adaptive_load:true,interval_days:[1,3,7,14,30,60,120],remedial_reserve_percent:20};
const empty={schema_version:1,revision:0,collection_id:collection,states:{},review_log:[],sessions:[],note:'Synthetic recovery only'};
const engine=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(dir,'engine.js'),'utf8'),engine);
const apply=(p,s)=>{engine.args=clone([cards,settings,p,s]);return clone(vm.runInContext('apply(...args)',engine))};
// Minimal asynchronous IDB double. Sequential transactions, committed clone only;
// aborted transactions do not persist. Not a substitute for browser IDB tests.
function storage(){
 const rows=new Map();const db={transaction(){let finished=false,next;const t={objectStore(){return {get(uid){const r={};queueMicrotask(()=>{r.result=clone(rows.get(uid));r.onsuccess?.();queueMicrotask(()=>{if(!finished){finished=true;if(next)rows.set(next.uid,clone(next));t.oncomplete?.()}})});return r},put(row){next=clone(row)}}},abort(){finished=true;queueMicrotask(()=>t.onabort?.())}};return t}};
 const held=new Set();const locks={async request(name,options,fn){assert.equal(options.mode,'exclusive');assert.equal(options.ifAvailable,true);if(held.has(name))return fn(null);held.add(name);try{return await fn({name})}finally{held.delete(name)}}};
 return {rows,locks,indexedDB:{open(){const r={};queueMicrotask(()=>{r.result=db;r.onsuccess?.()});return r}}};
}
function server(){
 const progress={[A]:clone(empty),[B]:clone(empty)}, receipts={[A]:new Map(),[B]:new Map()};
 const s={progress,receipts,posts:[],lose:false,refreshFail:false,authFail:false,offline:false};
 s.commit=(uid,body)=>{const x=body.p_session,old=receipts[uid].get(x.session_id);if(old)return JSON.stringify(old)===JSON.stringify(body)?[200,{status:'already_applied',progress:clone(progress[uid])}]:[409,{message:'SESSION_ID_CONFLICT',code:'23505'}];if(x.base_revision!==progress[uid].revision)return[409,{message:'STALE_REVISION',code:'40001'}];progress[uid]=apply(progress[uid],x);receipts[uid].set(x.session_id,clone(body));return[200,{status:'applied',progress:clone(progress[uid])}]};
 s.fetch=async(url,o)=>{if(s.offline)throw Error('offline');const u=new URL(url),uid=o.headers.Authorization==='Bearer mock-a'?A:o.headers.Authorization==='Bearer mock-b'?B:null;let status=200,data;
  if(u.pathname==='/auth/v1/token'){const b=JSON.parse(o.body);assert.equal(b.password,'synthetic-password');const who=b.email==='a@example.invalid'?A:B;data={user:{id:who},access_token:who===A?'mock-a':'mock-b'}}
  else if(!uid){status=401;data={message:'Unauthorized'}}
  else if(u.pathname==='/auth/v1/logout')data={};
  else if(u.pathname==='/rest/v1/lp_learning'){if(s.refreshFail){s.refreshFail=false;status=503;data={message:'refresh failed'}}else data=[{owner_id:uid,collection_id:collection,catalog_version:1,settings:clone(settings),progress:clone(progress[uid]),revision:progress[uid].revision}]}
  else if(u.pathname==='/rest/v1/lp_collections')data=[{document:clone(cards)}];
  else if(u.pathname==='/rest/v1/rpc/lp_commit_session'){s.posts.push([uid,o.body]);if(s.authFail){s.authFail=false;status=401;data={message:'expired'}}else{[status,data]=s.commit(uid,JSON.parse(o.body));if(s.lose){s.lose=false;assert.equal(data.status,'applied');throw Error('lost response')}}}
  else throw Error('unexpected path '+u.pathname);
  return {ok:status<300,status,json:async()=>clone(data)};
 };return s;
}
let ids=0;
async function tab(store,s){
 const els=new Map(),events={};const get=id=>{if(!els.has(id))els.set(id,{textContent:'',value:'',checked:false,hidden:false,disabled:false});return els.get(id)};
 const buttons=['known','hard','unknown'].map(r=>({dataset:{rating:r}}));
 const ctx=vm.createContext({console,Intl,Date,JSON,URL,AbortController,setTimeout,clearTimeout,crypto:{randomUUID:()=>`synthetic-session-${++ids}`},indexedDB:store.indexedDB,document:{getElementById:get,querySelectorAll:()=>buttons},navigator:{onLine:true,locks:store.locks},window:{addEventListener:(name,fn)=>events[name]=fn},fetch:s.fetch,confirm:()=>true});
 const run=expr=>vm.runInContext(expr,ctx);run(source);
 const settle=async()=>{for(let i=0;i<100;i++){await new Promise(r=>setImmediate(r));if(run('!!db&&!busy'))return}throw Error('app did not settle')};await settle();
 const login=async(uid=A)=>{get('email').value=uid===A?'a@example.invalid':'b@example.invalid';get('password').value='synthetic-password';get('login').onsubmit({preventDefault(){}});await settle();assert.equal(run('auth?.uid'),uid)};
 const click=async id=>{get(id).onclick();await settle()};
 const rate=async r=>{get('reveal').onclick();buttons.find(x=>x.dataset.rating===r).onclick();await settle()};
 const network=async on=>{ctx.navigator.onLine=on;s.offline=!on;events[on?'online':'offline']();await settle()};
 return {get,run,settle,login,click,rate,network,record:(uid=A)=>clone(store.rows.get(uid))};
}
test('offline draft/outbox, reload, exact retry after lost response and refresh/auth failures',async()=>{
 const store=storage(),s=server();let t=await tab(store,s);await t.login();await t.network(false);await t.click('start');await t.rate('hard');
 const draft=t.record().draft;assert.equal(draft.events.length,1);assert.equal(s.posts.length,0);
 t=await tab(store,s);assert.equal(t.run('auth'),null);assert.deepEqual(t.record().draft,draft);await t.network(true);await t.login();assert.deepEqual(t.record().draft,draft);
 await t.network(false);await t.click('finish');const frozen=t.record().pending;assert.ok(frozen);assert.equal(t.record().draft,null);assert.equal(s.posts.length,0);
 t=await tab(store,s);assert.equal(t.run('auth'),null);assert.deepEqual(t.record().pending,frozen);s.lose=true;await t.network(true);await t.login();
 assert.equal(s.progress[A].revision,1);assert.deepEqual(t.record().pending,frozen);const raw=s.posts[0][1];
 s.refreshFail=true;await t.click('sync');assert.deepEqual(t.record().pending,frozen);
 s.authFail=true;await t.click('sync');assert.deepEqual(t.record().pending,frozen);
 await t.click('logout');await t.login();const r=t.record();assert.equal(r.pending,null);assert.equal(r.last.receipt,'already_applied');assert.deepEqual(r.snapshot.progress,frozen.candidate);assert.equal(s.receipts[A].size,1);assert.equal(s.progress[A].review_log.length,1);assert.equal(s.posts.length,4);assert.ok(s.posts.every(x=>x[1]===raw));
 await t.click('logout');await t.login(B);assert.equal(t.record(B).snapshot.revision,0);assert.deepEqual(t.record(A),r);assert.ok(!/mock-[ab]|synthetic-password/.test(JSON.stringify([...store.rows.values()])));
});
test('stale tab cannot overwrite draft, server conflict persists and is explicitly archived',async()=>{
 const store=storage(),s=server(),p=await tab(store,s);await p.login();await p.click('start');const q=await tab(store,s);await q.login();assert.deepEqual(p.record(),q.record());await p.rate('known');const winner=p.record();await q.rate('unknown');assert.deepEqual(q.record(),winner);assert.match(q.get('report').textContent,/RECOVERED: другая вкладка/);
 await p.network(false);await p.click('finish');const frozen=p.record().pending;const other=clone(frozen.request);other.p_session.session_id='synthetic-other-device';other.p_session.events[0].rating='hard';assert.equal(s.commit(A,other)[0],200);
 await p.network(true);const blocked=p.record().pending;assert.equal(blocked.conflict.kind,'conflict');assert.deepEqual(blocked.request,frozen.request);assert.deepEqual(blocked.candidate,frozen.candidate);assert.equal(s.receipts[A].size,1);
 const r=await tab(store,s);await r.login();assert.deepEqual(r.record().pending,blocked);assert.equal(r.get('sync').disabled,true);await r.click('archive');assert.equal(r.record().pending,null);assert.deepEqual(r.record().archive,[blocked]);assert.deepEqual(r.record().snapshot.progress,s.progress[A]);assert.equal(s.receipts[A].size,1);
});

test('intentional HTTP acknowledgement drop preserves outbox for exact replay',async()=>{
 const store=storage(),s=server(),t=await tab(store,s);await t.login();await t.click('start');await t.rate('known');t.get('dropAck').checked=true;t.get('dropAck').onchange();await t.click('finish');
 const frozen=t.record().pending;assert.ok(frozen);assert.equal(s.progress[A].revision,1);assert.equal(t.get('dropAck').checked,false);assert.match(t.get('report').textContent,/TEST: HTTP-ответ получен/);
 await t.click('sync');assert.equal(t.record().pending,null);assert.equal(t.record().last.receipt,'already_applied');assert.deepEqual(t.record().snapshot.progress,frozen.candidate);assert.equal(s.receipts[A].size,1);assert.equal(s.posts.length,2);assert.equal(s.posts[0][1],s.posts[1][1]);
});
