// Portable mock tool handlers, not a deployed MCP server.
// No network, files, credentials, database or mutable state.
const names = Object.freeze(['get_status', 'get_demo_progress']);
export const tools = Object.freeze(names.map(name => Object.freeze({
  name,
  description: name === 'get_status' ? 'Return mock pilot status.' : 'Return invented DEV-041 counters, not live progress.',
  inputSchema: Object.freeze({type:'object', properties:Object.freeze({}), additionalProperties:false}),
  annotations: Object.freeze({readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false})
})));
export function callTool(name, args = {}) {
  if (!names.includes(name)) throw new Error('TOOL_NOT_ALLOWED');
  if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length) throw new Error('INVALID_ARGUMENTS');
  return name === 'get_status'
    ? {name:'LaLePro DEV Reader', version:'0.4.4b2', mode:'read-only', source:'mock', live:false}
    : {collection_id:'DEV-041', revision:3, sessions:3, ratings:17, source:'mock', live:false};
}
