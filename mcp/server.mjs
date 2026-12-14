import { readFileSync } from 'node:fs';
import { ToolError } from './tools.mjs';

const METADATA_PATH = '/.well-known/oauth-protected-resource';
const MAX_BODY_BYTES = 256 * 1024;
const PROTOCOL_VERSIONS = ['2025-03-26', '2025-06-18', '2025-11-25'];
const RESOURCE_URI = 'ui://lalepro/session.html';
const RESOURCE_MIME = 'text/html;profile=mcp-app';
const SECURITY_SCHEMES = [{ type: 'oauth2', scopes: ['openid'] }];
const HTTP_METHODS = new Set([
  'ACL', 'BIND', 'CHECKOUT', 'CONNECT', 'COPY', 'DELETE', 'GET', 'HEAD', 'LINK', 'LOCK',
  'M-SEARCH', 'MERGE', 'MKACTIVITY', 'MKCALENDAR', 'MKCOL', 'MKWORKSPACE', 'MOVE',
  'NOTIFY', 'OPTIONS', 'PATCH', 'POST', 'PRI', 'PROPFIND', 'PROPPATCH', 'PURGE', 'PUT',
  'QUERY', 'REBIND', 'REPORT', 'SEARCH', 'SOURCE', 'SUBSCRIBE', 'TRACE', 'UNBIND',
  'UNLINK', 'UNLOCK', 'UNSUBSCRIBE',
]);
const RPC_METHODS = new Set([
  'initialize', 'ping', 'tools/list', 'tools/call', 'resources/list', 'resources/read',
]);

const TOOL_DEFINITIONS = [
  {
    method: 'startSession',
    descriptor: {
      name: 'start_session',
      description: 'Подготовить занятие испанским и открыть виджет с карточками. Можно задать лимит попыток cap.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: { cap: { type: 'integer', minimum: 5, maximum: 100 } },
      },
      annotations: { readOnlyHint: true },
      securitySchemes: SECURITY_SCHEMES,
      _meta: {
        ui: { resourceUri: RESOURCE_URI },
        'openai/outputTemplate': RESOURCE_URI,
        'openai/widgetAccessible': true,
        securitySchemes: SECURITY_SCHEMES,
      },
    },
  },
  {
    method: 'finishSession',
    descriptor: {
      name: 'finish_session',
      description: 'Сохранить оценки занятия. Передайте session из start_session без изменений и массив фактических оценок events.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: { session: { type: 'object' }, events: { type: 'array' } },
        required: ['session', 'events'],
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
      securitySchemes: SECURITY_SCHEMES,
      _meta: {
        ui: { visibility: ['model', 'app'] },
        'openai/widgetAccessible': true,
        securitySchemes: SECURITY_SCHEMES,
      },
    },
  },
  {
    method: 'learningReport',
    descriptor: {
      name: 'get_learning_report',
      description: 'Получить отчёт о прогрессе изучения испанского и рекомендации по занятиям.',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      annotations: { readOnlyHint: true },
      securitySchemes: SECURITY_SCHEMES,
      _meta: { securitySchemes: SECURITY_SCHEMES },
    },
  },
];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const json = (body) => Response.json(body, { headers: { 'Cache-Control': 'no-store' } });
const rpcResult = (id, result) => json({ jsonrpc: '2.0', id, result });

function rpcError(entry, id, code, message) {
  entry.status = code;
  return json({ jsonrpc: '2.0', id, error: { code, message } });
}

function toolError(entry, id, { code, message }) {
  entry.status = code;
  return rpcResult(id, { isError: true, content: [{ type: 'text', text: `${code}: ${message}` }] });
}

async function readBody(body) {
  if (!body) return '';
  const reader = body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      if (value.byteLength > 0) chunks.push(value);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));
  } finally {
    reader.releaseLock();
  }
}

export function logLine({ method, tool, status, ms }, now = new Date()) {
  return JSON.stringify({ time: now.toISOString(), method, tool, status, ms });
}

export function readWidget() {
  const html = readFileSync(new URL('./widget/session.html', import.meta.url), 'utf8');
  const flowTag = '<script src="flow.js"></script>';
  if (!html.includes(flowTag)) throw new Error('В session.html нет тега подключения flow.js');
  const flow = readFileSync(new URL('./widget/flow.js', import.meta.url), 'utf8');
  return html.replace(flowTag, () => `<script>${flow}</script>`);
}

export function createHandler({ publicUrl, issuer, verifier, tools, readWidget, log }) {
  const metadata = {
    resource: `${publicUrl}/mcp`,
    authorization_servers: [issuer],
    scopes_supported: ['openid'],
    bearer_methods_supported: ['header'],
  };
  const challenge = `Bearer resource_metadata="${publicUrl}${METADATA_PATH}"`;

  async function callTool(entry, id, params, token) {
    const definition = TOOL_DEFINITIONS.find(({ descriptor }) => descriptor.name === params?.name);
    if (!definition) return rpcError(entry, id, -32602, 'Invalid params');

    const { descriptor, method } = definition;
    entry.tool = descriptor.name;
    const args = Object.hasOwn(params, 'arguments') ? params.arguments : {};
    if (!isObject(args)) return rpcError(entry, id, -32602, 'Invalid params');
    if (Object.keys(args).some((key) => !Object.hasOwn(descriptor.inputSchema.properties, key))) {
      return toolError(entry, id, new ToolError('INVALID_ARGUMENTS', 'Переданы поля, которых нет в схеме инструмента.'));
    }

    try {
      const { structuredContent, text } = await tools[method](token, args);
      return rpcResult(id, { structuredContent, content: [{ type: 'text', text }] });
    } catch (error) {
      return toolError(entry, id, error instanceof ToolError ? error : new ToolError('INTERNAL'));
    }
  }

  function dispatch(entry, { id, method, params }, token) {
    entry.method = RPC_METHODS.has(method) ? method : 'unknown';
    switch (method) {
      case 'initialize': {
        const requested = params?.protocolVersion;
        return rpcResult(id, {
          protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS.at(-1),
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'lalepro-mcp', version: '0.1.0' },
        });
      }
      case 'ping':
        return rpcResult(id, {});
      case 'tools/list':
        return rpcResult(id, { tools: TOOL_DEFINITIONS.map(({ descriptor }) => descriptor) });
      case 'tools/call':
        return callTool(entry, id, params, token);
      case 'resources/list':
        return rpcResult(id, { resources: [{ uri: RESOURCE_URI, name: 'Занятие LaLePro', mimeType: RESOURCE_MIME }] });
      case 'resources/read':
        if (typeof params?.uri !== 'string') return rpcError(entry, id, -32602, 'Invalid params');
        if (params.uri !== RESOURCE_URI) return rpcError(entry, id, -32002, 'Resource not found');
        return rpcResult(id, { contents: [{ uri: RESOURCE_URI, mimeType: RESOURCE_MIME, text: readWidget() }] });
      default:
        return rpcError(entry, id, -32601, 'Method not found');
    }
  }

  async function route(request, path, entry) {
    if (request.method === 'GET') {
      if (path === '/health') return json({ ok: true });
      if (path === METADATA_PATH) return json(metadata);
    }
    if (path !== '/mcp') return new Response(null, { status: 404 });
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });

    const authorization = request.headers.get('authorization');
    if (!await verifier.verify(authorization)) {
      return new Response(null, { status: 401, headers: { 'WWW-Authenticate': challenge } });
    }

    let message;
    try {
      const body = await readBody(request.body);
      if (body === null) return new Response(null, { status: 413 });
      message = JSON.parse(body);
    } catch {
      return rpcError(entry, null, -32700, 'Parse error');
    }
    if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      return rpcError(entry, null, -32600, 'Invalid Request');
    }
    if (!Object.hasOwn(message, 'id')) {
      entry.method = 'notification';
      return new Response(null, { status: 202 });
    }
    if (typeof message.id !== 'string' && !Number.isFinite(message.id)) {
      return rpcError(entry, null, -32600, 'Invalid Request');
    }

    return dispatch(entry, message, authorization.slice('Bearer '.length));
  }

  return async function handle(request) {
    const started = performance.now();
    const pathname = new URL(request.url).pathname;
    const path = pathname === `${METADATA_PATH}/mcp` ? METADATA_PATH : pathname;
    const logPath = ['/health', METADATA_PATH, '/mcp'].includes(path) ? path : 'other';
    const httpMethod = HTTP_METHODS.has(request.method) ? request.method : 'other';
    const entry = { method: `${httpMethod} ${logPath}`, tool: null, status: null };
    let response;
    try {
      response = await route(request, path, entry);
    } catch {
      response = new Response(null, { status: 500 });
    }
    log({ ...entry, status: entry.status ?? response.status, ms: performance.now() - started });
    return response;
  };
}
