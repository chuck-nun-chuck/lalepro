import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {readFileSync,mkdirSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {createHash,webcrypto} from "node:crypto";
const dir=process.argv[2],out=process.argv[3],m=JSON.parse(readFileSync(dir+"/release.json","utf8")),origin=m.origin,api=m.api;
const read=n=>readFileSync(dir+"/"+n,"utf8");
const {cards,base,advance,voiceTest}=runInNewContext(["catalog.js","engine.js","features.js","core.js"].map(read).join("\n")+`\n({cards:ACCEPTED_CATALOG,base:BASE_SETTINGS,advance:apply,voiceTest:()=>{let spoken,cancelled=false;class U{constructor(text){this.text=text}}const es={lang:"es-ES"};const api={getVoices:()=>[es],cancel:()=>{cancelled=true},speak:u=>{spoken=u}};assert(learningSpeak("el camarero",api,U)&&spoken.lang==="es-ES"&&spoken.voice===es&&spoken.text==="el camarero"&&cancelled);assert(!learningSpeak("x",null,null))}})`,{assert});
voiceTest();
assert.equal(cards.cards.length,600);assert.equal(cards.topics.length,12);
const personal=process.argv[4]==="--personal";assert.equal(m.qa_only,!personal);
const baselineDir=process.argv[5],baseline=baselineDir?JSON.parse(readFileSync(baselineDir+"/release.json","utf8")):null;
if(baseline){assert(personal);assert.equal(baseline.version,"0.5.5");assert.equal(baseline.build,"9bed1b032ff38b6675738119");assert.equal(baseline.source_commit,"41d929f4a8a8771960ecfebba7ea7d68993b5eb8");assert.equal(baseline.origin,origin);assert.equal(baseline.qa_only,false);assert.equal(baseline.api,api);for(const [n,h] of Object.entries(baseline.assets_sha256))assert.equal(createHash("sha256").update(readFileSync(baselineDir+"/"+n)).digest("hex"),h,n)}
for(const [n,h] of Object.entries(m.assets_sha256))assert.equal(createHash("sha256").update(read(n)).digest("hex"),h,n);
mkdirSync(out,{mode:0o700});
const uid="00000000-0000-4000-8000-000000000001",collection="ES-CAFE-A1",email=personal?"mock-owner@example.invalid":"pilot-qa-a@lalepro.example";
let failures=[];
for(const [name,driver] of [["chromium",chromium],["webkit",webkit]]){
 let browser,stage="launch";
 try{
  browser=await driver.launch();const ctx=await browser.newContext({acceptDownloads:true,serviceWorkers:"block"}),page=await ctx.newPage();page.on("dialog",d=>d.accept());
  const paths=[],bad=[],errors=[];page.on("pageerror",e=>errors.push(String(e)));
  let wrongProfile=false,servedDir=baselineDir||dir,servedManifest=baseline||m;
  let settings=structuredClone(base),progress={schema_version:1,revision:0,collection_id:collection,states:{},review_log:[],sessions:[],note:personal?"Personal learning":"Synthetic learning QA only"},hist=[{owner_id:uid,collection_id:collection,settings_revision:0,document:structuredClone(settings)}],receipts=[],events=[],lose=false,revoked=false,requests=[];
  await ctx.route("**/*",async r=>{
   const u=new URL(r.request().url()),method=r.request().method();paths.push([u.pathname,u.search,method]);
   if(u.origin===origin&&method==="GET"){
    const n=u.pathname==="/"?"index.html":u.pathname.slice(1);
    if(Object.hasOwn(servedManifest.assets_sha256,n)){await r.fulfill({status:200,body:readFileSync(servedDir+"/"+n,"utf8"),contentType:n.endsWith(".js")?"application/javascript":n.endsWith(".css")?"text/css":"text/html"});return}
    await r.fulfill({status:404});return;
   }
   if(u.origin!==api){bad.push("foreign");await r.abort();return}
   const cors={"access-control-allow-origin":origin,"access-control-allow-headers":"apikey,authorization,content-type,accept","access-control-allow-methods":"GET,POST,OPTIONS"};
   if(method==="OPTIONS"){await r.fulfill({status:204,headers:cors});return}
   let obj;
   if(u.pathname==="/auth/v1/token"&&method==="POST"){revoked=false;obj={access_token:"synthetic-local-token",user:{id:uid,email,is_anonymous:false,email_confirmed_at:"2026-12-09T00:00:00Z"}}}
   else if(u.pathname==="/auth/v1/logout"&&method==="POST"){if(u.search==="?scope=global")revoked=true;obj={}}
   else if(!revoked&&r.request().headers().authorization==="Bearer synthetic-local-token"){
    if(method==="GET"){
     if(u.pathname==="/rest/v1/lp_learning")obj=[{owner_id:uid,collection_id:collection,catalog_version:2,settings,progress:wrongProfile?{...progress,note:"Synthetic learning QA only"}:progress,revision:progress.revision}];
     else if(u.pathname==="/rest/v1/lp_collections")obj=[{collection_id:collection,version:2,document:cards}];
     else if(u.pathname==="/rest/v1/lp_settings_history")obj=hist;
     else if(u.pathname==="/rest/v1/lp_sessions")obj=receipts;
     else if(u.pathname==="/rest/v1/lp_review_events")obj=events;
    }else if(u.pathname==="/rest/v1/rpc/lp_change_learning_settings"){
     const q=r.request().postDataJSON();assert.equal(q.p_base_revision,progress.revision);assert.equal(q.p_settings_revision,settings.revision);
     settings={...settings,...q.p_patch,revision:settings.revision+1};hist.push({owner_id:uid,collection_id:collection,settings_revision:settings.revision,document:structuredClone(settings)});obj={status:"applied",settings};
    }else if(u.pathname==="/rest/v1/rpc/lp_commit_session"){
     const q=r.request().postDataJSON(),t=q.p_session;requests.push(q);
     const old=receipts.find(x=>x.session_id===t.session_id),request={session:t,catalog_version:q.p_catalog_version,settings_revision:q.p_settings_revision,temporary_attempt_cap:q.p_cap};
     if(old){assert.deepEqual(old.request,request);obj={status:"already_applied",progress}}
     else{assert.equal(q.p_settings_revision,settings.revision);assert.equal(q.p_collection,collection);
      progress=advance(cards,settings,progress,t);receipts.push({owner_id:uid,collection_id:collection,session_id:t.session_id,revision:progress.revision,request,summary:progress.sessions.at(-1),committed_at:new Date().toISOString()});
      t.events.forEach((e,i)=>events.push({owner_id:uid,collection_id:collection,session_id:t.session_id,ordinal:i+1,...e,review_date:t.date}));
      if(lose){lose=false;await r.abort();return}obj={status:"applied",progress};
     }
    }
   }
   if(obj===undefined){bad.push(u.pathname);await r.fulfill({status:403,headers:cors});return}
   await r.fulfill({status:200,headers:cors,json:obj});
  });
  const login=async()=>{await page.locator("#email").fill(email);await page.locator("#password").fill("mock-only");await page.locator("#loginButton").click();await page.waitForFunction(()=>!document.querySelector("#workspace").hidden&&!document.querySelector("#logout").disabled)};
  const text=async(selector,needle)=>page.waitForFunction(([selector,needle])=>document.querySelector(selector)?.textContent.includes(needle),[selector,needle]);
  stage="login";await page.goto(origin+"/");
  if(personal){
   stage="reject QA email";const n=paths.filter(x=>x[0]==="/auth/v1/token").length;await page.locator("#email").fill("pilot-qa-a@lalepro.example");await page.locator("#password").fill("mock-only");await page.locator("#loginButton").click();await text("#report","PERSONAL_PROFILE_REQUIRED");assert.equal(paths.filter(x=>x[0]==="/auth/v1/token").length,n);
   stage="reject wrong server profile";wrongProfile=true;await page.locator("#email").fill(email);await page.locator("#password").fill("mock-only");await page.locator("#loginButton").click();await text("#report","PERSONAL_PROFILE_REQUIRED");assert(await page.locator("#workspace").isHidden());assert(revoked);wrongProfile=false;
  }
  stage="login";await login();await text("#state","карточек 600");
  assert((await page.locator("#stats").innerText()).includes("Занятий: 0"));
  if(baseline){
   const switchBuild=async(old)=>{servedDir=old?baselineDir:dir;servedManifest=old?baseline:m;await page.reload();await page.locator("#login").waitFor({state:"visible"});assert((await page.locator("header").innerText()).includes(servedManifest.build));await login()};
   const local=()=>page.evaluate(async()=>await readLocal(auth.uid));
   stage="upgrade old draft";assert((await page.locator("header").innerText()).includes(baseline.build));await page.locator("#start").click();await page.locator("#reveal").click();await page.locator('[data-rating="known"]').click();await text("#detail","Черновик: 1 оценка");const oldDraft=await local();assert(oldDraft.draft);assert.equal(progress.revision,0);
   await switchBuild(false);await text("#detail","Черновик: 1 оценка");assert.deepEqual((await local()).draft,oldDraft.draft);assert(await page.locator("#teacherPanel").isHidden());assert(await page.locator("#practicePanel").isHidden());
   stage="rollback candidate pending";lose=true;await page.locator("#finish").click();await text("#report","Очередь сохранена");const candidatePending=await local();assert(candidatePending.pending);assert.equal(progress.revision,1);assert.equal(receipts.length,1);
   await switchBuild(true);await text("#state","ревизия (последняя подтверждённая): 1");await text("#report","PASS RPC already_applied");assert.deepEqual(requests[0],requests[1]);assert.deepEqual(requests[1],candidatePending.pending.request);assert.equal((await local()).pending,null);assert.equal(receipts.length,1);assert.equal(events.length,1);
   stage="upgrade old pending";await page.locator("#start").click();await page.locator("#reveal").click();await page.locator('[data-rating="hard"]').click();await text("#detail","Черновик: 1 оценка");lose=true;await page.locator("#finish").click();await text("#report","Очередь сохранена");const oldPending=await local();assert(oldPending.pending);assert.equal(progress.revision,2);
   await switchBuild(false);await text("#state","ревизия (последняя подтверждённая): 2");await text("#report","PASS RPC already_applied");assert.deepEqual(requests[2],requests[3]);assert.deepEqual(requests[3],oldPending.pending.request);assert.equal((await local()).pending,null);assert.equal(receipts.length,2);assert.equal(events.length,2);await text("#teacherSummary","ревизия 2");assert(await page.locator("#practicePanel").isVisible());
   stage="rollback confirmed history";await switchBuild(true);await text("#stats","Занятий: 2");assert.deepEqual((await local()).snapshot.progress,JSON.parse(JSON.stringify(progress)));assert.equal(requests.length,4);assert.equal(settings.revision,0);
   await page.locator("#logout").click();await page.locator("#login").waitFor({state:"visible"});assert(revoked);assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);
   console.log("PASS "+name+" v0.5.5 ↔ v0.6.5 exact draft/outbox compatibility, rollback, one receipt per session; service workers blocked for this storage test");continue;
  }
  if((m.version.startsWith("0.6.2")||m.version.startsWith("0.6.3")||(m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5")))){await text("#teacherSummary","нет наблюдений");await text("#teacherAdvice","Мало данных");assert(await page.locator("#teacherPanel").isVisible())}
  if(m.version.startsWith("0.6.3")||(m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5"))){await text("#teacherAdaptive","Недостаточно данных");await text("#teacherAdaptive","Настройки не изменены");assert.equal(settings.revision,0)}
  if((m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5"))){
   stage="practice";const before=paths.length;assert.equal(await page.locator("#practiceSelect option").count(),14);assert.equal(await page.locator("#practiceSelect").inputValue(),"cafe");
   await page.locator("#practiceStart").click();await text("#practicePrompt","¿qué le pongo?");assert.equal(await page.locator("#practiceFeedback").textContent(),"");
   await page.locator("#practiceCheck").click();await text("#practiceFeedback","непустой");
   await page.locator("#practiceAnswer").fill("Un café con leche, por favor.");await page.locator("#practiceCheck").click();await text("#practiceFeedback","Совпадает");await page.locator("#practiceNext").click();await text("#practicePrompt","¿Algo más?");
   await page.locator("#practiceAnswer").fill("private synthetic answer <img src=x>");await page.locator("#practiceCheck").click();await text("#practiceFeedback","может быть правильным");assert.equal(await page.locator("#practiceFeedback img").count(),0);
   await page.locator("#practicePrepareChat").click();const prompt=await page.locator("#practiceChat").inputValue();assert(prompt.includes("Заказ в кафе")&&!prompt.includes("private synthetic")&&!prompt.includes(uid)&&!prompt.includes(email));
   await page.locator("#practiceNext").click();await text("#practiceFeedback","Диалог завершён");assert.equal(paths.length,before);assert.equal(progress.revision,0);assert.equal(settings.revision,0);
  }
  stage="first session";await page.locator("#start").click();if((m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5"))){assert(await page.locator("#practicePanel").isHidden());assert.equal(await page.locator("#practiceChat").inputValue(),"");assert.equal(await page.locator("#practiceAnswer").inputValue(),"")}if((m.version.startsWith("0.6.2")||m.version.startsWith("0.6.3")||(m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5")))){assert(await page.locator("#teacherPanel").isHidden());assert.equal(await page.locator("#teacherSummary").textContent(),"")}await page.locator("#reveal").click();await page.locator('[data-rating="known"]').click();await text("#detail","Черновик: 1 оценка");await page.locator("#finish").click();await text("#state","ревизия (последняя подтверждённая): 1");
  stage="settings";await page.locator("summary").click();await page.locator("#level").selectOption("A2");await page.locator("#topics input:checked").uncheck();await page.locator('#topics input[value="work_communication"]').check();await page.locator("#cards_per_session").fill("5");await page.locator("#new_cards_percent").fill("100");await page.locator("#direction").selectOption("reverse");await page.locator("#show_examples").uncheck();await page.locator("#saveSettings").click();await text("#report","PASS Настройки · ревизия 1");
  stage="reverse draft";await page.locator("#start").click();await page.locator("#front").waitFor();assert(await page.locator("#audio").isHidden());assert(await page.locator("#saveSettings").isDisabled());
  await page.locator("#reveal").click();await page.locator("#audio").waitFor({state:"visible"});assert.equal(await page.locator("#examples").textContent(),"");await page.locator('[data-rating="hard"]').click();await text("#detail","Черновик: 1 оценка");
  stage="draft reload";await page.reload();await login();await text("#detail","Черновик: 1 оценка");
  stage="lost response";lose=true;await page.locator("#finish").click();await text("#report","Очередь сохранена");assert.equal(progress.revision,2);await text("#detail","Очередь: 1 занятие");
  stage="pending reload";await page.reload();await login();await text("#state","ревизия (последняя подтверждённая): 2");await text("#report","PASS RPC already_applied");assert.equal(requests.length,3);assert.deepEqual(requests[1],requests[2]);assert.equal(receipts.length,2);assert.equal(events.length,2);await text("#stats","Занятий: 2");
  if((m.version.startsWith("0.6.2")||m.version.startsWith("0.6.3")||(m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5")))){await text("#teacherSummary","ревизия 2");await text("#teacherSummary","1 из 2 (50%)");await text("#teacherSummary","ES → RU: 1 из 1 (100%)");await text("#teacherSummary","RU → ES: 0 из 1 (0%)");await text("#teacherSummary","Вспоминание в другой день: нет наблюдений");await text("#teacherAdvice","Мало данных");assert.equal(await page.locator("#teacherDifficult li").count(),1);assert.equal(progress.revision,2)}
  if(m.version.startsWith("0.6.3")||(m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5"))){await text("#teacherAdaptive","1 первых ответов");await text("#teacherAdaptive","100% → 100%");assert.equal(settings.revision,1);assert.equal(progress.revision,2)}
  if((m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5"))){await page.locator("#practiceSelect").selectOption("work2");await page.locator("#practicePrepareChat").click();assert((await page.locator("#practiceChat").inputValue()).includes("A2"));}
  stage="backup";const event=page.waitForEvent("download");await page.locator("#backupExport").click();const dl=await event;await dl.saveAs(out+"/"+name+".json");await text("#report","PASS JSON экспорт подготовлен");
  const a=JSON.parse(readFileSync(out+"/"+name+".json","utf8"));assert.equal(a.payload.source.progress.revision,2);assert.equal(a.payload.source.settings_history.length,2);assert.equal(a.payload.source.owner_id,uid);assert.equal(a.payload.source.progress.note,personal?"Personal learning":"Synthetic learning QA only");
  stage="local restore";const beforeRequests=paths.length;
  await page.locator("#backupFile").setInputFiles(out+"/"+name+".json");await page.locator("#backupVerify").click();await text("#report","PASS резервная копия проверена");
  await page.locator("#backupFile").setInputFiles(out+"/"+name+".json");const localEvent=page.waitForEvent("download");await page.locator("#backupRestore").click();await (await localEvent).saveAs(out+"/"+name+"-browser-restore.json");await text("#report","PASS отдельный файл восстановления подготовлен");
  assert.deepEqual(JSON.parse(readFileSync(out+"/"+name+"-browser-restore.json","utf8")),a.payload.source);
  assert.equal(paths.length,beforeRequests);assert.equal(progress.revision,2);
  stage="logout";await page.locator("#logout").click();await page.locator("#login").waitFor({state:"visible"});assert(revoked);if((m.version.startsWith("0.6.2")||m.version.startsWith("0.6.3")||(m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5")))){assert(await page.locator("#teacherPanel").isHidden());assert.equal(await page.locator("#teacherSummary").textContent(),"");assert.equal(await page.locator("#teacherDifficult li").count(),0)}if(m.version.startsWith("0.6.3")||(m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5"))){assert.equal(await page.locator("#teacherAdaptive").textContent(),"");assert.equal(await page.locator("#teacherFocus").textContent(),"")}if((m.version.startsWith("0.6.4")||m.version.startsWith("0.6.5"))){assert(await page.locator("#practicePanel").isHidden());assert.equal(await page.locator("#practiceChat").inputValue(),"");assert.equal(await page.locator("#practiceAnswer").inputValue(),"")}assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);
  console.log("PASS "+name+" mock "+(personal?"personal":"QA")+": 600 cards, settings, forward/reverse, actual IndexedDB draft reload, lost response/exact retry, JSON download, statistics");
 }catch(e){failures.push(name+" "+stage);console.log("FAIL "+name+" "+stage+" "+String(e.message).slice(0,400))}
 finally{if(browser)await browser.close()}
}
assert.equal(failures.length,0,failures.join(", "));
