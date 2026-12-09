import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const dir=process.argv[2]||'dist-personal';
const release=JSON.parse(readFileSync(dir+'/release.json','utf8'));
assert.equal(release.origin,'https://lalepro-personal.pages.dev');
assert.equal(release.source_commit,'feb5d9914d4f469ac53c0c3fbcc19f884bfc914c');
assert.equal(release.build,'11932803ee41f2fb9fb570f1');
const sha=b=>createHash('sha256').update(b).digest('hex');
const files=['index.html','app.js','core.js','engine.js','recovery.js','style.css','sw.js','release.json','SHA256SUMS'];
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
// The original Pages worker precaches /index.html with redirects forbidden.
const index=await fetch(release.origin+'/index.html',{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(20000)});
assert.equal(index.status,200,'Original worker requires direct /index.html without redirect; if redirected rebuild using canonical root');
assert.equal(sha(Buffer.from(await index.arrayBuffer())),sha(readFileSync(dir+'/index.html')),'Worker index asset mismatch');
console.log('PASS deployment origin, original worker index route and artifact parity; browser acceptance still separate');
