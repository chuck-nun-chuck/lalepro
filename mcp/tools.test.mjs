// t9: инструменты start_session, finish_session, get_learning_report (.pipeline/t9/spec.md).
// Значения из движка принадлежат другому realm: перед сравнением они проходят через JSON.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEngine } from './engine-host.mjs';
import { StoreError } from './store.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const plain = (value) => JSON.parse(JSON.stringify(value));

const C = readJson('content/accepted/f4-v2/catalog_candidate_v2.json');
const S = readJson('settings.json');
const P = readJson('progress.example.json');
const E = loadEngine();

const TOKEN = 'tok.SECRET-123';
const ID = 'mcp-test-1';
const DAY = '2026-12-13';
const NOON = '2026-12-13T12:00:00Z';
const INTERNAL_TEXT = 'Внутренняя ошибка сервера, попробуйте позже.';
const CYRILLIC = /[а-яё]/i;

const event = (card, rating, pass) => ({
  card_id: card.card_id,
  direction: card.direction,
  rating,
  pass,
});
const apply = (sessionId, events) =>
  plain(E.apply(C, S, P, { session_id: sessionId, date: DAY, base_revision: 0, events }));

// План по умолчанию: по AC-2 это и есть карточки start_session.
const F = plain(E.plan(C, S, P, DAY, ID).first_pass);
const EV = [event(F[0], 'known', 1), event(F[1], 'unknown', 1), event(F[1], 'unknown', 2)];
const A = apply(ID, EV);
const B = apply('app-1', [EV[0]]);
const RATINGS = ['known', 'hard', 'unknown', 'unknown', 'known', 'hard'];
const Q = apply('s1', F.map((card, i) => event(card, RATINGS[i], 1)));

const COMMIT_CODES = [
  'PILOT_ACCESS_DENIED',
  'INVALID_SESSION',
  'INVALID_SESSION_ID',
  'INVALID_DATE',
  'INVALID_REVISION',
  'INVALID_EVENTS',
  'INVALID_CAP',
  'LEARNING_NOT_FOUND',
  'SESSION_ID_CONFLICT',
  'SNAPSHOT_CONFLICT',
  'STALE_REVISION',
  'FUTURE_REVIEW_DATE',
  'LOAD_EXCEEDED',
  'INVALID_EVENT',
  'DUPLICATE_FIRST_PASS',
  'OUT_OF_ORDER_REVIEW',
  'INVALID_REMEDIAL',
];
const STORE_CODES = [
  'AUTH_REQUIRED',
  'NO_PROFILE',
  'CATALOG_NOT_FOUND',
  'UPSTREAM_ERROR',
  'UPSTREAM_UNAVAILABLE',
  ...COMMIT_CODES,
];

// Подделанный store: поля snapshot, receipt, loadError, commitError меняет сам тест.
function fakeStore() {
  const store = {
    calls: { load: [], commit: [] },
    snapshot: { catalogVersion: 2, settings: S, progress: P, revision: P.revision, cards: C },
    receipt: { status: 'applied', progress: A },
    loadError: null,
    commitError: null,
    async loadSnapshot(token) {
      store.calls.load.push(token);
      if (store.loadError) throw store.loadError;
      return plain(store.snapshot);
    },
    async commit(token, args) {
      store.calls.commit.push([token, args]);
      if (store.commitError) throw store.commitError;
      return plain(store.receipt);
    },
  };
  return store;
}

async function setup({ at = NOON, engine = E } = {}) {
  const { createTools, ToolError } = await import('./tools.mjs');
  const store = fakeStore();
  const clock = { at };
  const T = createTools({ engine, store, now: () => new Date(clock.at), newId: () => ID });
  return { T, store, clock, createTools, ToolError };
}

// Старт занятия на текущем снимке; вызовы store после него обнуляются.
async function started(options, args = {}) {
  const ctx = await setup(options);
  const st = (await ctx.T.startSession(TOKEN, args)).structuredContent;
  ctx.store.calls.load.length = 0;
  ctx.store.calls.commit.length = 0;
  return { ...ctx, st, finish: (events = EV) => ctx.T.finishSession(TOKEN, { session: st.session, events }) };
}

async function toolError(ToolError, promise, code, label = code) {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof ToolError, `${label}: не ToolError, а ${err?.name}: ${err?.message}`);
    assert.equal(err.code, code, label);
    return err;
  }
  assert.fail(`${label}: ожидалось отклонение`);
}

const contains = (text, part) =>
  assert.ok(text.toLowerCase().includes(part), `нет «${part}» в: ${text}`);
const pairs = (list) => plain(list.map((x) => [x.card_id, x.direction]));
const catalogCard = (id) => C.cards.find((k) => k.id === id);

test('AC-1: start_session читает снимок один раз и отдаёт session, речь и правила', async () => {
  const { T, store } = await setup();
  const out = await T.startSession(TOKEN, {});
  const sc = out.structuredContent;

  assert.deepEqual(store.calls.load, [TOKEN]);
  assert.equal(store.calls.commit.length, 0);
  assert.deepEqual(plain(sc.session), {
    session_id: ID,
    date: DAY,
    base_revision: 0,
    catalog_version: 2,
    settings_revision: 0,
    cap: null,
  });
  assert.equal(sc.speech_locale, 'es-ES');
  assert.equal(sc.show_examples, true);
  assert.equal(typeof sc.rules, 'string');
  assert.ok(sc.rules.length > 0);
  assert.equal(typeof out.text, 'string');
  assert.ok(out.text.length > 0);
});

test('AC-2: карточки и счётчики совпадают с планом движка', async () => {
  const { T } = await setup();
  const sc = (await T.startSession(TOKEN, {})).structuredContent;
  const r = E.plan(C, S, P, DAY, ID);

  assert.equal(sc.cards.length, 6);
  assert.deepEqual(pairs(sc.cards), pairs(r.first_pass));
  assert.equal(sc.attempt_cap, r.attempt_cap);
  assert.equal(sc.attempt_cap, 20);
  assert.equal(sc.due_count, r.due_count);
  assert.equal(sc.due_count, 0);
  assert.equal(sc.new_count, r.new_count);
  assert.equal(sc.new_count, 6);
  sc.cards.forEach((x, i) => assert.equal(x.n, i + 1));
});

test('AC-3: es-ru — на лицевой стороне text, на обороте meaning, тип и примеры из каталога', async () => {
  const { T } = await setup();
  const sc = (await T.startSession(TOKEN, {})).structuredContent;

  assert.ok(sc.cards.length > 0);
  for (const x of sc.cards) {
    const k = catalogCard(x.card_id);
    assert.equal(x.direction, 'es-ru');
    assert.equal(x.front, k.text);
    assert.equal(x.back, k.meaning);
    assert.equal(x.type, k.type);
    assert.deepEqual(plain(x.examples), k.examples);
  }
});

test('AC-4: cap ограничивает план, cap = 100 принимается', async () => {
  const { T } = await setup();
  const small = (await T.startSession(TOKEN, { cap: 5 })).structuredContent;
  const r = E.plan(C, { ...S, cards_per_session: 5 }, P, DAY, ID);

  assert.equal(small.cards.length, 2);
  assert.deepEqual(pairs(small.cards), pairs(r.first_pass));
  assert.equal(small.attempt_cap, 5);
  assert.equal(small.session.cap, 5);

  const big = (await T.startSession(TOKEN, { cap: 100 })).structuredContent;
  assert.equal(big.session.cap, 100);
  assert.equal(big.attempt_cap, 100);
});

test('AC-5: неверный cap -> INVALID_ARGUMENTS без чтения снимка', async () => {
  const { T, store, ToolError } = await setup();
  for (const cap of [4, 101, 5.5, '10', null]) {
    const label = `cap = ${JSON.stringify(cap)}`;
    const err = await toolError(ToolError, T.startSession(TOKEN, { cap }), 'INVALID_ARGUMENTS', label);
    assert.match(err.message, CYRILLIC, label);
  }
  assert.equal(store.calls.load.length, 0);
});

test('AC-6: reverse без примеров — front по-русски, back по-испански, examples пуст', async () => {
  const { T, store } = await setup();
  store.snapshot.settings = { ...S, direction: 'reverse', show_examples: false };
  const sc = (await T.startSession(TOKEN, {})).structuredContent;

  assert.ok(sc.cards.length > 0);
  assert.equal(sc.show_examples, false);
  for (const x of sc.cards) {
    const k = catalogCard(x.card_id);
    assert.equal(x.direction, 'ru-es');
    assert.equal(x.front, k.meaning);
    assert.equal(x.back, k.text);
    assert.deepEqual(plain(x.examples), []);
  }
});

test('AC-7: пустой план — нет карточек, в тексте «карточек нет»', async () => {
  const { T, store } = await setup();
  store.snapshot.settings = { ...S, new_cards_percent: 0 };
  const out = await T.startSession(TOKEN, {});

  assert.deepEqual(plain(out.structuredContent.cards), []);
  assert.equal(out.structuredContent.new_count, 0);
  assert.equal(out.structuredContent.due_count, 0);
  contains(out.text, 'карточек нет');
});

test('AC-8: дата занятия — сегодня в часовом поясе из настроек', async () => {
  const { T, store } = await setup({ at: '2026-12-13T23:30:00Z' });
  const madrid = (await T.startSession(TOKEN, {})).structuredContent;
  assert.equal(madrid.session.date, '2026-12-14');

  store.snapshot.settings = { ...S, timezone: 'UTC' };
  const utc = (await T.startSession(TOKEN, {})).structuredContent;
  assert.equal(utc.session.date, '2026-12-13');
});

test('AC-9: newId по умолчанию — mcp- и UUID', async () => {
  const { createTools } = await setup();
  const T = createTools({ engine: E, store: fakeStore() });
  const sc = (await T.startSession(TOKEN, {})).structuredContent;
  assert.match(
    sc.session.session_id,
    /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  );
});

test('AC-10: text содержит session в JSON и все карточки', async () => {
  const { T } = await setup();
  const { structuredContent: sc, text } = await T.startSession(TOKEN, {});

  assert.equal(sc.cards.length, 6);
  assert.ok(text.includes(JSON.stringify(sc.session)), text);
  for (const x of sc.cards) {
    for (const part of [x.card_id, x.direction, x.front, x.back]) {
      assert.ok(text.includes(part), `нет «${part}» в text`);
    }
  }
});

test('AC-11: finish_session проверяет и записывает занятие', async () => {
  const { store, st, finish } = await started();
  const out = await finish();

  assert.deepEqual(store.calls.load, [TOKEN]);
  assert.equal(store.calls.commit.length, 1);
  const [token, args] = store.calls.commit[0];
  assert.equal(token, TOKEN);
  assert.deepEqual(plain(args), {
    catalogVersion: 2,
    settingsRevision: 0,
    session: { session_id: ID, date: DAY, base_revision: 0, events: EV },
    cap: null,
  });
  assert.equal(st.session.cap, null);
  assert.equal(out.structuredContent.status, 'committed');
  assert.deepEqual(plain(out.structuredContent.first_pass_counts), { known: 1, hard: 0, unknown: 1 });
  assert.equal(typeof out.text, 'string');
  assert.ok(out.text.length > 0);
});

test('AC-12: due_tomorrow и due_week считаются по прогрессу из ответа RPC', async () => {
  const { store, finish } = await started();
  const states = {
    'x1:es-ru': { due: '2026-12-10' },
    'x2:es-ru': { due: '2026-12-14' },
    'x3:ru-es': { due: '2026-12-20' },
    'x4:es-ru': { due: '2026-12-21' },
  };
  store.receipt = { status: 'applied', progress: { ...A, states } };
  const sc = (await finish()).structuredContent;

  assert.equal(sc.due_tomorrow, 2);
  assert.equal(sc.due_week, 3);
});

test('AC-13: смена дня — занятие пишется и считается датой старта', async () => {
  const { store, clock, st, finish } = await started({ at: '2026-12-13T22:59:00Z' });
  const states = { 'x1:es-ru': { due: '2026-12-15' }, 'x2:es-ru': { due: '2026-12-21' } };
  store.receipt = { status: 'applied', progress: { ...A, states } };
  clock.at = '2026-12-13T23:05:00Z';
  const sc = (await finish()).structuredContent;

  assert.equal(st.session.date, '2026-12-13');
  assert.equal(store.calls.commit.length, 1);
  assert.equal(store.calls.commit[0][1].session.date, '2026-12-13');
  assert.equal(sc.due_tomorrow, 0);
  assert.equal(sc.due_week, 1);
});

test('AC-14: ответ already_applied передаётся в status', async () => {
  const { store, finish } = await started();
  store.receipt = { status: 'already_applied', progress: A };
  const sc = (await finish()).structuredContent;

  assert.equal(sc.status, 'already_applied');
  assert.deepEqual(plain(sc.first_pass_counts), { known: 1, hard: 0, unknown: 1 });
});

test('AC-15: повторная отправка записанного занятия доходит до RPC', async () => {
  const { store, finish } = await started();
  store.snapshot.progress = A;
  store.snapshot.revision = 1;
  store.receipt = { status: 'already_applied', progress: A };
  const sc = (await finish()).structuredContent;

  assert.equal(store.calls.commit.length, 1);
  assert.equal(sc.status, 'already_applied');
});

test('AC-16: STALE_REVISION из commit — начните новое занятие', async () => {
  const { store, finish, ToolError } = await started();
  store.commitError = new StoreError('STALE_REVISION');
  const err = await toolError(ToolError, finish(), 'STALE_REVISION');
  contains(err.message, 'начните новое занятие');
});

test('AC-17: приложение записало своё занятие — STALE_REVISION без RPC', async () => {
  const { store, finish, ToolError } = await started();
  store.snapshot.progress = B;
  store.snapshot.revision = 1;
  const err = await toolError(ToolError, finish(), 'STALE_REVISION');

  contains(err.message, 'начните новое занятие');
  assert.equal(store.calls.commit.length, 0);
});

test('AC-18: смена настроек или каталога после старта -> SNAPSHOT_CONFLICT', async () => {
  const changes = {
    'новая ревизия настроек': (snapshot) => {
      snapshot.settings = { ...S, revision: 1 };
    },
    'новая версия каталога': (snapshot) => {
      snapshot.catalogVersion = 3;
    },
  };
  for (const [label, change] of Object.entries(changes)) {
    const { store, finish, ToolError } = await started();
    change(store.snapshot);
    const err = await toolError(ToolError, finish(), 'SNAPSHOT_CONFLICT', label);
    contains(err.message, 'настройк');
    assert.equal(store.calls.commit.length, 0, label);
  }

  const { store, finish, ToolError } = await started();
  store.commitError = new StoreError('SNAPSHOT_CONFLICT');
  const err = await toolError(ToolError, finish(), 'SNAPSHOT_CONFLICT');
  contains(err.message, 'настройк');
});

test('AC-19: карточка вне плана -> INVALID_EVENTS с текстом движка', async () => {
  const { store, st, finish, ToolError } = await started();
  const planned = new Set(st.cards.map((x) => x.card_id));
  const outside = C.cards.find((k) => !planned.has(k.id)).id;
  const events = [...EV, { card_id: outside, direction: 'es-ru', rating: 'known', pass: 1 }];
  const err = await toolError(ToolError, finish(events), 'INVALID_EVENTS');

  assert.ok(err.message.includes('Invalid event'), err.message);
  assert.equal(store.calls.commit.length, 0);
});

test('AC-20: занятие проверяется с тем же cap, что и план', async () => {
  const { store, st, finish, ToolError } = await started({}, { cap: 5 });
  assert.equal(st.cards.length, 2);

  await toolError(ToolError, finish([event(F[2], 'known', 1)]), 'INVALID_EVENTS');
  assert.equal(store.calls.commit.length, 0);

  await finish([event(st.cards[0], 'known', 1), event(st.cards[1], 'hard', 1)]);
  assert.equal(store.calls.commit.length, 1);
  assert.equal(store.calls.commit[0][1].cap, 5);
});

test('AC-21: неверная форма аргументов -> INVALID_ARGUMENTS без обращения к store', async () => {
  const { T, store, st, ToolError } = await started();
  const session = plain(st.session);
  const cases = [
    ['без session', { events: EV }],
    ...[null, 'session', 7].map((s) => [`session = ${JSON.stringify(s)}`, { session: s, events: EV }]),
  ];
  const withSession = (label, s) => cases.push([label, { session: s, events: EV }]);

  for (const key of Object.keys(session)) {
    const rest = { ...session };
    delete rest[key];
    withSession(`нет ключа ${key}`, rest);
  }
  const bad = {
    session_id: ['', 5],
    date: ['13.12.2026', '2026-12-13T00:00', 20261213],
    base_revision: ['0', -1, 1.5, null, 2 ** 53],
    catalog_version: ['0', -1, 1.5, null, 2 ** 53],
    settings_revision: ['0', -1, 1.5, null, 2 ** 53],
    cap: [4, 101, 5.5, '10'],
  };
  for (const [key, values] of Object.entries(bad)) {
    for (const value of values) {
      withSession(`${key} = ${JSON.stringify(value)}`, { ...session, [key]: value });
    }
  }
  cases.push(['без events', { session }], ['events = {}', { session, events: {} }]);

  assert.equal(Object.keys(session).length, 6);
  for (const [label, args] of cases) {
    const err = await toolError(ToolError, T.finishSession(TOKEN, args), 'INVALID_ARGUMENTS', label);
    assert.match(err.message, CYRILLIC, label);
    assert.equal(store.calls.load.length, 0, label);
    assert.equal(store.calls.commit.length, 0, label);
  }
});

async function report() {
  const ctx = await setup({ at: '2026-12-14T09:00:00Z' });
  ctx.store.snapshot.progress = Q;
  ctx.store.snapshot.revision = 1;
  const out = await ctx.T.learningReport(TOKEN, {});
  return { ...ctx, out };
}

test('AC-22: отчёт отдаёт агрегаты четырёх функций на сегодня', async () => {
  const { store, out } = await report();
  const sc = out.structuredContent;

  assert.deepEqual(store.calls.load, [TOKEN]);
  assert.equal(store.calls.commit.length, 0);
  assert.deepEqual(Object.keys(sc).sort(), ['adaptive', 'analytics', 'assignments', 'week']);
  const expected = {
    analytics: E.teacherAnalytics,
    adaptive: E.teacherAdaptive,
    assignments: E.teacherAssignments,
    week: E.teacherCalendarWeek,
  };
  for (const [key, fn] of Object.entries(expected)) {
    assert.equal(JSON.stringify(sc[key]), JSON.stringify(fn(C, S, Q, '2026-12-14')), key);
  }
  assert.equal(typeof out.text, 'string');
  assert.ok(out.text.length > 0);
});

test('AC-23: в отчёте нет сырых событий', async () => {
  const { out } = await report();
  const walk = (value) => {
    if (value === null || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      assert.notEqual(key, 'review_log');
      assert.notEqual(key, 'states');
      if (key === 'sessions') assert.equal(typeof child, 'number');
      walk(child);
    }
  };
  walk(out.structuredContent);

  const all = JSON.stringify(out.structuredContent) + out.text;
  for (let i = 1; i <= 6; i += 1) assert.ok(!all.includes(`s1:${i}`), `s1:${i}`);
});

function checkStoreError(err, label) {
  assert.ok(err instanceof Error, label);
  assert.equal(err.name, 'ToolError', label);
  assert.equal(typeof err.message, 'string', label);
  assert.match(err.message, CYRILLIC, label);
  assert.ok(!err.message.includes(TOKEN), label);
  assert.ok(!String(err).includes(TOKEN), label);
}

for (const [tool, call] of [
  ['start_session', (ctx) => ctx.T.startSession(TOKEN, {})],
  ['finish_session', (ctx) => ctx.finish()],
  ['get_learning_report', (ctx) => ctx.T.learningReport(TOKEN, {})],
]) {
  test(`AC-24: StoreError из loadSnapshot в ${tool} -> ToolError с тем же кодом`, async () => {
    const ctx = await started();
    for (const code of STORE_CODES) {
      ctx.store.loadError = new StoreError(code);
      checkStoreError(await toolError(ctx.ToolError, call(ctx), code), code);
    }
  });

  test(`AC-26: чужое исключение из loadSnapshot в ${tool} -> INTERNAL`, async () => {
    const ctx = await started();
    ctx.store.loadError = new TypeError(`fetch failed ${TOKEN}`);
    const err = await toolError(ctx.ToolError, call(ctx), 'INTERNAL');
    checkInternal(err, ['fetch failed', TOKEN]);
  });
}

test('AC-24: StoreError из commit -> ToolError с тем же кодом', async () => {
  const { store, finish, ToolError } = await started();
  for (const code of STORE_CODES) {
    store.commitError = new StoreError(code);
    checkStoreError(await toolError(ToolError, finish(), code), code);
  }
});

test('AC-25: тексты ошибок объясняют, что делать', async () => {
  const { T, store, finish, ToolError } = await started();
  const fragments = {
    STALE_REVISION: ['начните новое занятие'],
    SNAPSHOT_CONFLICT: ['настройк'],
    UPSTREAM_UNAVAILABLE: ['повтор'],
    AUTH_REQUIRED: ['авториз'],
    NO_PROFILE: ['профил', 'доступ'],
  };
  // Все вызовы из AC-24: где бросает store и какой инструмент это получает.
  const calls = [
    ['loadSnapshot в start_session', 'loadError', () => T.startSession(TOKEN, {})],
    ['loadSnapshot в finish_session', 'loadError', () => finish()],
    ['loadSnapshot в get_learning_report', 'loadError', () => T.learningReport(TOKEN, {})],
    ['commit в finish_session', 'commitError', () => finish()],
  ];
  for (const [where, field, call] of calls) {
    for (const [code, parts] of Object.entries(fragments)) {
      Object.assign(store, { loadError: null, commitError: null, [field]: new StoreError(code) });
      const err = await toolError(ToolError, call(), code, `${code}, ${where}`);
      for (const part of parts) contains(err.message, part);
    }
  }
});

function checkInternal(err, secrets) {
  assert.equal(err.message, INTERNAL_TEXT);
  for (const secret of secrets) {
    assert.ok(!err.message.includes(secret), secret);
    assert.ok(!String(err).includes(secret), secret);
  }
}

test('AC-26: ошибка движка в start_session -> INTERNAL', async () => {
  const { T, store, ToolError } = await setup();
  store.snapshot.settings = { ...S, cards_per_session: 4 };
  const err = await toolError(ToolError, T.startSession(TOKEN, {}), 'INTERNAL');
  checkInternal(err, ['Invalid setting']);
});

test('AC-26: ошибка движка в get_learning_report -> INTERNAL', async () => {
  const engine = {
    ...E,
    teacherAnalytics: () => {
      throw new Error('engine-boom-7');
    },
  };
  const { T, ToolError } = await setup({ engine });
  const err = await toolError(ToolError, T.learningReport(TOKEN, {}), 'INTERNAL');
  checkInternal(err, ['engine-boom-7']);
});

test('AC-26: чужое исключение из commit -> INTERNAL', async () => {
  const { store, finish, ToolError } = await started();
  store.commitError = new Error('commit-boom-9');
  const err = await toolError(ToolError, finish(), 'INTERNAL');
  checkInternal(err, ['commit-boom-9']);
});
