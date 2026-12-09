"use strict";
// Node.js 22+, no third-party packages. Outputs only explicitly allowed static assets.
const INPUTS=Object.freeze({
 "index.html":"staging/index.html","style.css":"docs/dev-sync/style.css","engine.js":"docs/dev-sync/engine.js",
 "core.js":"docs/dev-sync/core.js","recovery.js":"docs/dev-sync/recovery.js","history.js":"staging/history.js",
 "app.js":"staging/app.js","sw.js":"staging/sw.js"
});
const API="https://mbciqpgsyxgamdxxlwtw.supabase.co";
function originCheck(origin){
 if(origin==="http://127.0.0.1:8765")return origin; // local-only preview
 const m=typeof origin==="string"&&/^https:\/\/([a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?)$/.exec(origin);
 if(!m)throw Error("Supply exact HTTPS origin without path, port, slash, query or credentials");
 const host=m[1],labels=host.split(".");
 if(labels.length<2||labels.some(x=>!x||x.length>63||!(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(x)))||!/[a-z]/.test(labels.at(-1))
 ||["github.io","supabase.co","chatgpt.com","openai.com"].some(x=>host===x||host.endsWith("."+x)))
 throw Error("Separate dedicated staging host required");
 return origin;
}
function replaceOne(text,token,value){
 if(text.split(token).length!==2)throw Error("Unexpected build placeholder "+token);
 return text.replace(token,value);
}
function assemble(sources,origin,sha){
 originCheck(origin);
 if(Object.keys(sources).length!==Object.keys(INPUTS).length||!Object.keys(INPUTS).every(f=>typeof sources[f]==="string"&&sources[f].length>0))throw Error("Unexpected source set");
 const sourceHashes=Object.fromEntries(Object.keys(INPUTS).map(f=>[INPUTS[f],sha(sources[f])]));
 if(!Object.values(sourceHashes).every(x=>/^[0-9a-f]{64}$/.test(x)))throw Error("Invalid SHA-256");
 const build=sha(JSON.stringify({origin,sourceHashes})).slice(0,24),out={...sources};
 for(const file of ["app.js","sw.js"])out[file]=replaceOne(replaceOne(out[file],"__LP_STAGE_ORIGIN__",origin),"__LP_BUILD_ID__",build);
 out["index.html"]=replaceOne(out["index.html"],"__LP_BUILD_ID__",build);
 const hashes=Object.fromEntries(Object.keys(INPUTS).filter(f=>f!=="sw.js").map(f=>[f,sha(out[f])]));
 out["sw.js"]=replaceOne(out["sw.js"],"__LP_ASSET_HASHES__",JSON.stringify(hashes));
 for(const [file,body] of Object.entries(out)){
  if(/__LP_[A-Z_]+__|\b(?:testRpc|dropAck|dropNext|service_role|agent_supabase)\b|sb_secret_|id="simulate"|\/rpc\/lp_commit_session\b|lalepro-dev-sync-v042/.test(body))throw Error("Unexpected diagnostic or private content: "+file);
  if(file.endsWith(".js"))new Function(body);
 }
 if(!out["app.js"].includes('STAGE_ORIGIN="'+origin+'"')||!out["app.js"].includes("/rpc/lp_stage_commit_session")||!out["index.html"].includes('id="exportV2"'))throw Error("Missing staging guards");
 const csp="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' "+API+"; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'";
 out["_headers"]="/*\n  Content-Security-Policy: "+csp+"\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n  Cross-Origin-Opener-Policy: same-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Cache-Control: no-store\n"+(origin.startsWith("https:")?"  Strict-Transport-Security: max-age=31536000\n":"");
 out["release.json"]=JSON.stringify({environment:"lalepro-dev",version:"0.4.4e.3",origin,build,source_sha256:sourceHashes,assets_sha256:hashes},null,2)+"\n";
 out["SHA256SUMS"]=Object.keys(out).sort().map(f=>sha(out[f])+"  "+f).join("\n")+"\n";
 return {build,files:out};
}
module.exports={INPUTS,originCheck,assemble};
if(require.main===module){
 const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
 const args=process.argv.slice(2);
 if(args.length!==4||args[0]!=="--origin"||args[2]!=="--out"){console.error("Usage: node staging/build.cjs --origin HTTPS_ORIGIN --out NEW_DIRECTORY");process.exit(1)}
 try{
  const root=path.resolve(__dirname,".."),out=path.resolve(args[3]);
  const sources=Object.fromEntries(Object.entries(INPUTS).map(([f,p])=>[f,fs.readFileSync(path.join(root,p),"utf8")]));
  const sha=x=>createHash("sha256").update(x,"utf8").digest("hex");
  const release=assemble(sources,args[1],sha);
  fs.mkdirSync(out,{mode:0o700});
  for(const [file,body] of Object.entries(release.files)){
   const target=path.join(out,file);fs.writeFileSync(target,body,{encoding:"utf8",mode:0o600,flag:"wx"});
   if(sha(fs.readFileSync(target,"utf8"))!==sha(body))throw Error("Readback mismatch");
  }
  console.log(JSON.stringify({build:release.build,files:Object.keys(release.files),origin:args[1]}));
 }catch(e){console.error("STOP:",e.message);process.exitCode=1}
}
