import {readFileSync,writeFileSync,mkdirSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
const out=process.argv[2]||"dist-learning";
assert(!existsSync(out),"New output directory required");
assert(process.argv.length<=4&&(!process.argv[3]||process.argv[3]==="--personal"),"Unknown build mode");
const personal=process.argv[3]==="--personal";
const origin="https://lalepro-personal.pages.dev",version=personal?"0.7.3":"0.7.3-qa1";
const sha=x=>createHash("sha256").update(x).digest("hex");
const read=p=>readFileSync(p,"utf8");
const catalog=read("content/accepted/f4-v2/catalog_candidate_v2.json");
assert.equal(sha(catalog),"07f377279698bba18342b2fe029924c72110cafd836ab16965bcac59a00697bd");
const settings=JSON.parse(read("settings.json"));
function replace(s,a,b){assert(s.includes(a),"Missing build anchor: "+a);return s.replaceAll(a,b)}
const files={
 "catalog.js":"const ACCEPTED_CATALOG="+JSON.stringify(JSON.parse(catalog))+";\nconst BASE_SETTINGS="+JSON.stringify(settings)+";\n",
 "engine.js":read("personal/web/engine.js"),
 "core.js":replace(replace(read("personal/web/core.js"),'"DEV-041"','"ES-CAFE-A1"')," validate(x.cards,x.settings,x.progress);return x;"," assert(x.catalog_version===2&&same(x.cards,ACCEPTED_CATALOG)&&x.progress.note===\"Synthetic learning QA only\",\"QA_ONLY\");validateLearningSettings(x.settings);validate(x.cards,x.settings,x.progress);return x;"),
 "recovery.js":replace(read("personal/web/recovery.js"),"lalepro-personal-f32:","lalepro-learning-v050:"),
 "features.js":read("personal/learning/features.js"),
 "backup.js":read("personal/learning/backup.js"),
 "app.js":read("personal/learning/app.js"),
 "index.html":read("personal/learning/index.html"),
 "style.css":read("personal/web/style.css")+"\n"+read("personal/learning/style.css"),
 "_headers":read("personal/web/_headers")
};
if(personal){
 // Only server-admitted owner rows with a separate immutable progress marker enter this build.
 // The client is not an authorization boundary: all reads/writes still use existing server RLS/pilot_access.
 for(const n of ["core.js","app.js","backup.js"])files[n]=replace(files[n],"Synthetic learning QA only","Personal learning");
 for(const n of ["core.js","app.js"])files[n]=replace(files[n],"QA_ONLY","PERSONAL_PROFILE_REQUIRED");
 files["app.js"]=replace(files["app.js"],"0.5.4-qa1",version);
 files["app.js"]=replace(files["app.js"],'DB="lalepro-learning-v050"','DB="lalepro-learning-personal-v055"');
 files["recovery.js"]=replace(files["recovery.js"],"lalepro-learning-v050:","lalepro-learning-personal-v055:");
 files["app.js"]=replace(files["app.js"],'if(!["pilot-qa-a@lalepro.example","pilot-qa-b@lalepro.example"].includes(email.trim().toLowerCase()))','if(email.trim().toLowerCase().endsWith("@lalepro.example"))');
 files["app.js"]=replace(files["app.js"],'if(!["pilot-qa-a@lalepro.example","pilot-qa-b@lalepro.example"].includes(a.user.email))','if(typeof a.user.email!=="string"||a.user.email.toLowerCase().endsWith("@lalepro.example")||a.user.email.toLowerCase()!==email.trim().toLowerCase())');
 files["app.js"]=replace(files["app.js"],"Требуется подтверждённый тестовый аккаунт","Требуется подтверждённый личный аккаунт");
 files["app.js"]=replace(files["app.js"],"PASS Auth + учебный каталог QA + IndexedDB","PASS Auth + личный учебный каталог + IndexedDB");
 files["app.js"]=replace(files["app.js"],"personal pilot.","личного профиля.");
 files["index.html"]=replace(files["index.html"],"LaLePro — Personal Learning QA","LaLePro — Personal Learning");
 files["index.html"]=replace(files["index.html"],"QA · v0.5.4-qa1","Personal · v"+version);
 files["index.html"]=replace(files["index.html"],"Учебная сборка для тестовых аккаунтов. Реальные данные не допускаются.","Личное обучение испанскому. Доступ только к разрешённому профилю.");
 files["index.html"]=replace(files["index.html"],"Email тестового аккаунта","Email личного аккаунта");
 files["index.html"]=replace(files["index.html"],'id="email" type="email" required autocomplete="off"','id="email" type="email" required autocomplete="username"');
 files["index.html"]=replace(files["index.html"],'id="password" type="password" required autocomplete="off"','id="password" type="password" required autocomplete="current-password"');
 for(const n of ["core.js","app.js","backup.js","index.html"])assert(!/Synthetic learning QA only|QA_ONLY|pilot-qa-[ab]@|0\.5\.4-qa1/.test(files[n]),"QA residue "+n);
}
if(!personal){files["app.js"]=replace(files["app.js"],"0.5.4-qa1",version);files["index.html"]=replace(files["index.html"],"0.5.4-qa1",version)}
const oauth=personal?{
 "oauth-consent.html":read("personal/oauth/consent.html"),
 "oauth-guards.js":read("personal/oauth/guards.js"),
 "oauth-consent.js":read("personal/oauth/consent.js"),
}:{};
const worker=replace(replace(read("personal/rc/sw.template.js"),"0.4.4f.7-rc1",version),"lalepro-personal-f32-","lalepro-learning-v050-");
const build=sha(JSON.stringify({version,origin,files:{...files,...oauth},worker})).slice(0,24);
const expand=s=>s.replaceAll("__PERSONAL_ORIGIN__",origin).replaceAll("__PERSONAL_BUILD__",build);
for(const n of Object.keys(files))files[n]=expand(files[n]);
const hashes=Object.fromEntries(Object.keys(files).filter(n=>n!=="_headers").map(n=>[n,sha(files[n])]));
files["sw.js"]=expand(worker).replace("__PERSONAL_HASHES__",JSON.stringify(hashes));
Object.assign(files,oauth);
for(const [n,s] of Object.entries(files))assert(!/__(PERSONAL_ORIGIN|PERSONAL_BUILD|PERSONAL_HASHES)__|mbciqpgsyxgamdxxlwtw|sb_secret_|service_role/.test(s),"Forbidden build "+n);
files["release.json"]=JSON.stringify({version,origin,build,source_commit:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),qa_only:!personal,api:"https://dlnvoxuvsrhbpygixhsa.supabase.co",assets_sha256:Object.fromEntries(Object.entries(files).map(([n,s])=>[n,sha(s)]))},null,2)+"\n";
files["SHA256SUMS"]=Object.keys(files).sort().map(n=>sha(files[n])+"  "+n).join("\n")+"\n";
mkdirSync(out);for(const [n,s] of Object.entries(files))writeFileSync(out+"/"+n,s,{flag:"wx"});
console.log("PASS "+(personal?"personal":"QA-only")+" learning build "+build);
