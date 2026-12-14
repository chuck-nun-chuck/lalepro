// Приёмка t10, AC-30…AC-32: запуск mcp/main.mjs дочерним процессом, без внешней сети.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { connect, createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const VARS = {
  MCP_PUBLIC_URL: 'https://mcp.test',
  SUPABASE_URL: 'https://supabase.test',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
};

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function start(t, vars) {
  const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, ...vars };
  const child = spawn(process.execPath, ['mcp/main.mjs'], { cwd: ROOT, env });
  const run = { child, stdout: '', stderr: '', code: undefined };
  child.stdout.setEncoding('utf8').on('data', (chunk) => { run.stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', (chunk) => { run.stderr += chunk; });
  run.closed = new Promise((resolve) => child.on('close', (code) => { run.code = code; resolve(code); }));
  t.after(async () => {
    child.kill();
    await run.closed;
  });
  return run;
}

// Ждёт открытия порта пробным TCP-соединением: HTTP-запросом оно не является и в лог не попадает.
async function listening(run, port, deadline = Date.now() + 5000) {
  while (Date.now() < deadline) {
    assert.equal(run.code, undefined, `процесс завершился: ${run.stderr}`);
    const open = await new Promise((resolve) => {
      const socket = connect(port, '127.0.0.1');
      socket.once('connect', () => { socket.destroy(); resolve(true); });
      socket.once('error', () => resolve(false));
    });
    if (open) return;
    await sleep(50);
  }
  assert.fail(`порт не открылся за 5 с: ${run.stderr}`);
}

const fetchLocal = (port, path, options = {}) =>
  fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(5000), ...options });

for (const name of Object.keys(VARS)) {
  for (const value of [undefined, '']) {
    test(`AC-30: ${name} ${value === undefined ? 'не задана' : 'пуста'}`, async (t) => {
      const vars = { ...VARS, PORT: String(await freePort()) };
      if (value === undefined) delete vars[name];
      else vars[name] = value;
      const run = start(t, vars);
      const code = await Promise.race([run.closed, sleep(5000, 'timeout', { ref: false })]);
      assert.notEqual(code, 'timeout', 'процесс не завершился за 5 с');
      assert.notEqual(code, 0);
      assert.ok(run.stderr.includes(name), run.stderr);
      for (const secret of Object.values(VARS)) assert.ok(!run.stderr.includes(secret), secret);
    });
  }
}

test('AC-31: сервер поднимается и отвечает', async (t) => {
  const port = await freePort();
  // Общие 5 с от запуска процесса до последнего ответа.
  const deadline = Date.now() + 5000;
  const run = start(t, { ...VARS, PORT: String(port) });
  await listening(run, port, deadline);
  const left = () => ({ signal: AbortSignal.timeout(Math.max(0, deadline - Date.now())) });

  const health = await fetchLocal(port, '/health', left());
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });

  const metadata = await (await fetchLocal(port, '/.well-known/oauth-protected-resource', left())).json();
  assert.equal(metadata.resource, 'https://mcp.test/mcp');
  assert.deepEqual(metadata.authorization_servers, ['https://supabase.test/auth/v1']);

  const denied = await fetchLocal(port, '/mcp', { method: 'POST', body: '{}', ...left() });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get('www-authenticate'),
    'Bearer resource_metadata="https://mcp.test/.well-known/oauth-protected-resource"');
});

test('AC-32: в stdout ровно две строки лога без секретов', async (t) => {
  const port = await freePort();
  const run = start(t, { ...VARS, PORT: String(port) });
  await listening(run, port);

  assert.equal((await fetchLocal(port, '/health')).status, 200);
  const denied = await fetchLocal(port, '/mcp', {
    method: 'POST',
    headers: { authorization: 'Bearer hdr.SECRET-TOKEN-7.sig', 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { note: 'BODY-MARKER-1' } }),
  });
  assert.equal(denied.status, 401);

  const lines = () => run.stdout.split('\n').filter((line) => line.trim() !== '');
  const deadline = Date.now() + 5000;
  while (lines().length < 2 && Date.now() < deadline) await sleep(50);
  await sleep(300);
  run.child.kill();
  await run.closed;

  assert.equal(lines().length, 2, run.stdout);
  const entries = lines().map((line) => JSON.parse(line));
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry).sort(), ['method', 'ms', 'status', 'time', 'tool']);
    assert.ok(!Number.isNaN(Date.parse(entry.time)));
  }
  assert.deepEqual(entries.map(({ method, tool, status }) => [method, tool, status]),
    [['GET /health', null, 200], ['POST /mcp', null, 401]]);
  for (const secret of ['SECRET-TOKEN-7', 'BODY-MARKER-1', 'sb_publishable_test']) {
    assert.ok(!(run.stdout + run.stderr).includes(secret), secret);
  }
});
