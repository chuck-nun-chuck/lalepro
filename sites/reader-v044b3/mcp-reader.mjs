// Integrate only after the private Sites gateway has been verified to forward
// the resource-bound OAuth token and expose the discovery endpoint. No token exchange here.
import {createReader} from './reader.mjs';
const schema = {type:'object',properties:{},additionalProperties:false};
const schemes = [{type:'oauth2',scopes:['openid']}];
const liveTool = {name:'get_progress',description:'Read the authorized DEV-041 summary. No writes or profile selection.',inputSchema:schema,
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},securitySchemes:schemes,_meta:{securitySchemes:schemes}};
const headers = {'cache-control':'no-store'};
const reply = (id,result) => Response.json({jsonrpc:'2.0',id,result},{headers});
export function createOAuthWorker(config, mockWorker, transport = fetch, clock) {
  // Fail closed on missing configuration, even if a platform deployment enables this module.
  const reader = createReader(config,transport,clock);
  const resource = new URL(reader.metadata.resource), metadata = new URL(reader.metadataUrl);
  return {async fetch(request) {
    const url = new URL(request.url);
    if (url.origin !== resource.origin) return new Response('Not found',{status:404,headers});
    if (url.pathname === metadata.pathname && request.method === 'GET') return Response.json(reader.metadata,{headers});
    if (url.pathname !== resource.pathname || request.method !== 'POST') return mockWorker.fetch(request);
    // Existing mock transport handles malformed envelopes and ordinary methods.
    let message;
    try { message=await request.clone().json(); } catch { return mockWorker.fetch(request); }
    if (!message || message.jsonrpc!=='2.0' || !Object.hasOwn(message,'id')) return mockWorker.fetch(request);
    if (message.method==='tools/list') {
      const base = await mockWorker.fetch(request);
      if (!base.ok) return base;
      const envelope = await base.json();
      if (!Array.isArray(envelope.result?.tools)) return Response.json(envelope,{headers});
      return reply(message.id,{...envelope.result,tools:[...envelope.result.tools,liveTool]});
    }
    if (message.method!=='tools/call' || message.params?.name!=='get_progress') return mockWorker.fetch(request);
    try {
      const data = await reader.read(request.headers.get('authorization'),message.params.arguments);
      return reply(message.id,{structuredContent:data,content:[{type:'text',text:JSON.stringify(data)}]});
    } catch (e) {
      const code=['AUTH_REQUIRED','ACCESS_DENIED','INVALID_ARGUMENTS','UPSTREAM_UNAVAILABLE','INVALID_RESPONSE'].includes(e?.message)?e.message:'UPSTREAM_UNAVAILABLE';
      const result={isError:true,content:[{type:'text',text:code}]};
      if(code==='AUTH_REQUIRED')result._meta={'mcp/www_authenticate':[reader.challenge]};
      return reply(message.id,result);
    }
  }};
}
