// Run: node --test supabase/test_v044e2_shell.js
// Worker routing and cache lifecycle simulation; not actual Safari/service worker runtime.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(process.env.LP_SW||path.join(__dirname,'../docs/dev-sync/sw.js'),'utf8');
const scope='https://example.invalid/lalepro/dev-sync/';
function setup(){
 const handlers={},all=new Map(),network=[],added=[],deleted=[];let skipped=0,claimed=0,online=true;
 const cache=name=>{if(!all.has(name))all.set(name,new Map());return all.get(name)};
 const self={registration:{scope},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{skipped++},clients:{claim:async()=>{claimed++}}};
 const caches={open:async name=>({addAll:async requests=>{for(const r of requests){added.push(r.url);cache(name).set(r.url,{ok:true,url:r.url})}},match:async url=>cache(name).get(url)}),keys:async()=>[...all.keys()],delete:async name=>{deleted.push(name);return all.delete(name)}};
 vm.runInNewContext(source,{URL,Request,self,caches,fetch:async r=>{network.push(r.url);if(!online)throw Error('offline');return {network:true,url:r.url}}});
 const dispatch=async(name,args={})=>{let work;handlers[name]({...args,waitUntil:p=>{work=p},respondWith:p=>{work=p}});return work?await work:undefined};
 const fetch=(url,mode='navigate',method='GET')=>dispatch('fetch',{request:{url,mode,method}});
 const status=async()=>{let value;await dispatch('message',{data:'DEV_OFFLINE_STATUS',ports:[{postMessage:r=>{value=JSON.parse(JSON.stringify(r))}}]});return value};
 return {all,network,added,deleted,cache,dispatch,fetch,status,offline:()=>{online=false},skipped:()=>skipped,claimed:()=>claimed};
}
test('install caches six exact static assets; activate removes only old DEV caches',async()=>{const s=setup();s.cache('lalepro-dev-sync-v042-1');s.cache('lalepro-dev-sync-v044c-1');s.cache('lalepro-dev-sync-v044c-2');s.cache('lalepro-shell-v0.2.0');await s.dispatch('install');assert.equal(s.added.length,6);assert.ok(s.added.every(url=>url.startsWith(scope)));assert.equal(s.skipped(),1);await s.dispatch('activate');assert.deepEqual(s.deleted,['lalepro-dev-sync-v042-1','lalepro-dev-sync-v044c-1','lalepro-dev-sync-v044c-2']);assert.ok(s.all.has('lalepro-shell-v0.2.0'));assert.equal(s.claimed(),1);assert.deepEqual(await s.status(),{version:'0.4.4e.2',cached:6,total:6,ready:true})});
test('offline navigation aliases and queries resolve to canonical cached shell',async()=>{const s=setup();await s.dispatch('install');s.offline();for(const url of [scope,scope+'?reload=1',scope+'index.html',scope+'index.html?reload=1'])assert.equal((await s.fetch(url)).url,scope+'index.html');for(const file of ['style.css','engine.js','core.js','recovery.js','app.js'])assert.equal((await s.fetch(scope+file,'cors')).url,scope+file);assert.deepEqual(s.network,[])});
test('unknown paths, non-navigation query assets, POST, root site, external API not intercepted',async()=>{const s=setup();await s.dispatch('install');for(const [url,mode,method] of [[scope+'other','navigate','GET'],[scope+'app.js?other','cors','GET'],[scope,'navigate','POST'],['https://example.invalid/lalepro/','navigate','GET'],['https://dev.supabase.co/rest/v1/lp_learning','cors','GET']])assert.equal(await s.fetch(url,mode,method),undefined);assert.deepEqual(s.network,[])});
test('missing asset fails readiness; missing shell falls back to original network request',async()=>{const s=setup();await s.dispatch('install');const c=s.cache('lalepro-dev-sync-v044e2-1');c.delete(scope+'app.js');assert.deepEqual(await s.status(),{version:'0.4.4e.2',cached:5,total:6,ready:false});c.delete(scope+'index.html');const url=scope+'?reload=2';assert.deepEqual(await s.fetch(url),{network:true,url});s.offline();await assert.rejects(s.fetch(url),/offline/)});
