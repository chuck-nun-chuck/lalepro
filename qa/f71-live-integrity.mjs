import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
const dir=process.argv[2]||'dist-personal-rc',release=JSON.parse(readFileSync(dir+'/release.json','utf8'));
assert.equal(release.origin,'https://lalepro-personal.pages.dev');
assert.equal(release.source_commit,'fd332d2af24948d3f39153f958b077010c4e16a4');
assert.equal(release.build,'798551c4974ba414be46540e');
assert.equal(release.version,'0.4.4f.7-rc1');assert.equal(release.synthetic_only,true);
const sha=b=>createHash('sha256').update(b).digest('hex');
const files=['index.html','app.js','backup.js','core.js','engine.js','recovery.js','style.css','sw.js','release.json','SHA256SUMS'];
const known={'22a256ceb0aa209e88f6eb66450e1297d82425d59312d22d329846bfa178edca':'original f3.2 HTML (feb5d99)'};
const failures=[];
async function get(path){return fetch(release.origin+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'LaLePro deployment integrity audit'}})}
function safeBuild(b){return typeof b==='string'&&/^[a-f0-9]{24}$/.test(b)?b:'unrecognized'}
for(const name of files){
 const path=name==='index.html'?'/':'/'+name;
 try{
  const r=await get(path),bytes=Buffer.from(await r.arrayBuffer()),actual=sha(bytes),expected=sha(readFileSync(dir+'/'+name));
  const ok=r.status===200&&actual===expected;
  if(!ok){failures.push(name+' bytes/status');console.log('FAIL canonical '+name+' HTTP '+r.status+' SHA256 '+actual+(known[actual]?' ['+known[actual]+']':'')+' expected '+expected)}
  else console.log('PASS canonical '+name+' exact bytes');
  if(name==='release.json'&&r.ok){try{const m=JSON.parse(bytes);console.log('Observed canonical release build '+safeBuild(m.build));}catch{console.log('Canonical release is not valid JSON')}}
  if(!ok){
   // Diagnostic only: a cache-busted URL cannot satisfy canonical acceptance.
   try{const d=await get(path+'?f71-audit='+randomUUID()),h=sha(Buffer.from(await d.arrayBuffer()));console.log('DIAGNOSTIC query '+name+' HTTP '+d.status+' SHA256 '+h+' '+(h===expected?'matches RC1':known[h]||'does not match RC1'))}catch{console.log('DIAGNOSTIC query unavailable '+name)}
  }
  try{
   assert.equal(r.headers.get('x-content-type-options')?.toLowerCase(),'nosniff');
   assert.equal(r.headers.get('x-frame-options')?.toUpperCase(),'DENY');
   assert.equal(r.headers.get('referrer-policy'),'no-referrer');
   if(name==='index.html'){const csp=r.headers.get('content-security-policy')||'';for(const clause of ["default-src 'none'","script-src 'self'","connect-src 'self' https://dlnvoxuvsrhbpygixhsa.supabase.co","frame-ancestors 'none'","form-action 'none'","object-src 'none'"])assert(csp.includes(clause),'Missing CSP '+clause);assert(!csp.includes('unsafe-inline')&&!csp.includes('unsafe-eval'),'Unsafe CSP')}
   console.log('PASS canonical '+name+' headers');
  }catch{failures.push(name+' headers');console.log('FAIL canonical '+name+' headers')}
 }catch{failures.push(name+' fetch');console.log('FAIL canonical '+name+' fetch')}
}
const worker=readFileSync(dir+'/sw.js','utf8');assert(worker.includes('f==="index.html"?"":f')&&worker.includes('?ORIGIN+"/":u.href'),'Canonical root cache required');
assert.equal(failures.length,0,'Canonical deployment blocked: '+failures.join(', '));
console.log('PASS deployment origin, canonical root and exact artifact parity');
