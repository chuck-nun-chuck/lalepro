import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {runInNewContext} from 'node:vm';
const dir=process.argv[2]||'dist-personal-rc';
const read=n=>readFileSync(dir+'/'+n,'utf8'),sha=x=>createHash('sha256').update(x).digest('hex');
const m=JSON.parse(read('release.json'));
assert.equal(m.version,'0.4.4f.7-rc1');assert.equal(m.origin,'https://lalepro-personal.pages.dev');assert.equal(m.api,'https://dlnvoxuvsrhbpygixhsa.supabase.co');assert.equal(m.synthetic_only,true);
const files=['SHA256SUMS','_headers','app.js','backup.js','core.js','engine.js','index.html','recovery.js','release.json','style.css','sw.js'].sort();
assert.deepEqual(readdirSync(dir).sort(),files);
for(const n of files.filter(n=>!['SHA256SUMS','release.json'].includes(n)))assert.equal(sha(read(n)),m.assets_sha256[n],n);
const hashes=JSON.parse(read('sw.js').match(/const HASHES=(\{[^\n]*?\}), PREFIX=/)[1]);
assert.equal(Object.keys(hashes).length,7);for(const [n,h] of Object.entries(hashes))assert.equal(sha(read(n)),h);
assert(read('sw.js').includes('f==="index.html"?"":f')&&read('sw.js').includes('?ORIGIN+"/":u.href'));
assert(read('_headers').includes("frame-ancestors 'none'")&&read('_headers').includes('X-Frame-Options: DENY'));
assert(read('index.html').includes(m.build)&&read('index.html').includes('id="backupExport"')&&!read('index.html').includes('id="import'));
assert(read('app.js').includes('/auth/v1/logout?scope=others')&&read('app.js').includes('/auth/v1/logout?scope=global'));
for(const origin of ['https://lalepro-personal.thechuen.workers.dev','https://preview.lalepro-personal.pages.dev','https://chuck-nun-chuck.github.io']){
 const el={};assert.throws(()=>runInNewContext(read('app.js'),{location:{origin,pathname:'/'},document:{getElementById:()=>el}}),/PERSONAL_ENVIRONMENT_DENIED/);
}
const f=JSON.parse(readFileSync('supabase/v041_fixture.json','utf8'));
const context={f,crypto:webcrypto,TextEncoder,Uint8Array,btoa,assertNode:assert,PERSONAL_ORIGIN:m.origin,BUILD:m.build};
const code=['engine.js','core.js','recovery.js','backup.js'].map(read).join('\n');
await runInNewContext(code+`\n(async()=>{
 for(const [n,expected] of [[0,"0 оценок"],[1,"1 оценка"],[2,"2 оценки"],[4,"4 оценки"],[5,"5 оценок"],[11,"11 оценок"],[12,"12 оценок"],[14,"14 оценок"],[21,"21 оценка"],[22,"22 оценки"],[25,"25 оценок"],[100,"100 оценок"]])assert(ratingsText(n)===expected,"Russian plural");
 const snapshot=checkSnapshot({collection_id:f.cards.collection_id,catalog_version:1,settings:f.settings,progress:f.progress,revision:0,cards:f.cards});
 let draft=addRating(beginDraft(snapshot,"rc-local","2026-12-09"),"hard");
 const packet=makePending(snapshot,draft),uid="00000000-0000-4000-8000-000000000001";
 const profile=await backupHash(new TextEncoder().encode("lalepro-personal/profile/v2:"+BACKUP_PROJECT+":"+uid));
 const local={uid,gen:1,snapshot,draft:null,pending:packet,last:null,archive:[]};
 const source={schema_version:2,environment:"lalepro-personal",project_id:BACKUP_PROJECT,origin:PERSONAL_ORIGIN,build:BUILD,capture_kind:"browser",captured_at:"2026-12-09T12:00:00Z",collection_id:"DEV-041",owner_id:uid,profile,catalogs:[{version:1,document:f.cards}],settings:[{revision:0,document:f.settings}],snapshot:{catalog_version:1,settings_revision:0,progress:f.progress},receipts:[],cloud_events:[],local};
 const k=crypto.getRandomValues(new Uint8Array(32));const a=await backupSeal(source,k,profile),b=await backupSeal(source,k,profile);
 assert(a.header.nonce!==b.header.nonce&&a.ciphertext!==b.ciphertext&&!JSON.stringify(a).includes(uid),"Encryption boundary");
 await assertNode.rejects(()=>backupSeal(source,k,"0".repeat(64)));
 const bad=JSON.parse(JSON.stringify(source));bad.local.pending.candidate.revision=7;await assertNode.rejects(()=>backupSeal(bad,k,profile));
})()`,context);
console.log('PASS RC static allowlist, hashes, wrong-origin guard, Russian plurals and synthetic encrypted outbox');
