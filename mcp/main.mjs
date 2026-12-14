import { createServer } from 'node:http';
import { createVerifier } from './auth.mjs';
import { loadEngine } from './engine-host.mjs';
import { createHandler, logLine, readWidget } from './server.mjs';
import { createStore } from './store.mjs';
import { createTools } from './tools.mjs';

function requestBody(incoming) {
  // Keep the socket open on cancellation so the handler can send its 413 response.
  const chunks = incoming.iterator({ destroyOnReturn: false });
  return new ReadableStream({
    async pull(controller) {
      const { done, value } = await chunks.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel() {
      return chunks.return();
    },
  }, { highWaterMark: 0 });
}

const required = ['MCP_PUBLIC_URL', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  process.stderr.write(`Missing environment variables (${missing.join(', ')})\n`);
  process.exitCode = 1;
} else {
  const publicUrl = process.env.MCP_PUBLIC_URL.replace(/\/+$/, '');
  const requestOrigin = new URL(publicUrl).origin;
  const origin = process.env.SUPABASE_URL.replace(/\/+$/, '');
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const port = Number(process.env.PORT || 8080);
  const issuer = `${origin}/auth/v1`;
  const verifier = createVerifier({ issuer });
  const store = createStore({ origin, publishableKey, fetch });
  const tools = createTools({ engine: loadEngine(), store });
  const handle = createHandler({
    publicUrl, issuer, verifier, tools, readWidget,
    log: (entry) => process.stdout.write(logLine(entry) + '\n'),
  });

  createServer({ joinDuplicateHeaders: true }, async (incoming, outgoing) => {
    try {
      const method = incoming.method;
      const target = incoming.url;
      const url = new URL(target.startsWith('/') ? requestOrigin + target : target, requestOrigin).href;
      // Fetch rejects TRACE, but routing can still use its method and URL.
      const request = method === 'TRACE' ? { method, url } : new Request(url, {
        method,
        headers: incoming.headers,
        ...(method === 'GET' || method === 'HEAD' ? {} : { body: requestBody(incoming), duplex: 'half' }),
      });
      const response = await handle(request);
      const body = response.body === null ? undefined : Buffer.from(await response.arrayBuffer());
      if (!incoming.complete || response.status === 413) outgoing.shouldKeepAlive = false;
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(body);
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(500).end();
      else outgoing.destroy();
    }
  }).listen(port);
}
