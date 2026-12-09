import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const dir=process.argv[2]||'dist-personal';
const release=JSON.parse(readFileSync(dir+'/release.json','utf8'));
assert.equal(release.origin,'https://lalepro-personal.pages.dev');
assert.equal(release.source_commit,'fd332d2af24948d3f39153f958b077010c4e16a4');
assert.equal(release.build,'798551c4974ba414be46540e');
assert.equal(release.version,'0.4.4f.7-rc1');assert.equal(release.synthetic_only,true);
const sha=b=>createHash('sha256').update(b).digest('hex');
const files=['index.html','app.js','backup.js','core.js','engine.js','recovery.js','style.css','sw.js','release.json','SHA256SUMS'];
for(const name of files){
 const path=name==='index.html'?'/':'/'+name;
 const r=await fetch(release.origin+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'LaLePro deployment integrity audit'}});
 assert.equal(r.status,200,name+' HTTP status');
 const bytes=Buffer.from(await r.arrayBuffer());
 assert.equal(sha(bytes),sha(readFileSync(dir+'/'+name)),name+' bytes mismatch');
 assert.equal(r.headers.get('x-content-type-options')?.toLowerCase(),'nosniff',name+' nosniff');
 assert.equal(r.headers.get('x-frame-options')?.toUpperCase(),'DENY',name+' frame');
 assert.equal(r.headers.get('referrer-policy'),'no-referrer',name+' referrer');
 if(name==='index.html'){
  const csp=r.headers.get('content-security-policy')||'';
  for(const clause of ["default-src 'none'","script-src 'self'","connect-src 'self' https://dlnvoxuvsrhbpygixhsa.supabase.co","frame-ancestors 'none'","form-action 'none'","object-src 'none'"])assert(csp.includes(clause),'Missing CSP '+clause);
  assert(!csp.includes('unsafe-inline')&&!csp.includes('unsafe-eval'),'Unsafe CSP');
 }
 console.log('PASS live '+name+' exact bytes and headers');
}
// Pages may redirect /index.html to /. The corrected worker uses / directly.
const worker=readFileSync(dir+'/sw.js','utf8');
assert(worker.includes('f==="index.html"?"":f')&&worker.includes('?ORIGIN+"/":u.href'),'Canonical root cache required');
console.log('PASS deployment origin, canonical root and exact artifact parity');
