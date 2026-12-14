// Приёмка t10 (.pipeline/t10/spec.md): HTTP-слой MCP без сети, с поддельными verifier и tools.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { ToolError } from './tools.mjs';

const PUB = 'https://mcp.test';
const ISS = 'https://issuer.test/auth/v1';
const URI = 'ui://lalepro/session.html';
const MIME = 'text/html;profile=mcp-app';
const TOKEN = 'hdr.SECRET-TOKEN-7.sig';
const SUB = '0f3c9a51-SUB-SECRET';
const WIDGET = '<!doctype html><p>WIDGET-STUB</p>';
const CHALLENGE = 'Bearer resource_metadata="https://mcp.test/.well-known/oauth-protected-resource"';
const INTERNAL_TEXT = 'Внутренняя ошибка сервера, попробуйте позже.';
const STALE_TEXT = 'Прогресс изменился, начните новое занятие.';
const LIMIT = 262144;
const TOOLS = { start_session: 'startSession', finish_session: 'finishSession', get_learning_report: 'learningReport' };

async function setup(behaviour = {}, log) {
  const server = await import('./server.mjs');
  const logged = [];
  const verifyCalls = [];
  const widgetCalls = [];
  const calls = { startSession: [], finishSession: [], learningReport: [] };
  const verifier = {
    async verify(header) {
      verifyCalls.push(header);
      return header === 'Bearer ' + TOKEN ? { sub: SUB, clientId: 'client-1' } : null;
    },
  };
  const tools = Object.fromEntries(Object.keys(calls).map((name) => [name, async (token, args) => {
    calls[name].push([token, args]);
    if (behaviour[name]) return behaviour[name]();
    return { structuredContent: { tool: name }, text: 'TEXT-' + name };
  }]));
  const readWidget = () => {
    widgetCalls.push(true);
    return WIDGET;
  };
  const H = server.createHandler({
    publicUrl: PUB, issuer: ISS, verifier, tools, readWidget,
    log: log ? (entry) => log(entry, server) : (...args) => logged.push(args),
  });
  return { H, server, logged, verifyCalls, widgetCalls, calls };
}

const rpc = (body, { auth = true, raw, authorization } = {}) => new Request(PUB + '/mcp', {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    ...(authorization ? { authorization } : auth ? { authorization: 'Bearer ' + TOKEN } : {}),
  },
  body: raw ?? JSON.stringify(body),
});
const get = (path, method = 'GET', headers = {}) => new Request(PUB + path, { method, headers });
const msg = (method, params, id = 1) => ({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
const call = (name, args) => msg('tools/call', args === undefined ? { name } : { name, arguments: args });
const note = (method, params) => ({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) });
const finishArgs = (sessionId = 's') => ({ session: { session_id: sessionId }, events: [] });

function sized(bytes, message = call('start_session', { cap: 5 })) {
  const base = JSON.stringify(message);
  const raw = base + ' '.repeat(bytes - Buffer.byteLength(base));
  assert.equal(Buffer.byteLength(raw), bytes);
  return raw;
}

async function answer(H, request, id = 1) {
  const response = await H(request);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.jsonrpc, '2.0');
  assert.equal(body.id, id);
  assert.notEqual('result' in body, 'error' in body, 'нужен ровно один из result и error');
  if ('error' in body) assert.equal(typeof body.error.message, 'string');
  return body;
}

function assertNoToolCalls({ calls }) {
  assert.deepEqual(calls, { startSession: [], finishSession: [], learningReport: [] });
}

async function silenced(run) {
  await new Promise((resolve) => setImmediate(resolve));
  const output = [];
  const saved = [];
  const patch = (target, key, replacement) => {
    saved.push([target, key, target[key]]);
    target[key] = replacement;
  };
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) {
    patch(console, name, (...args) => output.push(['console.' + name, args]));
  }
  for (const name of ['stdout', 'stderr']) {
    const original = process[name].write;
    patch(process[name], 'write', function write(chunk, ...rest) {
      // Служебные кадры node:test в stdout начинаются с заголовка сериализации V8 (FF 0F),
      // пропускаем только их: байт FF не встречается в тексте UTF-8.
      if (name === 'stdout' && typeof chunk !== 'string' && chunk[0] === 0xff && chunk[1] === 0x0f) {
        return original.call(this, chunk, ...rest);
      }
      output.push([name, String(chunk)]);
      return true;
    });
  }
  try {
    await run();
  } finally {
    for (const [target, key, value] of saved) target[key] = value;
  }
  return output;
}

function parseLine(line) {
  assert.equal(typeof line, 'string');
  assert.doesNotMatch(line, /[\r\n]/);
  const entry = JSON.parse(line);
  assert.deepEqual(Object.keys(entry).sort(), ['method', 'ms', 'status', 'time', 'tool']);
  assert.equal(typeof entry.time, 'string');
  assert.ok(!Number.isNaN(Date.parse(entry.time)));
  return entry;
}

test('AC-1: GET /health отвечает без токена и зависимостей', async () => {
  const h = await setup();
  const response = await h.H(get('/health'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(h.verifyCalls.length, 0);
  assert.equal(h.widgetCalls.length, 0);
  assertNoToolCalls(h);
});

test('AC-2: метаданные защищённого ресурса по обоим путям', async () => {
  const h = await setup();
  for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
    const response = await h.H(get(path));
    assert.equal(response.status, 200, path);
    assert.deepEqual(await response.json(), {
      resource: 'https://mcp.test/mcp',
      authorization_servers: ['https://issuer.test/auth/v1'],
      scopes_supported: ['openid'],
      bearer_methods_supported: ['header'],
    }, path);
  }
  assert.equal(h.verifyCalls.length, 0);
});

test('AC-3: 405 для не-POST /mcp и 404 для прочих путей без проверки токена', async () => {
  const h = await setup();
  for (const headers of [{}, { authorization: 'Bearer ' + TOKEN }]) {
    for (const method of ['GET', 'DELETE']) {
      const response = await h.H(get('/mcp', method, headers));
      assert.equal(response.status, 405, method);
      assert.equal(response.headers.get('allow'), 'POST', method);
    }
    assert.equal((await h.H(get('/nope', 'GET', headers))).status, 404);
    assert.equal((await h.H(get('/health', 'POST', headers))).status, 404);
  }
  assert.equal(h.verifyCalls.length, 0);
  assert.equal(h.widgetCalls.length, 0);
  assertNoToolCalls(h);
});

test('AC-4: без валидного токена любой POST /mcp получает 401', async () => {
  const h = await setup();
  const bodies = [
    msg('initialize', { protocolVersion: '2025-11-25' }),
    msg('tools/list'),
    call('start_session', { cap: 5 }),
    msg('resources/read', { uri: URI }),
    note('notifications/initialized'),
  ];
  for (const body of bodies) {
    for (const options of [{ auth: false }, { authorization: 'Bearer other.token.x' }, { authorization: 'Basic dXNlcjpwYXNz' }]) {
      const response = await h.H(rpc(body, options));
      const label = `${body.method} ${options.authorization ?? 'без Authorization'}`;
      assert.equal(response.status, 401, label);
      assert.equal(response.headers.get('www-authenticate'), CHALLENGE, label);
    }
  }
  assert.equal(h.widgetCalls.length, 0);
  assertNoToolCalls(h);
});

test('AC-5: токен проверяется один раз и уходит в инструмент без префикса Bearer', async () => {
  const h = await setup();
  await answer(h.H, rpc(call('start_session', { cap: 5 })));
  assert.deepEqual(h.verifyCalls, ['Bearer ' + TOKEN]);
  assert.deepEqual(h.calls.startSession, [[TOKEN, { cap: 5 }]]);
});

test('AC-6: без токена тело не читается', async () => {
  const h = await setup();
  const forbidden = new Set(['body', 'text', 'json', 'arrayBuffer', 'blob', 'bytes', 'formData', 'clone']);
  for (const raw of ['x'.repeat(300000), '{']) {
    const original = rpc(null, { auth: false, raw });
    const touched = [];
    const guarded = new Proxy(original, {
      get(target, property) {
        if (forbidden.has(property)) {
          touched.push(property);
          throw new Error('тело читается до проверки токена');
        }
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const response = await h.H(guarded);
    assert.equal(response.status, 401);
    assert.deepEqual(touched, []);
    assert.equal(original.bodyUsed, false);
  }
});

test('AC-7: initialize возвращает запрошенную поддерживаемую версию', async () => {
  const h = await setup();
  for (const protocolVersion of ['2025-03-26', '2025-06-18', '2025-11-25']) {
    const { result } = await answer(h.H, rpc(msg('initialize', { protocolVersion }, 3)), 3);
    assert.equal(result.protocolVersion, protocolVersion);
    assert.deepEqual(result.capabilities, { tools: {}, resources: {} });
    assert.equal(result.serverInfo.name, 'lalepro-mcp');
    assert.equal(typeof result.serverInfo.version, 'string');
    assert.ok(result.serverInfo.version.length > 0);
  }
});

test('AC-8: неизвестная версия и initialize без params дают 2025-11-25', async () => {
  const h = await setup();
  for (const params of [{ protocolVersion: '2099-01-01' }, undefined]) {
    const { result } = await answer(h.H, rpc(msg('initialize', params)));
    assert.equal(result.protocolVersion, '2025-11-25');
  }
});

test('AC-9: ping', async () => {
  const h = await setup();
  const { result } = await answer(h.H, rpc(msg('ping', undefined, 'p1')), 'p1');
  assert.deepEqual(result, {});
});

test('AC-10: уведомления получают 202 с пустым телом', async () => {
  const h = await setup();
  for (const body of [note('notifications/initialized'), note('notifications/cancelled', { requestId: 1 })]) {
    const response = await h.H(rpc(body));
    assert.equal(response.status, 202, body.method);
    assert.equal(await response.text(), '', body.method);
  }
  assert.equal(h.widgetCalls.length, 0);
  assertNoToolCalls(h);
});

test('AC-11: ошибки разбора и неверные запросы', async () => {
  const h = await setup();
  const cases = [
    ['{', -32700],
    [JSON.stringify([msg('ping')]), -32600],
    [JSON.stringify({ id: 1, method: 'ping' }), -32600],
    [JSON.stringify({ jsonrpc: '2.0', id: {}, method: 'ping' }), -32600],
    [JSON.stringify({ jsonrpc: '2.0', id: 1 }), -32600],
  ];
  for (const [raw, code] of cases) {
    const body = await answer(h.H, rpc(null, { raw }), null);
    assert.equal(body.error.code, code, raw);
  }
  assertNoToolCalls(h);
});

test('AC-12: неподдерживаемый метод', async () => {
  const h = await setup();
  const { error } = await answer(h.H, rpc(msg('prompts/list', undefined, 7)), 7);
  assert.equal(error.code, -32601);
});

test('AC-13: тело ровно 262 144 байт принимается', async () => {
  const h = await setup();
  const { result } = await answer(h.H, rpc(null, { raw: sized(LIMIT) }));
  assert.ok(result);
  assert.equal(h.calls.startSession.length, 1);
});

test('AC-14: тело больше 262 144 байт получает 413', async () => {
  const h = await setup();
  const cyrillic = JSON.stringify(call('start_session', { cap: 5, note: 'ж'.repeat(140000) }));
  assert.ok(cyrillic.length < LIMIT && Buffer.byteLength(cyrillic) > LIMIT);
  for (const raw of [sized(LIMIT + 1), cyrillic]) {
    assert.equal((await h.H(rpc(null, { raw }))).status, 413);
  }
  assert.equal(h.widgetCalls.length, 0);
  assertNoToolCalls(h);
});

async function toolList() {
  const h = await setup();
  const { result } = await answer(h.H, rpc(msg('tools/list')));
  return Object.fromEntries(result.tools.map((tool) => [tool.name, tool]));
}

test('AC-15: tools/list отдаёт ровно три инструмента с описаниями', async () => {
  const h = await setup();
  const { result } = await answer(h.H, rpc(msg('tools/list')));
  assert.deepEqual(result.tools.map((tool) => tool.name).sort(), Object.keys(TOOLS).sort());
  for (const tool of result.tools) {
    assert.equal(typeof tool.description, 'string', tool.name);
    assert.ok(tool.description.trim().length > 0, tool.name);
  }
});

test('AC-16: start_session связан с виджетом', async () => {
  const { start_session: tool } = await toolList();
  assert.equal(tool._meta.ui.resourceUri, URI);
  assert.equal(tool._meta['openai/outputTemplate'], URI);
  assert.equal(tool.annotations.readOnlyHint, true);
});

test('AC-17: подсказки finish_session и get_learning_report', async () => {
  const tools = await toolList();
  assert.equal(tools.finish_session.annotations.readOnlyHint, false);
  assert.equal(tools.finish_session.annotations.idempotentHint, true);
  assert.equal(tools.get_learning_report.annotations.readOnlyHint, true);
  for (const tool of [tools.finish_session, tools.get_learning_report]) {
    assert.equal(tool._meta?.ui?.resourceUri, undefined, tool.name);
    assert.equal(tool._meta?.['openai/outputTemplate'], undefined, tool.name);
  }
});

test('AC-18: схемы входа инструментов', async () => {
  const tools = await toolList();
  for (const name of Object.keys(TOOLS)) {
    assert.equal(tools[name].inputSchema.type, 'object', name);
    assert.equal(tools[name].inputSchema.additionalProperties, false, name);
  }
  const start = tools.start_session.inputSchema;
  assert.deepEqual(Object.keys(start.properties), ['cap']);
  const { description, ...cap } = start.properties.cap;
  assert.deepEqual(cap, { type: 'integer', minimum: 5, maximum: 100 });
  assert.ok(!(start.required ?? []).includes('cap'));
  const finish = tools.finish_session.inputSchema;
  assert.deepEqual(Object.keys(finish.properties).sort(), ['events', 'session']);
  assert.deepEqual([...finish.required].sort(), ['events', 'session']);
  assert.equal(finish.properties.events.type, 'array');
  assert.deepEqual(Object.keys(tools.get_learning_report.inputSchema.properties ?? {}), []);
});

test('AC-19: tools/call вызывает нужный метод и оборачивает результат', async () => {
  for (const [name, args] of [['start_session', { cap: 5 }], ['finish_session', finishArgs()], ['get_learning_report', undefined]]) {
    const h = await setup();
    const method = TOOLS[name];
    const { result } = await answer(h.H, rpc(call(name, args)));
    assert.deepEqual(h.calls, {
      startSession: [], finishSession: [], learningReport: [], [method]: [[TOKEN, args ?? {}]],
    }, name);
    assert.deepEqual(result, {
      structuredContent: { tool: method },
      content: [{ type: 'text', text: 'TEXT-' + method }],
    }, name);
  }
});

test('AC-20: ToolError становится результатом isError', async () => {
  const h = await setup({ finishSession: () => { throw new ToolError('STALE_REVISION', STALE_TEXT); } });
  const body = await answer(h.H, rpc(call('finish_session', finishArgs())));
  assert.equal(body.error, undefined);
  assert.deepEqual(body.result, {
    isError: true,
    content: [{ type: 'text', text: 'STALE_REVISION: ' + STALE_TEXT }],
  });
});

test('AC-21: прочие исключения становятся INTERNAL без текста исключения', async () => {
  for (const failure of [new Error('boom-SECRET-9'), new TypeError('fetch failed')]) {
    const h = await setup({ learningReport: () => { throw failure; } });
    const response = await h.H(rpc(call('get_learning_report')));
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.ok(!text.includes(failure.message));
    assert.deepEqual(JSON.parse(text).result, {
      isError: true,
      content: [{ type: 'text', text: 'INTERNAL: ' + INTERNAL_TEXT }],
    });
  }
});

test('AC-22: неизвестное имя инструмента — -32602', async () => {
  const h = await setup();
  for (const params of [{ name: 'drop_tables' }, {}, { name: 5 }]) {
    const { error } = await answer(h.H, rpc(msg('tools/call', params)));
    assert.equal(error.code, -32602, JSON.stringify(params));
  }
  assertNoToolCalls(h);
});

test('AC-23: неверные arguments не доходят до инструмента', async () => {
  const h = await setup();
  for (const args of [null, [], 'x', 5]) {
    const { error } = await answer(h.H, rpc(call('start_session', args)));
    assert.equal(error.code, -32602, JSON.stringify(args));
  }
  for (const [name, args] of [['start_session', { cap: 5, owner: 'x' }], ['get_learning_report', { collection: 'X' }]]) {
    const { result } = await answer(h.H, rpc(call(name, args)));
    assert.equal(result.isError, true, name);
    assert.match(result.content[0].text, /^INVALID_ARGUMENTS: [\s\S]*[а-яё]/i, name);
  }
  assertNoToolCalls(h);
});

test('AC-24: ресурс виджета в resources/list и resources/read', async () => {
  const h = await setup();
  const list = await answer(h.H, rpc(msg('resources/list')));
  assert.equal(list.result.resources.length, 1);
  const [resource] = list.result.resources;
  assert.equal(resource.uri, URI);
  assert.equal(resource.mimeType, MIME);
  assert.equal(typeof resource.name, 'string');
  assert.ok(resource.name.length > 0);
  assert.equal(h.widgetCalls.length, 0);
  const read = await answer(h.H, rpc(msg('resources/read', { uri: URI })));
  assert.deepEqual(read.result.contents, [{ uri: URI, mimeType: MIME, text: WIDGET }]);
  assert.equal(h.widgetCalls.length, 1);
});

test('AC-25: чужой ресурс — -32002, без params — -32602', async () => {
  const h = await setup();
  const cases = [
    [{ uri: 'ui://lalepro/other.html' }, -32002],
    [{ uri: 'file:///etc/passwd' }, -32002],
    [undefined, -32602],
  ];
  for (const [params, code] of cases) {
    const { error } = await answer(h.H, rpc(msg('resources/read', params)));
    assert.equal(error.code, code, JSON.stringify(params));
  }
  assert.equal(h.widgetCalls.length, 0);
});

test('AC-26: заглушка readWidget — HTML без внешних ссылок', async () => {
  const { readWidget } = await import('./server.mjs');
  const html = readWidget();
  assert.equal(typeof html, 'string');
  assert.match(html, /^<!doctype html>/i);
  assert.doesNotMatch(html, /https?:\/\//i);
});

const logCases = [
  ['health', () => get('/health'), 'GET /health', null, 200],
  ['метаданные', () => get('/.well-known/oauth-protected-resource'), 'GET /.well-known/oauth-protected-resource', null, 200],
  ['метаданные /mcp', () => get('/.well-known/oauth-protected-resource/mcp'), 'GET /.well-known/oauth-protected-resource', null, 200],
  ['чужой путь', () => get('/nope'), 'GET other', null, 404],
  ['без токена', () => rpc(msg('tools/list'), { auth: false }), 'POST /mcp', null, 401],
  ['большое тело', () => rpc(null, { raw: sized(LIMIT + 1) }), 'POST /mcp', null, 413],
  ['tools/list', () => rpc(msg('tools/list')), 'tools/list', null, 200],
  ['start_session', () => rpc(call('start_session', { cap: 5 })), 'tools/call', 'start_session', 200],
  ['ToolError', () => rpc(call('finish_session', finishArgs())), 'tools/call', 'finish_session', 'STALE_REVISION',
    { finishSession: () => { throw new ToolError('STALE_REVISION', STALE_TEXT); } }],
  ['INTERNAL', () => rpc(call('get_learning_report')), 'tools/call', 'get_learning_report', 'INTERNAL',
    { learningReport: () => { throw new Error('boom-SECRET-9'); } }],
  ['неизвестный инструмент', () => rpc(call('drop_tables')), 'tools/call', null, -32602],
  ['уведомление', () => rpc(note('notifications/initialized')), 'notification', null, 202],
  ['неизвестный метод', () => rpc(msg('x/BODY-MARKER-3')), 'unknown', null, -32601],
  ['невалидный JSON', () => rpc(null, { raw: '{' }), 'POST /mcp', null, -32700],
];

for (const [label, request, method, tool, status, behaviour] of logCases) {
  test(`AC-27: запись лога — ${label}`, async () => {
    const h = await setup(behaviour);
    await h.H(request());
    assert.equal(h.logged.length, 1);
    const [entry] = h.logged[0];
    assert.deepEqual(Object.keys(entry).sort(), ['method', 'ms', 'status', 'tool']);
    assert.ok(Number.isFinite(entry.ms) && entry.ms >= 0);
    assert.deepEqual([entry.method, entry.tool, entry.status], [method, tool, status]);
  });
}

test('AC-28: в логе нет токена, sub и тел; другого вывода нет', async () => {
  const marked = { cap: 5, note: 'BODY-MARKER-1' };
  const ok = await setup();
  const failing = await setup({
    finishSession: () => { throw new ToolError('STALE_REVISION', STALE_TEXT); },
    learningReport: () => { throw new Error('boom-SECRET-9'); },
  });
  const offline = await setup({ learningReport: () => { throw new TypeError('fetch failed'); } });
  const cyrillic = call('start_session', { cap: 5, note: 'BODY-MARKER-1' + 'ж'.repeat(140000) });
  const requests = [
    get('/health'), get('/.well-known/oauth-protected-resource'), get('/mcp'), get('/nope/BODY-MARKER-1?q=BODY-MARKER-2'),
    get('/.well-known/oauth-protected-resource/mcp'), get('/mcp', 'DELETE'), get('/health', 'POST'), get('/nope'),
    ...[msg('initialize'), msg('tools/list'), msg('resources/read', { uri: URI }), note('notifications/initialized')]
      .flatMap((body) => [{ auth: false }, { authorization: 'Bearer other.token.x' }, { authorization: 'Basic dXNlcjpwYXNz' }]
        .map((options) => rpc(body, options))),
    rpc(null, { auth: false, raw: 'BODY-MARKER-1' + 'x'.repeat(300000) }),
    rpc(null, { auth: false, raw: '{BODY-MARKER-1' }),
    rpc(msg('initialize', { protocolVersion: '2025-03-26' })),
    rpc(msg('initialize')),
    rpc(note('notifications/initialized')),
    rpc(note('notifications/cancelled', { requestId: 'BODY-MARKER-1' })),
    rpc([msg('x/BODY-MARKER-3')]),
    rpc({ id: 1, method: 'x/BODY-MARKER-3' }),
    rpc({ jsonrpc: '2.0', id: { note: 'BODY-MARKER-1' }, method: 'ping' }),
    rpc({ jsonrpc: '2.0', id: 1, params: marked }),
    rpc(msg('prompts/list')),
    rpc(null, { raw: sized(LIMIT, call('start_session', marked)) }),
    rpc(cyrillic),
    rpc(call('finish_session', finishArgs())),
    rpc(call('drop_tables', marked)),
    rpc(msg('tools/call', { arguments: marked })),
    rpc(msg('tools/call', { name: 5, arguments: marked })),
    ...[null, ['BODY-MARKER-1'], 'BODY-MARKER-1', 5].map((args) => rpc(call('start_session', args))),
    rpc(call('start_session', { cap: 5, owner: 'BODY-MARKER-1' })),
    rpc(call('get_learning_report', { collection: 'BODY-MARKER-1' })),
    rpc(msg('resources/read', { uri: 'ui://lalepro/other.html' })),
    rpc(msg('resources/read', { uri: 'file:///etc/passwd' })),
    rpc(msg('resources/read')),
    rpc(call('start_session', marked), { auth: false }),
    rpc(call('start_session', marked), { authorization: 'Bearer other.token.x' }),
    rpc(msg('initialize', { protocolVersion: 'BODY-MARKER-1' })),
    rpc(msg('ping', undefined, 'BODY-MARKER-1')),
    rpc(msg('tools/list')),
    rpc(call('start_session', { cap: 5 })),
    rpc(call('start_session', marked)),
    rpc(call('finish_session', finishArgs('BODY-MARKER-2'))),
    rpc(call('get_learning_report')),
    rpc(call('BODY-MARKER-4', marked)),
    rpc(msg('x/BODY-MARKER-3')),
    rpc(note('x/BODY-MARKER-3', marked)),
    rpc(msg('resources/list')),
    rpc(msg('resources/read', { uri: URI })),
    rpc(msg('resources/read', { uri: 'ui://BODY-MARKER-1' })),
    rpc(null, { raw: '{"note":"BODY-MARKER-1"' }),
    rpc(null, { raw: sized(LIMIT + 1, call('start_session', marked)) }),
  ];
  const errorRequests = [
    rpc(call('finish_session', finishArgs('BODY-MARKER-2'))),
    rpc(call('get_learning_report')),
  ];
  const output = await silenced(async () => {
    for (const request of requests) await ok.H(request);
    for (const request of errorRequests) await failing.H(request);
    await offline.H(rpc(call('get_learning_report')));
  });
  assert.deepEqual(output, []);
  const logged = [...ok.logged, ...failing.logged, ...offline.logged];
  assert.equal(logged.length, requests.length + errorRequests.length + 1);
  const dump = JSON.stringify(logged);
  for (const secret of ['SECRET-TOKEN-7', SUB, 'SUB-SECRET', '0f3c9a51', 'BODY-MARKER', 'boom-SECRET-9', 'fetch failed']) {
    assert.ok(!dump.includes(secret), secret);
  }
});

test('AC-29: адреса не зашиты в исходники', () => {
  for (const file of ['server.mjs', 'main.mjs']) {
    const source = readFileSync(new URL('./' + file, import.meta.url), 'utf8');
    for (const host of ['lalepro-mcp.re-dish.com', 'dlnvoxuvsrhbpygixhsa']) {
      assert.ok(!source.includes(host), `${file}: ${host}`);
    }
  }
});

test('AC-33: logLine — одна строка JSON без вывода', async () => {
  const { logLine } = await import('./server.mjs');
  const entries = [
    { method: 'tools/call', tool: 'start_session', status: 200, ms: 3 },
    { method: 'POST /mcp', tool: null, status: 401, ms: 0 },
  ];
  const now = new Date('2026-12-08T10:11:12.345Z');
  const lines = [];
  const output = await silenced(() => {
    for (const entry of entries) lines.push(logLine(entry), logLine(entry, now));
  });
  assert.deepEqual(output, []);
  assert.equal(lines.length, 4);
  for (const [index, line] of lines.entries()) {
    const { time, ...rest } = parseLine(line);
    assert.deepEqual(rest, entries[Math.floor(index / 2)]);
    if (index % 2) assert.equal(time, '2026-12-08T10:11:12.345Z');
  }
});

test('AC-34: ровно одна безопасная строка лога на каждый запрос', async () => {
  const lines = [];
  const h = await setup({
    startSession: () => ({
      structuredContent: { cards: [{ card_id: 'CARD-ID-MARKER-5', front: 'CARD-TEXT-MARKER-6' }] },
      text: 'CARD-TEXT-MARKER-6',
    }),
  }, (entry, { logLine }) => lines.push(logLine(entry)));
  const requests = [
    get('/health'),
    get('/nope'),
    get('/mcp'),
    rpc(call('start_session', { note: 'BODY-MARKER-1' }), { auth: false }),
    rpc(null, { raw: sized(LIMIT + 1, call('start_session', { note: 'BODY-MARKER-1' })) }),
    rpc(note('notifications/initialized')),
    rpc(call('start_session', { cap: 5 })),
    rpc(call('finish_session', {
      session: { session_id: 'BODY-MARKER-2' },
      events: [{ card_id: 'CARD-ID-MARKER-5', grade: 'good' }],
    })),
  ];
  for (const request of requests) await h.H(request);
  assert.equal(lines.length, 8);
  assert.deepEqual(lines.map((line) => parseLine(line).status), [200, 404, 405, 401, 413, 202, 200, 200]);
  const dump = lines.join('\n');
  for (const secret of ['SECRET-TOKEN-7', '0f3c9a51', 'SUB-SECRET', 'CARD-ID-MARKER', 'CARD-TEXT-MARKER', 'BODY-MARKER']) {
    assert.ok(!dump.includes(secret), secret);
  }
});

test('раздел 3: ответы JSON — application/json и no-store', async () => {
  const h = await setup();
  const requests = [
    get('/health'), get('/.well-known/oauth-protected-resource'),
    rpc(msg('ping')), rpc(msg('prompts/list')),
  ];
  for (const request of requests) {
    const response = await h.H(request);
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    assert.equal(type, 'application/json');
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});

// Приёмка t11 (.pipeline/t11/spec.md): настоящий виджет и _meta инструментов.
const SCHEMES = [{ type: 'oauth2', scopes: ['openid'] }];
const widgetFlow = () => readFileSync(new URL('./widget/flow.js', import.meta.url), 'utf8').trim();

test('t11 AC-14: readWidget — один HTML со встроенным flow.js и без внешних адресов', async () => {
  const { readWidget } = await import('./server.mjs');
  const flow = widgetFlow();
  const html = readWidget();
  assert.match(html, /^<!doctype html>/i);
  assert.ok(html.includes(flow), 'flow.js встроен целиком, без изменений');
  // Теги и атрибуты внутри HTML-комментариев не действуют. «<!--» внутри script или style — не комментарий.
  const parts = /<!--[\s\S]*?(?:-->|$)|<(script|style)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>[\s\S]*?(?:<\/\1\s*>|$)/gi;
  const live = html.replace(parts, (part) => (part.startsWith('<!--') ? '' : part));
  assert.doesNotMatch(live, /(?<![\w.$-])(?:src|href)\s*=\s*["']?(?:https?:|\/\/)/i);
  assert.doesNotMatch(html, /url\(\s*["']?(?:https?:|\/\/)/i);
  assert.doesNotMatch(html, /@import\s*["']?(?:https?:|\/\/)/i);
  for (const [, name, attributes] of html.matchAll(parts)) {
    if (name?.toLowerCase() !== 'script') continue;
    // Значения атрибутов убраны: «src=» внутри значения — не атрибут src.
    assert.doesNotMatch(attributes.replace(/"[^"]*"|'[^']*'/g, '""'), /[\s"'/]src\s*=/i);
  }
});

test('t11 AC-15: readWidget читает файлы относительно модуля, а не рабочей папки', async () => {
  const { readWidget } = await import('./server.mjs');
  const flow = widgetFlow();
  const cwd = process.cwd();
  try {
    process.chdir(fileURLToPath(new URL('..', import.meta.url)));
    const fromRoot = readWidget();
    process.chdir(tmpdir());
    // Свежий экземпляр модуля: результат, запомненный до смены папки, не скроет ошибку.
    const fresh = await import('./server.mjs?t11-cwd');
    const elsewhere = fresh.readWidget();
    assert.ok(elsewhere.includes(flow), 'вне корня репозитория виджет тоже со встроенным flow.js');
    assert.equal(elsewhere, fromRoot);
  } finally {
    process.chdir(cwd);
  }
});

test('t11 AC-16: resources/read отдаёт настоящий виджет', async () => {
  const h = await setup();
  const { server } = h;
  const H = server.createHandler({
    publicUrl: PUB,
    issuer: ISS,
    verifier: { verify: async () => ({ sub: SUB, clientId: 'client-1' }) },
    tools: {},
    readWidget: server.readWidget,
    log: () => {},
  });
  const { result } = await answer(H, rpc(msg('resources/read', { uri: URI })));
  assert.deepEqual(result.contents, [{ uri: URI, mimeType: MIME, text: server.readWidget() }]);
  assert.ok(result.contents[0].text.includes(widgetFlow()), 'в ресурсе настоящий виджет, а не заглушка');
});

test('t11 AC-17: finish_session доступен виджету', async () => {
  const { finish_session: tool } = await toolList();
  assert.deepEqual(tool._meta?.ui?.visibility, ['model', 'app']);
  assert.equal(tool._meta?.['openai/widgetAccessible'], true);
  assert.equal(tool._meta?.ui?.resourceUri, undefined);
  assert.equal(tool._meta?.['openai/outputTemplate'], undefined);
});

test('t11 AC-18: start_session разрешает вызовы из виджета', async () => {
  const { start_session: tool } = await toolList();
  assert.equal(tool._meta?.['openai/widgetAccessible'], true);
  assert.equal(tool._meta?.ui?.resourceUri, URI);
  assert.equal(tool._meta?.['openai/outputTemplate'], URI);
});

test('t11 AC-19: securitySchemes у всех трёх инструментов', async () => {
  const tools = await toolList();
  for (const name of Object.keys(TOOLS)) {
    assert.deepEqual(tools[name].securitySchemes, SCHEMES, name);
    assert.deepEqual(tools[name]._meta?.securitySchemes, SCHEMES, name);
  }
});
