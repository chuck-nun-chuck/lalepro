// Приёмка t11 (.pipeline/t11/spec.md): логика занятия flow.js без DOM, AC-1…AC-13.
// Значения из vm принадлежат другому realm: перед сравнением они проходят через JSON.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { loadEngine } from '../engine-host.mjs';
import { createTools } from '../tools.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const flowSource = () => readFileSync(new URL('./flow.js', import.meta.url), 'utf8');

function loadFlow() {
  const context = createContext();
  runInContext(flowSource(), context, { filename: 'flow.js' });
  return context.createFlow;
}

const card = (n, id, direction) => ({
  n,
  card_id: id,
  direction,
  type: 'word',
  front: 'F-' + id,
  back: 'B-' + id,
  examples: [{ text: 'T-' + id, translation: 'R-' + id }],
});
const A = card(1, 'a', 'es-ru');
const B = card(2, 'b', 'ru-es');
const C = card(3, 'c', 'es-ru');

const R = (cards, attempt_cap) => ({
  session: {
    session_id: 's-1', date: '2026-12-13', base_revision: 0, catalog_version: 1, settings_revision: 1, cap: null,
  },
  attempt_cap,
  due_count: 0,
  new_count: cards.length,
  show_examples: true,
  speech_locale: 'es-ES',
  rules: 'r',
  cards,
});

const ev = (c, rating, pass) => ({ card_id: c.card_id, direction: c.direction, rating, pass });
const answer = (f, rating) => {
  f.reveal();
  f.rate(rating);
};
// Занятие получает копию плана: A, B, C и ожидаемые значения не зависят от того, что код делает со входом.
const start = (cards, cap = 10) => loadFlow()(plain(R(cards, cap)));
const events = (f) => plain(f.events());
const current = (f) => plain(f.current());
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));

// Состояние после первого прохода AC-4: known, hard, unknown.
function afterFirstPass() {
  const f = start([A, B, C]);
  for (const rating of ['known', 'hard', 'unknown']) answer(f, rating);
  return f;
}

test('AC-1: flow.js — скрипт без модулей, объявляет createFlow без объектов браузера', () => {
  const source = flowSource();
  const context = createContext();
  runInContext(source, context, { filename: 'flow.js' });
  assert.equal(typeof context.createFlow, 'function');
  assert.doesNotMatch(source, /^(import|export) /m);
  assert.ok(!source.includes('</script'), 'подстрока </script сломает встраивание в HTML');
});

test('AC-2: начальное состояние', () => {
  const f = start([A, B, C]);
  assert.equal(f.done(), false);
  assert.deepEqual(events(f), []);
  const expected = { ...A, pass: 1, revealed: false, position: 1, total: 3 };
  assert.deepEqual(pick(current(f), Object.keys(expected)), expected);
});

test('AC-3: rate до reveal игнорируется, reveal открывает ту же карточку', () => {
  const f = start([A, B, C]);
  f.rate('known');
  assert.deepEqual(events(f), []);
  assert.equal(current(f).card_id, 'a');
  assert.equal(current(f).revealed, false);
  f.reveal();
  assert.equal(current(f).revealed, true);
  assert.equal(current(f).card_id, 'a');
});

test('AC-4: повтор hard и unknown в порядке cards', () => {
  const f = afterFirstPass();
  assert.deepEqual(pick(current(f), ['card_id', 'pass', 'revealed', 'position', 'total']), {
    card_id: 'b', pass: 2, revealed: false, position: 1, total: 2,
  });
});

test('AC-5: события обоих проходов и конец занятия', () => {
  const f = afterFirstPass();
  answer(f, 'known');
  assert.deepEqual(pick(current(f), ['card_id', 'pass', 'position', 'total']), {
    card_id: 'c', pass: 2, position: 2, total: 2,
  });
  answer(f, 'unknown');
  assert.equal(f.done(), true);
  assert.equal(f.current(), null);
  assert.deepEqual(events(f), [
    ev(A, 'known', 1), ev(B, 'hard', 1), ev(C, 'unknown', 1), ev(B, 'known', 2), ev(C, 'unknown', 2),
  ]);
  for (const event of f.events()) {
    assert.deepEqual(Object.keys(event).sort(), ['card_id', 'direction', 'pass', 'rating']);
  }
});

test('AC-6: summary считает только первый проход', () => {
  const f = afterFirstPass();
  answer(f, 'known');
  answer(f, 'unknown');
  assert.deepEqual(plain(f.summary()), { known: 1, hard: 1, unknown: 1 });
});

test('AC-7: attempt_cap ограничивает повтор', () => {
  const four = start([A, B, C], 4);
  for (let i = 0; i < 3; i++) answer(four, 'unknown');
  assert.equal(current(four).card_id, 'a');
  assert.equal(current(four).pass, 2);
  answer(four, 'hard');
  assert.equal(four.done(), true);
  assert.equal(four.events().length, 4);
  assert.deepEqual(events(four).at(-1), ev(A, 'hard', 2));

  const three = start([A, B, C], 3);
  for (let i = 0; i < 3; i++) answer(three, 'unknown');
  assert.equal(three.done(), true);
  assert.equal(three.events().length, 3);
  assert.deepEqual(events(three).filter((event) => event.pass === 2), []);
});

test('AC-8: двойное нажатие даёт одно событие', () => {
  const f = start([A, B]);
  f.reveal();
  f.rate('hard');
  f.rate('hard');
  assert.deepEqual(events(f), [ev(A, 'hard', 1)]);
  assert.equal(current(f).card_id, 'b');
  assert.equal(current(f).revealed, false);
});

test('AC-9: повтор единственной карточки и вызовы после конца', () => {
  const f = start([A]);
  f.reveal();
  f.rate('unknown');
  f.rate('unknown');
  assert.deepEqual(events(f), [ev(A, 'unknown', 1)]);
  assert.deepEqual(pick(current(f), ['card_id', 'pass', 'revealed']), { card_id: 'a', pass: 2, revealed: false });

  f.reveal();
  f.rate('known');
  f.rate('known');
  const all = [ev(A, 'unknown', 1), ev(A, 'known', 2)];
  assert.deepEqual(events(f), all);
  assert.equal(f.done(), true);

  f.reveal();
  f.rate('hard');
  assert.deepEqual(events(f), all);
  assert.equal(f.current(), null);
});

test('AC-10: неизвестная оценка игнорируется', () => {
  const f = start([A, B]);
  f.reveal();
  for (const rating of ['good', undefined, 'KNOWN']) f.rate(rating);
  assert.deepEqual(events(f), []);
  assert.equal(current(f).card_id, 'a');
  assert.equal(current(f).revealed, true);
});

test('AC-11: пустой план', () => {
  const f = start([]);
  assert.equal(f.done(), true);
  assert.equal(f.current(), null);
  assert.deepEqual(events(f), []);
  assert.deepEqual(plain(f.summary()), { known: 0, hard: 0, unknown: 0 });
});

test('AC-12: events() возвращает копию', () => {
  const f = start([A, B]);
  answer(f, 'known');
  const x = f.events();
  x.push({});
  x[0].rating = 'unknown';
  assert.deepEqual(events(f), [ev(A, 'known', 1)]);
});

test('AC-13: events() на плане фикстуры проходят engine.apply', async () => {
  const readJson = (file) => JSON.parse(readFileSync(new URL('../../' + file, import.meta.url), 'utf8'));
  const catalog = readJson('content/accepted/f4-v2/catalog_candidate_v2.json');
  const settings = readJson('settings.json');
  const progress = readJson('progress.example.json');
  const engine = loadEngine();
  const store = {
    async loadSnapshot() {
      return plain({ catalogVersion: 2, settings, progress, revision: progress.revision, cards: catalog });
    },
  };
  const tools = createTools({
    engine, store, now: () => new Date('2026-12-13T12:00:00Z'), newId: () => 'mcp-flow-1',
  });
  const SR = plain((await tools.startSession('tok', {})).structuredContent);
  assert.equal(SR.session.date, '2026-12-13');

  const f = loadFlow()(plain(SR));
  SR.cards.forEach((_, i) => answer(f, ['known', 'hard', 'unknown'][i % 3]));
  for (let guard = 0; !f.done() && guard < 100; guard++) answer(f, 'known');
  assert.equal(f.done(), true);
  assert.ok(f.events().some((event) => event.pass === 2), 'нужен повтор');
  assert.ok(f.events().length <= SR.attempt_cap);

  const result = plain(engine.apply(catalog, settings, progress, {
    session_id: 'mcp-flow-1', date: '2026-12-13', base_revision: 0, events: f.events(),
  }));
  assert.equal(result.revision, 1);
  assert.deepEqual(result.sessions[0].first_pass_counts, plain(f.summary()));
});
