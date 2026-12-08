import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReader} from './reader.mjs';
const config = {enabled:true,supabaseOrigin:'https://synthetic.supabase.co',publishableKey:'sb_publishable_test',resource:'https://pilot.example/mcp',clientId:'00000000-0000-4000-8000-000000000043'};
const now=1800000000;
const claims={iss:config.supabaseOrigin+'/auth/v1',aud:config.resource,role:'authenticated',client_id:config.clientId,sub:'00000000-0000-4000-8000-000000000001',iat:now-5,exp:now+60};
const alg={name:'ECDSA',namedCurve:'P-256',hash:'SHA-256'};
const pair=await crypto.subtle.generateKey(alg,true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',pair.publicKey),kid:'k',alg:'ES256',use:'sig'};
const enc=x=>Buffer.from(x).toString('base64url');
async function token(patch={},headPatch={}) {
 const h=enc(JSON.stringify({alg:'ES256',kid:'k',...headPatch})),p=enc(JSON.stringify({...claims,...patch}));
 return 'Bearer '+h+'.'+p+'.'+enc(new Uint8Array(await crypto.subtle.sign(alg,pair.privateKey,new TextEncoder().encode(h+'.'+p))));
}
function mock(rows=[{collection_id:'DEV-041',revision:3,sessions:3,ratings:17}],status=200){const calls=[];return {calls,fetch:async(url,opts)=>{calls.push({url,opts});return url.endsWith('/jwks.json')?Response.json({keys:[jwk]}):Response.json(rows,{status})}}}
const reader = m=>createReader(config,m.fetch,()=>now);
test('disabled, secret key and wrong origin refused',()=>{for(const patch of [{enabled:false},{publishableKey:'sb_secret_x'},{supabaseOrigin:'https://example.com'},{resource:'https://pilot.example/not-mcp'}])assert.throws(()=>createReader({...config,...patch}),/READER_DISABLED/)});
test('signed resource-bound token yields minimal summary through GET only',async()=>{const m=mock(),r=reader(m),t=await token();assert.deepEqual(await r.read(t),{collection_id:'DEV-041',revision:3,sessions:3,ratings:17,source:'supabase-dev',live:true});assert.equal(m.calls.length,2);assert.ok(m.calls.every(c=>c.opts.method==='GET'&&c.opts.redirect==='error'));assert.equal(m.calls[1].opts.headers.Authorization,t);assert.equal(m.calls[1].opts.headers.apikey,config.publishableKey);assert.match(m.calls[1].url,/lp_reader_summary\?collection_id=eq.DEV-041&select=collection_id,revision,sessions,ratings$/)});
test('missing token and unexpected tool args fail before network',async()=>{const m=mock(),r=reader(m);await assert.rejects(r.read(null),/AUTH_REQUIRED/);await assert.rejects(r.read(await token(),{owner_id:'other'}),/INVALID_ARGUMENTS/);assert.equal(m.calls.length,0)});
test('wrong issuer, resource, client, expiry, subject, anonymous and algorithm denied',async()=>{const m=mock(),r=reader(m);for(const patch of [{iss:'https://other.invalid'},{aud:'authenticated'},{client_id:undefined},{client_id:'00000000-0000-4000-8000-000000000044'},{exp:now},{sub:'fake'},{is_anonymous:true},{role:'service_role'},{nbf:now+1}])await assert.rejects(r.read(await token(patch)),/AUTH_REQUIRED/);await assert.rejects(r.read(await token({},{alg:'none'})),/AUTH_REQUIRED/);assert.equal(m.calls.length,0)});
test('invalid signature and unknown kid never call data API',async()=>{const m=mock(),r=reader(m),t=await token();const parts=t.split('.');parts[2]=(parts[2][0]==='A'?'B':'A')+parts[2].slice(1);await assert.rejects(r.read(parts.join('.')),/AUTH_REQUIRED/);await assert.rejects(r.read(await token({},{kid:'other'})),/AUTH_REQUIRED/);assert.ok(m.calls.every(c=>c.url.endsWith('/jwks.json')))});
test('RLS empty/ambiguous results, denied and upstream errors never fall back to mock',async()=>{const t=await token();for(const [rows,status,error] of [[[],200,/ACCESS_DENIED/],[[{},{}],200,/ACCESS_DENIED/],[[],403,/ACCESS_DENIED/],[[],500,/UPSTREAM_UNAVAILABLE/],[[{collection_id:'OTHER',revision:0,sessions:0,ratings:0}],200,/INVALID_RESPONSE/]])await assert.rejects(reader(mock(rows,status)).read(t),error)});
test('revoked grant takes effect on next request, same token',async()=>{const m=mock(),r=reader(m),t=await token();assert.equal((await r.read(t)).revision,3);const revoked=createReader(config,mock([]).fetch,()=>now);await assert.rejects(revoked.read(t),/ACCESS_DENIED/)});
test('metadata matches canonical resource',()=>{const r=reader(mock());assert.equal(r.metadata.resource,config.resource);assert.equal(r.metadataUrl,'https://pilot.example/.well-known/oauth-protected-resource/mcp');assert.ok(r.challenge.includes(r.metadataUrl))});
