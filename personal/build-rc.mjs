import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const origin=process.env.PERSONAL_ORIGIN||'https://lalepro-personal.pages.dev';
assert.equal(origin,'https://lalepro-personal.pages.dev','Only the confirmed personal Pages origin is allowed; no previews or aliases');
const dir=process.argv[2]||'dist-personal';
assert(!existsSync(dir),'Use a new empty output directory');
const root='personal/web/', rc='personal/rc/';
const shell=['backup.js','app.js','core.js','engine.js','index.html','recovery.js','style.css'];
const names=[...shell,'sw.template.js','_headers'];
const source=Object.fromEntries(names.map(n=>[n,readFileSync((['app.js','index.html','sw.template.js','backup.js'].includes(n)?rc:root)+n,'utf8')]));
const sha=x=>createHash('sha256').update(x).digest('hex');
const build=sha(JSON.stringify({origin,source})).slice(0,24);
const expand=s=>s.replaceAll('__PERSONAL_ORIGIN__',origin).replaceAll('__PERSONAL_BUILD__',build);
const out=Object.fromEntries(shell.map(n=>[n,expand(source[n])]));
const hashes=Object.fromEntries(shell.map(n=>[n,sha(out[n])]));
out['sw.js']=expand(source['sw.template.js']).replace('__PERSONAL_HASHES__',JSON.stringify(hashes));
out['_headers']=source['_headers'];
for(const [n,s] of Object.entries(out)){
 assert(!/__(PERSONAL_ORIGIN|PERSONAL_BUILD|PERSONAL_HASHES)__|mbciqpgsyxgamdxxlwtw|chuck-nun-chuck\.github\.io|lp_stage_|lalepro-dev|sb_secret_|service_role/.test(s),'Forbidden deployment content '+n);
}
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
out['release.json']=JSON.stringify({version:'0.4.4f.7-rc1',environment:'lalepro-personal',synthetic_only:true,origin,api:'https://dlnvoxuvsrhbpygixhsa.supabase.co',source_commit:commit,build,assets_sha256:Object.fromEntries(Object.keys(out).sort().map(n=>[n,sha(out[n])]))},null,2)+'\n';
out['SHA256SUMS']=Object.keys(out).sort().map(n=>sha(out[n])+'  '+n).join('\n')+'\n';
mkdirSync(dir,{recursive:false});
for(const [n,s] of Object.entries(out))writeFileSync(dir+'/'+n,s,{flag:'wx'});
console.log('PASS personal static build '+build+' '+origin+' source '+commit);
