// AL.2 DEV: OAuth transport/verification only, no database reads or writes.
export const RESOURCE="https://mbciqpgsyxgamdxxlwtw.supabase.co/functions/v1/lalepro-al2-auth";
export const ISSUER="https://mbciqpgsyxgamdxxlwtw.supabase.co/auth/v1";
export const METADATA=RESOURCE+"/.well-known/oauth-protected-resource";
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const schemes=[{type:"oauth2",scopes:["openid"]}];
const challenge='Bearer resource_metadata="'+METADATA+'", error="invalid_token", error_description="Connect the approved LaLePro DEV OAuth client"';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dec=s=>{if(!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error("INVALID_TOKEN");return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))};
const json=s=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(dec(s)));
const reply=(body,status=200,extra={})=>Response.json(body,{status,headers:{...headers,...extra}});
export async function verify(header,clientId,transport=fetch,now=Math.floor(Date.now()/1000),expectedAudience=RESOURCE,allowedSubjects=null){
  try{
    if(!uuid.test(clientId||"")||typeof header!=="string"||header.length>16384||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(header))return false;
    const [h,p,s]=header.slice(7).split("."),head=json(h),c=json(p);
    if(!head||!c||!["ES256","RS256"].includes(head.alg)||typeof head.kid!=="string"||!head.kid||head.kid.length>256||head.crit!==undefined||head.jku!==undefined||head.jwk!==undefined||head.x5u!==undefined)return false;
    if(c.iss!==ISSUER||!(c.aud===expectedAudience||(Array.isArray(c.aud)&&c.aud.length===1&&c.aud[0]===expectedAudience))||c.client_id!==clientId||c.role!=="authenticated"||c.is_anonymous!==false||!uuid.test(c.sub||"")||(allowedSubjects!==null&&!allowedSubjects.includes(c.sub))||!uuid.test(c.session_id||"")||!Number.isSafeInteger(c.exp)||c.exp<=now||!Number.isSafeInteger(c.iat)||c.iat>now+30||(c.nbf!==undefined&&(!Number.isSafeInteger(c.nbf)||c.nbf>now)))return false;
    const r=await transport(ISSUER+"/.well-known/jwks.json",{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(!r.ok)return false;
    const j=await r.json(),keys=Array.isArray(j.keys)?j.keys.filter(k=>k.kid===head.kid):[];
    if(keys.length!==1)return false;
    const k=keys[0],ec=head.alg==="ES256";
    if((k.alg&&k.alg!==head.alg)||(k.use&&k.use!=="sig")||(ec?(k.kty!=="EC"||k.crv!=="P-256"):k.kty!=="RSA"))return false;
    const alg=ec?{name:"ECDSA",namedCurve:"P-256",hash:"SHA-256"}:{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
    const key=await crypto.subtle.importKey("jwk",k,alg,false,["verify"]);
    return await crypto.subtle.verify(alg,key,dec(s),new TextEncoder().encode(h+"."+p));
  }catch{return false}
}
export function createHandler({clientId="",enabled=false,diagnostic=false,allowedSubjects=[],transport=fetch,clock=()=>Math.floor(Date.now()/1000)}={}){
  const active=enabled===true&&uuid.test(clientId)&&(!diagnostic||(Array.isArray(allowedSubjects)&&allowedSubjects.length===2&&new Set(allowedSubjects).size===2&&allowedSubjects.every(x=>uuid.test(x))));
  return async req=>{
    const url=new URL(req.url);
    // Edge gateway may present only the function-relative path internally.
    if(req.method==="GET"&&url.pathname.endsWith("/.well-known/oauth-protected-resource"))return reply({resource:RESOURCE,authorization_servers:[ISSUER],scopes_supported:["openid"],bearer_methods_supported:["header"]});
    if(req.method==="GET")return reply({environment:"DEV",mode:"oauth-verifier-only",configured:active,live_data:false});
    if(req.method!=="POST")return new Response(null,{status:405,headers:{...headers,Allow:"GET, POST"}});
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")||""))return reply({error:"INVALID_CONTENT_TYPE"},415);
    let m;try{const raw=await req.text();if(raw.length>8192)return reply({error:"REQUEST_TOO_LARGE"},413);m=JSON.parse(raw)}catch{return reply({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Parse error"}})}
    if(!m||typeof m!=="object"||Array.isArray(m)||m.jsonrpc!=="2.0"||typeof m.method!=="string")return reply({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Invalid request"}});
    if(!Object.hasOwn(m,"id"))return new Response(null,{status:202,headers});
    if(typeof m.id!=="string"&&typeof m.id!=="number")return reply({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Invalid id"}});
    const result=x=>reply({jsonrpc:"2.0",id:m.id,result:x});
    const err=(code,message)=>reply({jsonrpc:"2.0",id:m.id,error:{code,message}});
    if(m.method==="initialize"){const supported=["2025-03-26","2025-06-18","2025-11-25"];return result({protocolVersion:supported.includes(m.params?.protocolVersion)?m.params.protocolVersion:supported[2],capabilities:{tools:{}},serverInfo:{name:"lalepro-al2-auth",version:"0.6.2"}})}
    if(m.method==="ping")return result({});
    if(m.method==="tools/list")return result({tools:[{name:"get_oauth_probe",description:"Verify DEV OAuth authentication only; no profile access.",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},securitySchemes:schemes,_meta:{securitySchemes:schemes}}]});
    if(m.method!=="tools/call")return err(-32601,"Method not found");
    if(m.params?.name!=="get_oauth_probe")return err(-32602,"Unknown tool");
    const a=m.params.arguments??{};
    if(!a||typeof a!=="object"||Array.isArray(a)||Object.keys(a).length)return err(-32602,"Invalid arguments");
    if(!active)return result({isError:true,content:[{type:"text",text:"DEV_OAUTH_DISABLED"}]});
    const header=req.headers.get("authorization");
    const subjects=diagnostic?allowedSubjects:null;
    if(!await verify(header,clientId,transport,clock(),RESOURCE,subjects)){
      // Diagnostic evidence only: a signed default-audience token is NOT authorization.
      // No profile, token contents, upstream data, owner selection or grants are returned.
      if(diagnostic&&await verify(header,clientId,transport,clock(),"authenticated",subjects)){
        const data={environment:"DEV",verified:true,audience_matches:false,resource_bound:false,account_linked:false,live_data:false,status:"RESOURCE_AUDIENCE_MISMATCH"};
        return result({structuredContent:data,content:[{type:"text",text:JSON.stringify(data)}]});
      }
      return result({isError:true,content:[{type:"text",text:"AUTH_REQUIRED"}],_meta:{"mcp/www_authenticate":[challenge]}});
    }
    const data={environment:"DEV",verified:true,audience_matches:true,resource_bound:false,account_linked:false,live_data:false,status:"AUDIENCE_MATCH_ONLY"};return result({structuredContent:data,content:[{type:"text",text:JSON.stringify(data)}]});
  };
}
