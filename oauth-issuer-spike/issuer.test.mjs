// CI-only synthetic fixture. Never deploy this file or enable devInteractions on a public origin.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomBytes,createHash,generateKeyPairSync,verify,createPublicKey} from 'node:crypto';
import Provider, {errors} from 'oidc-provider';
const RESOURCE='https://lalepro-mcp.example/mcp', WRONG='https://unrelated.example/mcp';
const CLIENT='synthetic-ci-client', CALLBACK='http://127.0.0.1:49152/callback';
const subjects=['synthetic-a','synthetic-b'];
const verifier=()=>randomBytes(32).toString('base64url');
const challenge=v=>createHash('sha256').update(v).digest('base64url');
test('RFC8707 library feasibility on loopback only', {timeout:30000}, async t=>{
 let handler;
 const server=createServer((req,res)=>handler(req,res));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const ISSUER='http://127.0.0.1:'+server.address().port;
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const jwk={...privateKey.export({format:'jwk'}),kid:'ephemeral-ci-key',alg:'RS256',use:'sig'};
 const provider=new Provider(ISSUER,{
  clients:[{client_id:CLIENT,redirect_uris:[CALLBACK],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}],
  jwks:{keys:[jwk]},cookies:{keys:[randomBytes(32).toString('hex')],short:{secure:false},long:{secure:false}},
  scopes:['openid','offline_access','lalepro.read'],
  pkce:{required:()=>true},
  features:{
   devInteractions:{enabled:true},registration:{enabled:false},requestObjects:{enabled:false},
   pushedAuthorizationRequests:{enabled:false},userinfo:{enabled:false},
   resourceIndicators:{enabled:true,defaultResource:()=>{throw new errors.InvalidTarget('explicit resource required')},
    getResourceServerInfo:(_ctx,resource,client)=>{if(resource!==RESOURCE||client.clientId!==CLIENT)throw new errors.InvalidTarget();return {scope:'lalepro.read',audience:RESOURCE,accessTokenTTL:120,accessTokenFormat:'jwt'}},
    useGrantedResource:()=>true}
  },
  findAccount:async(_ctx,id)=>subjects.includes(id)?{accountId:id,claims:async()=>({sub:id})}:undefined
 });
 handler=provider.callback();
 const meta=await fetch(ISSUER+'/.well-known/openid-configuration').then(r=>r.json());
 assert.equal(meta.issuer,ISSUER);assert.ok(meta.code_challenge_methods_supported.includes('S256'));
 const params=(v,resource=RESOURCE)=>new URLSearchParams({client_id:CLIENT,response_type:'code',redirect_uri:CALLBACK,scope:'openid offline_access lalepro.read',prompt:'consent',state:verifier(),code_challenge:challenge(v),code_challenge_method:'S256',...(resource?{resource}:{})});
 const request=async(url,jar,body)=>{const h={};if(jar.size)h.cookie=[...jar].map(([k,v])=>k+'='+v).join('; ');if(body)h['content-type']='application/x-www-form-urlencoded';const r=await fetch(url,{headers:h,method:body?'POST':'GET',body,redirect:'manual'});for(const cookie of r.headers.getSetCookie()){const pair=cookie.split(';')[0],i=pair.indexOf('=');if(i>0){const k=pair.slice(0,i),v=pair.slice(i+1);if(v)jar.set(k,v);else jar.delete(k)}}return r};
 const location=r=>new URL(r.headers.get('location'),ISSUER);
 const denyAuth=async(p)=>{const r=await request(meta.authorization_endpoint+'?'+p,new Map());assert.equal(r.status,303);const u=location(r);assert.equal(u.origin,new URL(CALLBACK).origin);assert.ok(u.searchParams.get('error'));assert.equal(u.searchParams.has('code'),false)};
 await t.test('wrong and missing resource rejected before login',async()=>{await denyAuth(params(verifier(),WRONG));await denyAuth(params(verifier(),null))});
 await t.test('missing PKCE rejected',async()=>{const p=params(verifier());p.delete('code_challenge');p.delete('code_challenge_method');await denyAuth(p)});
 async function authorize(subject){
  const v=verifier(),p=params(v),jar=new Map();let r=await request(meta.authorization_endpoint+'?'+p,jar);
  let u=location(r);
  assert.equal(u.origin,ISSUER);assert.ok(u.pathname.startsWith('/interaction/'));
  await request(u,jar);
  r=await request(u,jar,new URLSearchParams({prompt:'login',login:subject}));
  u=location(r);assert.equal(u.origin,ISSUER);r=await request(u,jar);u=location(r);
  assert.equal(u.origin,ISSUER);assert.ok(u.pathname.startsWith('/interaction/'));
  await request(u,jar);r=await request(u,jar,new URLSearchParams({prompt:'consent'}));u=location(r);
  assert.equal(u.origin,ISSUER);r=await request(u,jar);u=location(r);
  assert.equal(u.origin,new URL(CALLBACK).origin);assert.equal(u.pathname,new URL(CALLBACK).pathname);assert.equal(u.searchParams.get('state'),p.get('state'));assert.ok(u.searchParams.has('code'),'code must be issued');
  return {code:u.searchParams.get('code'),v};
 }
 async function exchange(body){const r=await fetch(meta.token_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:CLIENT,...body}),redirect:'error'});return {status:r.status,data:await r.json()}}
 const codeBody=({code,v},resource=RESOURCE)=>({grant_type:'authorization_code',code,code_verifier:v,redirect_uri:CALLBACK,resource});
 function checkJWT(token,subject){assert.equal(typeof token,'string');const [h,p,s]=token.split('.');assert.ok(s);const header=JSON.parse(Buffer.from(h,'base64url'));const claims=JSON.parse(Buffer.from(p,'base64url'));assert.equal(header.alg,'RS256');assert.ok(verify('RSA-SHA256',Buffer.from(h+'.'+p),publicKey,Buffer.from(s,'base64url')));assert.equal(claims.iss,ISSUER);assert.equal(claims.aud,RESOURCE);assert.equal(claims.sub,subject);assert.equal(claims.client_id,CLIENT);assert.ok(claims.exp>Math.floor(Date.now()/1000));assert.equal(claims.scope,'lalepro.read');}
 await t.test('wrong resource at exchange cannot issue a token',async()=>{const a=await authorize(subjects[0]);const x=await exchange(codeBody(a,WRONG));assert.equal(x.status,400);assert.equal(x.data.access_token,undefined)});
 await t.test('incorrect PKCE verifier denied',async()=>{const a=await authorize(subjects[0]);const x=await exchange({...codeBody(a),code_verifier:verifier()});assert.equal(x.status,400);assert.equal(x.data.access_token,undefined)});
 await t.test('two subjects, signed JWT, refresh inherits original resource, code replay',async()=>{
 for(const subject of subjects){
 const a=await authorize(subject),x=await exchange(codeBody(a));assert.equal(x.status,200);checkJWT(x.data.access_token,subject);assert.ok(x.data.refresh_token);
 const wrong=await exchange({grant_type:'refresh_token',refresh_token:x.data.refresh_token,resource:WRONG});assert.equal(wrong.status,400);assert.equal(wrong.data.access_token,undefined);
 const renewed=await exchange({grant_type:'refresh_token',refresh_token:x.data.refresh_token});assert.equal(renewed.status,200);checkJWT(renewed.data.access_token,subject);assert.ok(renewed.data.refresh_token);assert.notEqual(renewed.data.refresh_token,x.data.refresh_token);
 const replay=await exchange(codeBody(a));assert.equal(replay.status,400);assert.equal(replay.data.access_token,undefined);
 }
 });
});
