// AL.1 transport-only probe. No database, credentials, identity headers or user data.
const STATUS=Object.freeze({version:"0.6.AL.1",environment:"DEV",mode:"synthetic-transport-only",account_linked:false,live_data:false});
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const supported=["2025-03-26","2025-06-18","2025-11-25"];
const reply=(body,status=200)=>Response.json(body,{status,headers});
const error=(id,code,message)=>reply({jsonrpc:"2.0",id,error:{code,message}});
export async function handle(req) {
  if(req.method==="GET") return reply(STATUS);
  if(req.method!=="POST") return new Response(null,{status:405,headers:{...headers,Allow:"GET, POST"}});
  // No bearer tokens are needed or accepted by this synthetic endpoint.
  if(req.headers.has("authorization")) return reply({error:"AUTH_NOT_SUPPORTED_IN_AL1"},400);
  const type=req.headers.get("content-type")||"";
  if(!/^application\/json(?:\s*;|$)/i.test(type)) return reply({error:"INVALID_CONTENT_TYPE"},415);
  let m;
  try {
    const raw=await req.text();
    if(raw.length>8192) return reply({error:"REQUEST_TOO_LARGE"},413);
    m=JSON.parse(raw);
  } catch {return error(null,-32700,"Parse error");}
  if(!m||typeof m!=="object"||Array.isArray(m)||m.jsonrpc!=="2.0"||typeof m.method!=="string") return error(null,-32600,"Invalid request");
  if(!Object.hasOwn(m,"id")) return new Response(null,{status:202,headers});
  const id=m.id;
  if(typeof id!=="string"&&typeof id!=="number")return error(null,-32600,"Invalid id");
  let result;
  switch(m.method){
    case "initialize": {
      const requested=m.params?.protocolVersion;
      result={protocolVersion:supported.includes(requested)?requested:supported[2],capabilities:{tools:{}},serverInfo:{name:"lalepro-al1-dev",version:"0.6.1"}};
      break;
    }
    case "ping": result={}; break;
    case "tools/list": result={tools:[{name:"get_linking_probe",description:"Returns fixed synthetic status, never reads a user account.",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}}]};break;
    case "tools/call": {
      if(m.params?.name!=="get_linking_probe") return error(id,-32602,"Unknown tool");
      const args=m.params.arguments??{};
      if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length) return error(id,-32602,"Invalid arguments");
      result={content:[{type:"text",text:JSON.stringify(STATUS)}],structuredContent:STATUS};break;
    }
    default:return error(id,-32601,"Method not found");
  }
  return reply({jsonrpc:"2.0",id,result});
}
