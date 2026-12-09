import {readFileSync,writeFileSync,mkdirSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
const out=process.argv[2]||"dist-learning";
assert(!existsSync(out),"New output directory required");
const origin="https://lalepro-personal.pages.dev",version="0.5.4-qa1";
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
const worker=replace(replace(read("personal/rc/sw.template.js"),"0.4.4f.7-rc1",version),"lalepro-personal-f32-","lalepro-learning-v050-");
const build=sha(JSON.stringify({version,origin,files,worker})).slice(0,24);
const expand=s=>s.replaceAll("__PERSONAL_ORIGIN__",origin).replaceAll("__PERSONAL_BUILD__",build);
for(const n of Object.keys(files))files[n]=expand(files[n]);
const hashes=Object.fromEntries(Object.keys(files).filter(n=>n!=="_headers").map(n=>[n,sha(files[n])]));
files["sw.js"]=expand(worker).replace("__PERSONAL_HASHES__",JSON.stringify(hashes));
for(const [n,s] of Object.entries(files))assert(!/__(PERSONAL_ORIGIN|PERSONAL_BUILD|PERSONAL_HASHES)__|mbciqpgsyxgamdxxlwtw|sb_secret_|service_role/.test(s),"Forbidden build "+n);
files["release.json"]=JSON.stringify({version,origin,build,source_commit:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),qa_only:true,api:"https://dlnvoxuvsrhbpygixhsa.supabase.co",assets_sha256:Object.fromEntries(Object.entries(files).map(([n,s])=>[n,sha(s)]))},null,2)+"\n";
files["SHA256SUMS"]=Object.keys(files).sort().map(n=>sha(files[n])+"  "+n).join("\n")+"\n";
mkdirSync(out);for(const [n,s] of Object.entries(files))writeFileSync(out+"/"+n,s,{flag:"wx"});
console.log("PASS QA-only learning build "+build);
