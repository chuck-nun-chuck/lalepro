// t8: чтение снимка и запись занятия через PostgREST. Сети нет, fetch подделан, данные синтетические.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, StoreError } from './store.mjs';

const ORIGIN = 'https://example.supabase.co';
const KEY = 'sb_publishable_TEST';
const TOKEN = 'tok.SECRET-123';

const LEARNING_URL = `${ORIGIN}/rest/v1/lp_learning?collection_id=eq.ES-CAFE-A1&select=catalog_version,settings,progress,revision`;
const CATALOG_URL = `${ORIGIN}/rest/v1/lp_collections?collection_id=eq.ES-CAFE-A1&version=eq.2&select=document`;
const RPC_URL = `${ORIGIN}/rest/v1/rpc/lp_commit_session`;

const SETTINGS = { revision: 3, timezone: 'Europe/Madrid', cards_per_session: 10 };
const PROGRESS = { revision: 7, states: {}, sessions: [], review_log: [] };
const DOCUMENT = { collection_id: 'ES-CAFE-A1', version: 2, cards: [{ id: 'c1', es: 'café', ru: 'кофе' }] };
const ROW = { catalog_version: 2, settings: SETTINGS, progress: PROGRESS, revision: 7 };
const SESSION = {
  session_id: 'mcp-1',
  date: '2026-12-13',
  base_revision: 7,
  events: [{ card_id: 'c1', direction: 'es-ru', rating: 'known', pass: 1 }],
};
const PROGRESS_AFTER = { ...PROGRESS, revision: 8 };

const json = (body, status = 200) => () =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const text = (body, status = 200) => () => new Response(body, { status, headers: { 'content-type': 'text/html' } });
const empty = (status) => () => new Response(null, { status });
const rejects = (error) => () => Promise.reject(error);

// replies[i] отвечает на i-й вызов fetch.
// Параметры и заголовки копируются в момент вызова: что модуль делает с ними потом, тест не задаёт.
function setup(...replies) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init: { ...init, headers: new Headers(init.headers) } });
    const reply = replies[calls.length - 1];
    if (!reply) throw new Error('unexpected fetch call');
    return reply(init);
  };
  return { store: createStore({ origin: ORIGIN, publishableKey: KEY, fetch }), calls };
}

const load = (store) => store.loadSnapshot(TOKEN);
const commit = (store) => store.commit(TOKEN, { catalogVersion: 2, settingsRevision: 3, session: SESSION, cap: 10 });
const OPERATIONS = { loadSnapshot: load, commit };

// AC-17 проверяется на каждой ошибке.
function checkStoreError(err, code, label) {
  assert.ok(err instanceof StoreError, `${label}: не StoreError: ${err}`);
  assert.ok(err instanceof Error, label);
  assert.equal(err.code, code, label);
  assert.equal(typeof err.message, 'string', label);
  assert.notEqual(err.message, '', label);
  assert.ok(!err.message.includes(TOKEN), `${label}: токен в message`);
  assert.ok(!String(err).includes(TOKEN), `${label}: токен в String(err)`);
}

async function fails(operation, reply, code, label) {
  const { store } = setup(reply);
  await assert.rejects(operation(store), (err) => {
    checkStoreError(err, code, label);
    return true;
  }, label);
}

function checkRequestOptions(init) {
  const headers = new Headers(init.headers);
  assert.equal(headers.get('apikey'), KEY);
  assert.equal(headers.get('authorization'), `Bearer ${TOKEN}`);
  for (const [name, value] of headers) {
    if (name !== 'authorization') assert.ok(!value.includes(TOKEN), `токен в заголовке ${name}`);
  }
  assert.equal(init.cache, 'no-store');
  assert.equal(init.redirect, 'error');
  assert.ok(init.signal instanceof AbortSignal, 'init.signal не AbortSignal');
}

test('AC-1 loadSnapshot: два запроса по точным URL', async () => {
  const { store, calls } = setup(json([ROW]), json([{ document: DOCUMENT }]));
  await load(store);
  assert.deepEqual(calls.map((c) => c.url), [LEARNING_URL, CATALOG_URL]);
});

test('AC-2 loadSnapshot: GET, заголовки, cache, redirect, signal; токен только в authorization', async () => {
  const { store, calls } = setup(json([ROW]), json([{ document: DOCUMENT }]));
  await load(store);
  assert.equal(calls.length, 2);
  for (const { url, init } of calls) {
    assert.ok(init.method === undefined || init.method === 'GET', `метод ${init.method}`);
    checkRequestOptions(init);
    assert.ok(!url.includes(TOKEN), 'токен в URL');
  }
});

test('AC-3 loadSnapshot: возвращает снимок, cards — весь document', async () => {
  const { store } = setup(json([ROW]), json([{ document: DOCUMENT }]));
  assert.deepEqual(await load(store), {
    catalogVersion: 2,
    settings: SETTINGS,
    progress: PROGRESS,
    revision: 7,
    cards: DOCUMENT,
  });
});

test('AC-4 loadSnapshot: пустой lp_learning -> NO_PROFILE без второго запроса', async () => {
  const { store, calls } = setup(json([]), json([{ document: DOCUMENT }]));
  await assert.rejects(load(store), (err) => {
    checkStoreError(err, 'NO_PROFILE', 'AC-4');
    return true;
  });
  assert.equal(calls.length, 1);
});

test('AC-5 loadSnapshot: нет каталога нужной версии -> CATALOG_NOT_FOUND', async () => {
  const { store } = setup(json([ROW]), json([]));
  await assert.rejects(load(store), (err) => {
    checkStoreError(err, 'CATALOG_NOT_FOUND', 'AC-5');
    return true;
  });
});

test('AC-6 commit: один POST на RPC с точным телом и заголовками', async () => {
  const { store, calls } = setup(json({ status: 'applied', progress: PROGRESS_AFTER }));
  await commit(store);
  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url, RPC_URL);
  assert.equal(init.method, 'POST');
  assert.deepEqual(JSON.parse(init.body), {
    p_collection: 'ES-CAFE-A1',
    p_catalog_version: 2,
    p_settings_revision: 3,
    p_session: SESSION,
    p_cap: 10,
  });
  checkRequestOptions(init);
  assert.equal(new Headers(init.headers).get('content-type'), 'application/json');
});

test('AC-7 commit: без cap или с cap: undefined в теле p_cap: null', async () => {
  const args = { catalogVersion: 2, settingsRevision: 3, session: SESSION };
  for (const variant of [args, { ...args, cap: undefined }]) {
    const { store, calls } = setup(json({ status: 'applied', progress: PROGRESS_AFTER }));
    await store.commit(TOKEN, variant);
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      p_collection: 'ES-CAFE-A1',
      p_catalog_version: 2,
      p_settings_revision: 3,
      p_session: SESSION,
      p_cap: null,
    });
  }
});

test('AC-8 commit: возвращает тело ответа RPC', async () => {
  // Повтор того же занятия на том же store: каждый вызов отдаёт свой ответ RPC.
  const { store } = setup(
    json({ status: 'applied', progress: PROGRESS_AFTER }),
    json({ status: 'already_applied', progress: PROGRESS_AFTER }),
  );
  assert.deepEqual(await commit(store), { status: 'applied', progress: PROGRESS_AFTER });
  assert.deepEqual(await commit(store), { status: 'already_applied', progress: PROGRESS_AFTER });
});

const KNOWN_ERRORS = [
  [403, '42501', 'PILOT_ACCESS_DENIED'],
  [409, '40001', 'STALE_REVISION'],
  [409, '40001', 'SNAPSHOT_CONFLICT'],
  [409, '23505', 'SESSION_ID_CONFLICT'],
  [400, 'P0001', 'LOAD_EXCEEDED'],
  [400, 'P0001', 'INVALID_EVENT'],
];

for (const [name, operation] of Object.entries(OPERATIONS)) {
  test(`AC-9 ${name}: код из message ответа не 2xx`, async () => {
    for (const [status, code, message] of KNOWN_ERRORS) {
      await fails(operation, json({ code, message }, status), message, `${status} ${message}`);
    }
  });

  test(`AC-10 ${name}: код из message важнее статуса 5xx`, async () => {
    await fails(operation, json({ code: '40001', message: 'STALE_REVISION' }, 500), 'STALE_REVISION', '500');
  });

  test(`AC-12 ${name}: 401 и 403 без кода -> AUTH_REQUIRED`, async () => {
    await fails(operation, json({ code: 'PGRST301', message: 'JWT expired' }, 401), 'AUTH_REQUIRED', '401 JWT expired');
    await fails(operation, empty(401), 'AUTH_REQUIRED', '401 без тела');
    await fails(
      operation,
      json({ code: '42501', message: 'permission denied for table lp_learning' }, 403),
      'AUTH_REQUIRED',
      '403 permission denied',
    );
  });

  test(`AC-13 ${name}: сбой сети и 5xx -> UPSTREAM_UNAVAILABLE`, async () => {
    await fails(operation, rejects(new TypeError('fetch failed')), 'UPSTREAM_UNAVAILABLE', 'fetch failed');
    await fails(operation, text('<html>Internal Server Error</html>', 500), 'UPSTREAM_UNAVAILABLE', '500 не JSON');
    await fails(operation, empty(502), 'UPSTREAM_UNAVAILABLE', '502');
    await fails(operation, empty(503), 'UPSTREAM_UNAVAILABLE', '503');
  });
}

test('AC-11 commit: остальные коды commit_session', async () => {
  const codes = [
    'INVALID_SESSION',
    'INVALID_SESSION_ID',
    'INVALID_DATE',
    'INVALID_REVISION',
    'INVALID_EVENTS',
    'INVALID_CAP',
    'LEARNING_NOT_FOUND',
    'FUTURE_REVIEW_DATE',
    'DUPLICATE_FIRST_PASS',
    'OUT_OF_ORDER_REVIEW',
    'INVALID_REMEDIAL',
  ];
  for (const message of codes) {
    await fails(commit, json({ code: 'P0001', message }, 400), message, message);
  }
});

// setImmediate не подменён: даём отработать промисам и потокам.
async function flush() {
  for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

const abortError = () => new DOMException('This operation was aborted', 'AbortError');

const HANGS = {
  'зависли заголовки': (init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(abortError()));
    }),
  'зависло тело': (init) => {
    const stream = new ReadableStream({
      start(controller) {
        init.signal.addEventListener('abort', () => controller.error(abortError()));
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } });
  },
};

for (const [name, operation] of Object.entries(OPERATIONS)) {
  for (const [hang, reply] of Object.entries(HANGS)) {
    test(`AC-14 ${name}: ${hang} -> UPSTREAM_UNAVAILABLE ровно через 15 с`, async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const { store, calls } = setup(reply);
      let settled = false;
      let error;
      operation(store).then(
        () => { settled = true; },
        (err) => { settled = true; error = err; },
      );
      await flush();
      t.mock.timers.tick(14999);
      await flush();
      assert.equal(settled, false, `решено раньше 15 с: ${error}`);
      t.mock.timers.tick(1);
      await flush();
      assert.equal(settled, true, 'не решено через 15 с');
      checkStoreError(error, 'UPSTREAM_UNAVAILABLE', hang);
      assert.equal(calls[0].init.signal.aborted, true);
    });
  }
}

const UNKNOWN_ERRORS = [
  [404, { code: 'PGRST202', message: 'Could not find the function public.lp_commit_session' }],
  [400, { code: '22P02', message: 'invalid input syntax for type integer' }],
];

test('AC-15 commit: 400/404 с message не из списка -> UPSTREAM_ERROR', async () => {
  for (const [status, body] of UNKNOWN_ERRORS) {
    await fails(commit, json(body, status), 'UPSTREAM_ERROR', `${status} ${body.code}`);
  }
});

test('AC-16 commit: ответ 2xx неверной формы -> UPSTREAM_UNAVAILABLE', async () => {
  const replies = {
    'не JSON': text('<html>ok</html>'),
    'чужой status': json({ status: 'queued', progress: PROGRESS }),
    'без status': json({ progress: PROGRESS }),
    null: json(null),
  };
  for (const [label, reply] of Object.entries(replies)) {
    await fails(commit, reply, 'UPSTREAM_UNAVAILABLE', label);
  }
});

test('AC-16 loadSnapshot: первый ответ неверной формы -> UPSTREAM_UNAVAILABLE', async () => {
  const replies = {
    объект: json(ROW),
    null: json(null),
    'не JSON': text('<html>ok</html>'),
    'две строки': json([ROW, ROW]),
  };
  for (const [label, reply] of Object.entries(replies)) {
    const { store } = setup(reply, json([{ document: DOCUMENT }]));
    await assert.rejects(load(store), (err) => {
      checkStoreError(err, 'UPSTREAM_UNAVAILABLE', label);
      return true;
    }, label);
  }
});

test('AC-16 loadSnapshot: второй ответ не массив -> UPSTREAM_UNAVAILABLE', async () => {
  const replies = {
    объект: json({ document: DOCUMENT }),
    null: json(null),
    'не JSON': text('<html>ok</html>'),
  };
  for (const [label, reply] of Object.entries(replies)) {
    const { store } = setup(json([ROW]), reply);
    await assert.rejects(load(store), (err) => {
      checkStoreError(err, 'UPSTREAM_UNAVAILABLE', label);
      return true;
    }, label);
  }
});

for (const [name, operation] of Object.entries(OPERATIONS)) {
  test(`AC-17 ${name}: токен в исключении fetch не попадает в ошибку`, async () => {
    const hostile = new Error(`request with Bearer ${TOKEN} failed`);
    await fails(operation, rejects(hostile), 'UPSTREAM_UNAVAILABLE', 'исключение с токеном');
  });

  test(`AC-17 ${name}: токен в message ответа 401 не попадает в ошибку`, async () => {
    const reply = json({ code: 'PGRST301', message: `bad token ${TOKEN}` }, 401);
    await fails(operation, reply, 'AUTH_REQUIRED', '401 с токеном');
  });
}
