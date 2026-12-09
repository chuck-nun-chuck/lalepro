// Run: node staging/test-build.cjs. Actual Node SHA-256; service worker lifecycle mocked.
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),builder=require("./build.cjs");
const sources=Object.fromEntries(Object.entries(builder.INPUTS).map(([f,p])=>[f,fs.readFileSync(path.join(__dirname,"..",p),"utf8")]));
const sha=x=>createHash("sha256").update(x,"utf8").digest("hex");
async function runTests(sources,builder,sha,URLImpl){
 const {assemble,originCheck}=builder,origin="https://stage.example.test",checks=[];
 function check(ok,msg){if(!ok)throw Error(msg);checks.push(msg)}
 function rejects(fn){try{fn();return false}catch(_){return true}}
 async function rejectsAsync(fn){try{await fn();return false}catch(_){return true}}
 const release=assemble(sources,origin,sha),files=release.files;
 check(Object.keys(files).sort().join(",")==="_headers,app.js,core.js,engine.js,history.js,index.html,recovery.js,release.json,SHA256SUMS,style.css,sw.js".split(",").sort().join(","),"exact artifact allowlist");
 check(release.build===assemble(sources,origin,sha).build&&release.build!==assemble(sources,"https://other.example.test",sha).build,"deterministic origin-bound build");
 for(const bad of ["https://chuck-nun-chuck.github.io","https://chuck-nun-chuck.github.io/lalepro","https://mbciqpgsyxgamdxxlwtw.supabase.co","https://user@stage.example.test","https://stage.example.test/path","https://stage.example.test/","https://stage.example.test?x=1","http://stage.example.test","https://127.0.0.1"])
  check(rejects(()=>originCheck(bad)),"reject "+bad);
 check(originCheck("http://127.0.0.1:8765")==="http://127.0.0.1:8765","local-only preview origin");
 check(rejects(()=>assemble({...sources,"progress.json":"{}"},origin,sha)),"unexpected source rejected");
 check(rejects(()=>assemble({...sources,"app.js":sources["app.js"]+"\nconst testRpc=1;"},origin,sha)),"diagnostic rejected");
 check(rejects(()=>assemble({...sources,"app.js":sources["app.js"].replace("__LP_STAGE_ORIGIN__","wrong")},origin,sha)),"missing placeholder rejected");
 const entries=files["SHA256SUMS"].trim().split("\n");
 check(entries.length===10&&entries.every(line=>{const [hash,name]=line.split("  ");return hash===sha(files[name])}),"all ten artifact digests");
 const manifest=JSON.parse(files["release.json"]);
 check(Object.keys(manifest.assets_sha256).length===7&&Object.entries(manifest.assets_sha256).every(([f,h])=>sha(files[f])===h),"seven worker asset digests");
 check(files["_headers"].includes("frame-ancestors 'none'")&&files["_headers"].includes("Cache-Control: no-store"),"strict header manifest");
 const newResponse=data=>({ok:true,clone(){return newResponse(data)},async arrayBuffer(){return data}});
 function worker(scope=origin+"/"){
  const handlers={},all=new Map(),network=[],deleted=[];let online=true,corrupt=null,claimed=0;
  const cache=name=>{if(!all.has(name))all.set(name,new Map());return all.get(name)};
  const self={registration:{scope},location:{origin},addEventListener:(name,fn)=>handlers[name]=fn,clients:{claim:async()=>claimed++}};
  const caches={open:async name=>({put:async(url,r)=>cache(name).set(url,r),match:async url=>cache(name).get(url)}),keys:async()=>[...all.keys()],delete:async name=>{deleted.push(name);return all.delete(name)}};
  class Request{constructor(url,opts){this.url=url;this.opts=opts}}
  const crypto={subtle:{digest:async(_alg,data)=>Uint8Array.from(sha(data).match(/../g),x=>parseInt(x,16)).buffer}};
  const fetch=async r=>{network.push(r.url);if(!online)throw Error("offline");const file=r.url.slice(origin.length+1);if(!Object.hasOwn(manifest.assets_sha256,file))throw Error("unexpected asset");if(r.opts.redirect!=="error"||r.opts.credentials!=="omit")throw Error("unsafe asset request");return newResponse(file===corrupt?"tampered":files[file])};
  new Function("self","caches","Request","crypto","fetch","URL",files["sw.js"])(self,caches,Request,crypto,fetch,URLImpl);
  const dispatch=async(name,args={})=>{let work;handlers[name]({...args,waitUntil:p=>{work=p},respondWith:p=>{work=p}});return work?await work:undefined};
  const get=(url,mode="navigate",method="GET")=>dispatch("fetch",{request:{url,mode,method}});
  const status=async()=>{let value;await dispatch("message",{data:"STAGE_OFFLINE_STATUS",ports:[{postMessage:r=>{value=r}}]});return value};
  return {cache,network,deleted,dispatch,get,status,offline:()=>online=false,corrupt:file=>corrupt=file,claimed:()=>claimed};
 }
 const wrong=worker(origin+"/wrong/");check(await rejectsAsync(()=>wrong.dispatch("install"))&&wrong.network.length===0,"wrong worker scope denied");
 const bad=worker();bad.corrupt("engine.js");check(await rejectsAsync(()=>bad.dispatch("install")),"tampered download blocks install");
 const w=worker();w.cache("lalepro-stage-e3-old");w.cache("unrelated-cache");await w.dispatch("install");await w.dispatch("activate");
 check(w.network.length===7&&w.claimed()===1&&w.deleted.join(",")==="lalepro-stage-e3-old","verified static install and isolated cleanup");
 check((await w.status()).ready&&(await w.status()).cached===7,"seven verified assets ready");
 w.offline();
 for(const path of ["/","/?reload=1","/index.html","/index.html?reload=1"])check(await(await w.get(origin+path)).arrayBuffer()===files["index.html"],"offline "+path);
 check(await w.get("https://mbciqpgsyxgamdxxlwtw.supabase.co/rest/v1/lp_learning","cors")===undefined&&await w.get(origin+"/","navigate","POST")===undefined&&await w.get(origin+"/unknown")===undefined,"no API, POST or unknown-path interception");
 w.cache("lalepro-stage-e3-"+release.build).set(origin+"/engine.js",newResponse("tampered"));
 check(!(await w.status()).ready&&(await w.status()).cached===6,"tampered cached asset not ready");
 check(await rejectsAsync(()=>w.get(origin+"/engine.js","cors")),"tampered offline asset fails closed");
 return checks;
}
runTests(sources,builder,sha,URL).then(checks=>console.log("PASS "+checks.length+"/"+checks.length)).catch(e=>{console.error(e);process.exitCode=1});
