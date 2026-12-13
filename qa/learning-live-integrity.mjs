import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const dir=process.argv[2],expectedCommit=process.argv[3],expectedBuild=process.argv[4],personal=process.argv[5]==="--personal";
assert(/^[a-f0-9]{40}$/.test(expectedCommit)&&/^[a-f0-9]{24}$/.test(expectedBuild),"Exact accepted source/build required");
const read=n=>readFileSync(dir+"/"+n),m=JSON.parse(read("release.json"));
assert.equal(m.origin,"https://lalepro-personal.pages.dev");assert.equal(m.source_commit,expectedCommit);assert.equal(m.build,expectedBuild);assert.equal(m.qa_only,!personal);if(personal)assert.equal(m.version,process.argv[6]||"0.5.5");
const files=[...Object.keys(m.assets_sha256).filter(n=>n!=="_headers"),"release.json","SHA256SUMS"],sha=x=>createHash("sha256").update(x).digest("hex");
assert.equal(files.length,12);
for(const n of files){
 const r=await fetch(m.origin+(n==="index.html"?"/":"/"+n),{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
 assert.equal(r.status,200,n);assert.equal(sha(Buffer.from(await r.arrayBuffer())),sha(read(n)),n);
 assert.equal(r.headers.get("x-content-type-options")?.toLowerCase(),"nosniff",n);
 assert.equal(r.headers.get("x-frame-options")?.toUpperCase(),"DENY",n);
 assert.equal(r.headers.get("referrer-policy"),"no-referrer",n);
 if(n==="index.html"){const c=r.headers.get("content-security-policy")||"";for(const k of ["default-src 'none'","script-src 'self'","connect-src 'self' https://dlnvoxuvsrhbpygixhsa.supabase.co","frame-ancestors 'none'","form-action 'none'","object-src 'none'"])assert(c.includes(k),k);assert(!c.includes("unsafe-inline")&&!c.includes("unsafe-eval"))}
 console.log("PASS canonical "+n);
}
const worker=read("sw.js").toString("utf8"),hashes=JSON.parse(worker.match(/const HASHES=(\{[^\n]*?\}), PREFIX=/)[1]);
assert.equal(Object.keys(hashes).length,9);for(const [n,h] of Object.entries(hashes))assert.equal(sha(read(n)),h);
console.log("PASS exact "+(personal?"personal":"QA")+" deployment, headers, 9 worker assets, no credentials used");
