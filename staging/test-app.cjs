// Run: node staging/test-app.cjs. Candidate app with synthetic DOM, IDB, HTTP and WebCrypto binding mock.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),builder=require("./build.cjs");
const sources=Object.fromEntries(Object.entries(builder.INPUTS).map(([f,p])=>[f,fs.readFileSync(path.join(__dirname,"..",p),"utf8")]));
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,"../supabase/v041_fixture.json"),"utf8"));
const sha=x=>createHash("sha256").update(x,"utf8").digest("hex");
async function runAppTests(f,sources,builder,sha){
 const origin="https://stage.example.test",release=builder.assemble(sources,origin,sha);
 const code=["engine.js","core.js","recovery.js","history.js","app.js"].map(p=>release.files[p]).join("\n");
 const A="00000000-0000-4000-8000-000000000001",B="00000000-0000-4000-8000-000000000002",C="00000000-0000-4000-8000-000000000003";
 const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
 const apply=new Function("c","s","p","q",sources["engine.js"]+"\nreturn apply(c,s,p,q)");
 const equal=new Function("a","b",sources["engine.js"]+"\nreturn contractEqual(a,b)");
 const checks=[];function check(ok,msg){if(!ok)throw Error(msg);checks.push(msg)}
 const defer=fn=>Promise.resolve().then(fn);
 function storage(){
  const rows=new Map(),held=new Set();let opens=0,reads=0,writes=0;
  const db={transaction(_store,mode){let done=false,next;const t={objectStore(){return {
   get(uid){const r={};defer(()=>{reads++;r.result=clone(rows.get(uid));r.onsuccess?.();defer(()=>{if(!done){done=true;if(next){writes++;rows.set(next.uid,clone(next))}t.oncomplete?.()}})});return r},
   put(row){if(mode!=="readwrite")throw Error("readonly");next=clone(row)}
  }},abort(){done=true;defer(()=>t.onabort?.())}};return t}};
  const locks={async request(name,opts,fn){if(held.has(name))return fn(null);if(opts.mode!=="exclusive"||opts.ifAvailable!==true)throw Error("lock mode");held.add(name);try{return await fn({})}finally{held.delete(name)}}};
  const indexedDB={open(name,v){if(name!=="lalepro-stage-e3"||v!==1)throw Error("wrong IDB");opens++;const r={};defer(()=>{r.result=db;r.onsuccess?.()});return r}};
  return {rows,indexedDB,locks,counts:()=>({opens,reads,writes})};
 }
 function server(){
  const profiles=new Map([A,B].map(uid=>[uid,{progress:clone(f.progress),settings:clone(f.settings),receipts:[]}]));
  const members=new Set([A,B]),calls=[],posts=[];let lose=false;
  async function fetch(url,o){
   if(!url.startsWith("https://mbciqpgsyxgamdxxlwtw.supabase.co/")||o.redirect!=="error"||o.cache!=="no-store"||o.credentials!=="omit")throw Error("unsafe request");
   const path=url.slice(url.indexOf(".supabase.co")+12),token=o.headers.Authorization,uid=token?.startsWith("Bearer synthetic-token:")?token.slice("Bearer synthetic-token:".length):null;
   calls.push({path,method:o.method});let data,status=200;
   if(path.startsWith("/auth/v1/token?")){
    const b=JSON.parse(o.body),who=b.email==="a@example.invalid"?A:b.email==="b@example.invalid"?B:C;
    if(b.password!=="synthetic-password")throw Error("wrong mock password");
    data={access_token:"synthetic-token:"+who,user:{id:who,is_anonymous:false,email_confirmed_at:"2026-12-09T12:00:00Z"}};
   }else if(!uid){status=401;data={message:"unauthorized"}}
   else if(path.startsWith("/auth/v1/logout?"))data={};
   else if(path.startsWith("/rest/v1/lp_stage_members?"))data=members.has(uid)?[{owner_id:uid,collection_id:"DEV-041"}]:[];
   else if(path.startsWith("/rest/v1/lp_learning?")){const p=profiles.get(uid);data=p?[{owner_id:uid,collection_id:"DEV-041",catalog_version:1,settings:p.settings,progress:p.progress,revision:p.progress.revision}]:[]}
   else if(path.startsWith("/rest/v1/lp_collections?"))data=[{document:f.cards}];
   else if(path.startsWith("/rest/v1/lp_sessions?")){const limit=Number(/revision=lte\.(\d+)/.exec(path)[1]);data=profiles.get(uid).receipts.slice(0,limit).map(r=>({...r,owner_id:uid}))}
   else if(path.startsWith("/rest/v1/lp_settings_history?")){const p=profiles.get(uid);data=[{owner_id:uid,collection_id:"DEV-041",settings_revision:0,document:p.settings}]}
   else if(path==="/rest/v1/rpc/lp_stage_commit_session"){
    const q=JSON.parse(o.body);posts.push(clone(q));const p=profiles.get(uid);
    if(!members.has(uid)){status=403;data={message:"STAGE_ACCESS_DENIED",code:"42501"}}
    else{
     const r={session:q.p_session,catalog_version:q.p_catalog_version,settings_revision:q.p_settings_revision,temporary_attempt_cap:q.p_cap},prior=p.receipts.find(x=>x.request.session.session_id===r.session.session_id);
     if(prior){if(equal(prior.request,r))data={status:"already_applied",progress:p.progress};else{status=409;data={message:"SESSION_ID_CONFLICT",code:"23505"}}}
     else if(q.p_session.base_revision!==p.progress.revision){status=409;data={message:"STALE_REVISION",code:"40001"}}
     else{p.progress=apply(f.cards,p.settings,p.progress,q.p_session);p.receipts.push({revision:p.progress.revision,request:r,summary:p.progress.sessions.at(-1),committed_at:"2026-12-09T12:00:00+00:00"});data={status:"applied",progress:p.progress};if(lose){lose=false;throw Error("mock transport loss after commit")}}
    }
   }else throw Error("unexpected request "+path);
   return {ok:status<300,status,json:async()=>clone(data)};
  }
  return {profiles,members,calls,posts,fetch,loseNext:()=>{lose=true}};
 }
 let ids=0;
 async function tab(store,s,host=origin){
  const els=new Map(),events={},downloads=[],blobs=new Map(),buttons=["known","hard","unknown"].map(r=>({dataset:{rating:r}}));let n=0;
  const get=id=>{if(!els.has(id))els.set(id,{textContent:"",value:"",checked:false,hidden:false,disabled:false});return els.get(id)};
  const document={getElementById:get,querySelectorAll:()=>buttons,createElement:()=>({click(){downloads.push({name:this.download,body:JSON.parse(blobs.get(this.href))})}})};
  const navigator={onLine:true,locks:store.locks},window={addEventListener:(name,fn)=>events[name]=fn};
  const crypto={randomUUID:()=>"synthetic-stage-"+(++ids),subtle:{digest:async(_alg,label)=>{if(!String(label).startsWith("lalepro-dev/profile/v2:"))throw Error("binding");return Uint8Array.from({length:32},()=>0xab).buffer}}};
  class TextEncoder{encode(x){return x}}
  class Blob{constructor(parts){this.data=parts.join("")}}
  const URL={createObjectURL(blob){const url="blob:"+ ++n;blobs.set(url,blob.data);return url},revokeObjectURL(url){blobs.delete(url)}};
  class AbortController{constructor(){this.signal={}} abort(){}}
  const env={document,navigator,window,crypto,indexedDB:store.indexedDB,TextEncoder,Blob,URL,AbortController,fetch:s.fetch,setTimeout:()=>1,clearTimeout:()=>{},confirm:()=>true};
  env.globalThis={location:{origin:host,pathname:"/"},isSecureContext:true,crypto,indexedDB:store.indexedDB};
  const setup="const {document,navigator,window,crypto,indexedDB,TextEncoder,Blob,URL,AbortController,fetch,setTimeout,clearTimeout,confirm,globalThis}=env;\n";
  const api=new Function("env",setup+code+"\nreturn {ready:()=>!!db&&!busy,user:()=>auth?.uid??null,record:()=>rec};")(env);
  const settle=async()=>{for(let i=0;i<2000;i++){await Promise.resolve();if(api.ready())return}throw Error("app did not settle")};await settle();
  const login=async(email)=>{get("email").value=email;get("password").value="synthetic-password";get("login").onsubmit({preventDefault(){}});await settle()};
  const click=async id=>{get(id).onclick();await settle()};
  const rate=async r=>{get("reveal").onclick();buttons.find(x=>x.dataset.rating===r).onclick();await settle()};
  const network=async on=>{navigator.onLine=on;events[on?"online":"offline"]();await settle()};
  return {api,get,login,click,rate,network,downloads,record:uid=>clone(store.rows.get(uid))};
 }
 const store=storage(),s=server();let wrong=false;
 try{await tab(store,s,"https://chuck-nun-chuck.github.io")}catch(e){wrong=e.message==="STAGING_ENVIRONMENT_DENIED"}
 check(wrong&&store.counts().opens===0&&s.calls.length===0,"wrong origin denies before IDB or auth");
 let t=await tab(store,s);await t.login("c@example.invalid");
 check(t.api.user()===null&&store.counts().reads===0&&store.counts().writes===0,"nonmember denied before local profile access");
 await t.login("a@example.invalid");check(t.api.user()===A&&t.record(A).snapshot.revision===0,"enrolled A sign-in");
 await t.click("start");await t.network(false);await t.rate("hard");
 check(t.record(A).draft.events.length===1&&s.posts.length===0,"offline draft durable");
 await t.click("export");check(t.downloads.length===1&&equal(t.downloads[0].body.draft,t.record(A).draft),"offline unfinished export");
 const draft=t.record(A).draft;t=await tab(store,s);check(t.api.user()===null&&equal(t.record(A).draft,draft),"reload locked; draft unchanged");
 await t.login("a@example.invalid");check(equal(t.record(A).draft,draft),"re-login restores exact draft");
 await t.click("exportV2");check(t.downloads.length===1&&equal(t.downloads[0].body.local.draft,draft)&&t.downloads[0].body.receipts.length===0,"online versioned draft export");
 await t.network(false);await t.click("finish");const frozen=t.record(A).pending;check(!!frozen&&s.posts.length===0,"offline outbox frozen");
 s.loseNext();await t.network(true);check(s.profiles.get(A).progress.revision===1&&equal(t.record(A).pending,frozen),"lost response preserves exact outbox");
 await t.click("sync");check(t.record(A).pending===null&&t.record(A).last.receipt==="already_applied"&&s.posts.length===2&&equal(s.posts[0],s.posts[1])&&s.profiles.get(A).receipts.length===1,"exact retry without duplicate");
 await t.click("exportV2");check(t.downloads.length===2&&t.downloads[1].body.receipts.length===1&&equal(t.downloads[1].body.receipts[0].request,s.profiles.get(A).receipts[0].request),"original committed receipt exported");
 check(!JSON.stringify([...store.rows.values()]).includes("synthetic-token")&&!JSON.stringify(t.downloads).includes("synthetic-password"),"no credentials persisted");
 s.members.delete(A);const before=t.downloads.length;await t.click("exportV2");check(t.downloads.length===before,"revoked admission refuses history export");
 await t.click("logout");check(t.api.user()===null,"logout clears memory");
 await t.login("b@example.invalid");check(t.api.user()===B&&t.record(B).snapshot.revision===0&&t.record(A).snapshot.revision===1,"A/B isolated local profiles");
 check(!s.calls.some(x=>x.path.includes("/rpc/lp_commit_session"))&&s.posts.length===2,"only stage RPC called");
 return checks;
}
runAppTests(fixture,sources,builder,sha).then(checks=>console.log("PASS "+checks.length+"/"+checks.length)).catch(e=>{console.error(e);process.exitCode=1});
