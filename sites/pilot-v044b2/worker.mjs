const protocolVersion = '2026-07-28';

const home = `<!doctype html>
<html lang="ru">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LaLePro DEV Reader</title>
<style>
  body { margin: 0; background: #f3f6fa; color: #17283e; font: 1rem/1.6 system-ui, sans-serif; }
  main { max-width: 40rem; margin: 10vh auto; padding: 2rem; background: #fff; border: 1px solid #d5deeb; border-radius: 1rem; }
  h1 { margin: 0; line-height: 1.15; }
  dt { font-weight: 650; }
  dd { margin: 0 0 1rem; }
  @media (max-width: 46rem) { main { margin: 1rem; padding: 1.25rem; } }
</style>
<main>
<h1>LaLePro DEV Reader</h1>
<p>v0.4.4b2 · Режим чтения · Синтетические данные</p>
<dl>
<dt><code>get_status</code></dt><dd>Версия и режим работы пилота.</dd>
<dt><code>get_demo_progress</code></dt><dd>Пример сводки по коллекции DEV-041.</dd>
</dl>
<p>Выберите LaLePro DEV Reader в ChatGPT, чтобы вызвать инструменты.</p>
</main>
</html>`;

const headers = {'cache-control': 'no-store'};
const reply = (id, result) => Response.json({jsonrpc: '2.0', id, result}, {headers});
const error = (id, code, message) => Response.json({jsonrpc: '2.0', id, error: {code, message}}, {headers});

export default {
  async fetch(request) {
    const {pathname} = new URL(request.url);
    if (pathname === '/' && request.method === 'GET') {
      return new Response(home, {headers: {...headers, 'content-type': 'text/html; charset=utf-8'}});
    }
    if (pathname !== '/mcp') return new Response('Not found', {status: 404, headers});
    if (request.method !== 'POST') {
      return new Response(null, {status: 405, headers: {...headers, allow: 'POST'}});
    }

    let message;
    try {
      message = await request.json();
    } catch {
      return error(null, -32700, 'Parse error');
    }
    if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      return error(null, -32600, 'Invalid Request');
    }
    if (!Object.hasOwn(message, 'id')) return new Response(null, {status: 202, headers});

    const {id, method, params} = message;
    switch (method) {
      case 'server/discover':
        return reply(id, {supportedVersions: [protocolVersion], capabilities: {tools: {}}});
      case 'initialize':
        return reply(id, {
          protocolVersion: params?.protocolVersion === '2025-11-25' || params?.protocolVersion === '2025-06-18'
            ? params.protocolVersion
            : protocolVersion,
          serverInfo: {name: 'LaLePro DEV Reader', version: '0.4.4b2'},
          capabilities: {tools: {}}
        });
      case 'ping':
        return reply(id, {});
      case 'tools/list':
        return reply(id, {tools});
      case 'tools/call': {
        try {
          const data = callTool(params?.name, params?.arguments);
          return reply(id, {structuredContent: data, content: [{type: 'text', text: JSON.stringify(data)}]});
        } catch (failure) {
          const message = failure.message === 'TOOL_NOT_ALLOWED' ? 'Unknown tool' : 'Invalid arguments';
          return reply(id, {isError: true, content: [{type: 'text', text: message}]});
        }
      }
      default:
        return error(id, -32601, 'Method not found');
    }
  }
};
