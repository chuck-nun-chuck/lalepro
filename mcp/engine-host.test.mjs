// t6: движок и аналитика приложения в Node (.pipeline/t6/spec.md, AC-1…AC-8).
// Объекты из loadEngine принадлежат другому realm: сравниваются поля, а не deepStrictEqual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ENGINE = 'personal/web/engine.js';
const FEATURES = 'personal/learning/features.js';
const DAY = '2026-12-13';
const NAMES = [
  'plan',
  'apply',
  'validate',
  'teacherAnalytics',
  'teacherAdaptive',
  'teacherAssignments',
  'teacherCalendarWeek',
];

const readText = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const readJson = (file) => JSON.parse(readText(file));
const fixture = () => ({
  c: readJson('content/accepted/f4-v2/catalog_candidate_v2.json'),
  s: readJson('settings.json'),
  p: readJson('progress.example.json'),
});

// Импорт внутри теста: подготовка фикстур выполняется и без модуля.
const loadEngine = async (...args) => (await import('./engine-host.mjs')).loadEngine(...args);

// Временный корень репозитория с заданным текстом engine.js и копией features.js.
function tempRoot(t, engineText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-host-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'personal', 'web'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'personal', 'learning'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, FEATURES), path.join(dir, FEATURES));
  fs.writeFileSync(path.join(dir, ENGINE), engineText);
  return dir;
}

function lessonSession(E, { c, s, p }, baseRevision) {
  const f = E.plan(c, s, p, DAY, 't1').first_pass;
  const event = (task, rating, pass) => ({
    card_id: task.card_id,
    direction: task.direction,
    rating,
    pass,
  });
  return {
    session_id: 't1',
    date: DAY,
    base_revision: baseRevision,
    events: [event(f[0], 'known', 1), event(f[1], 'unknown', 1), event(f[1], 'unknown', 2)],
  };
}

test('AC-1: loadEngine отдаёт семь функций', async () => {
  const E = await loadEngine();
  for (const name of NAMES) assert.equal(typeof E[name], 'function', name);
});

test('AC-2: plan на фикстуре даёт шесть новых карточек es-ru', async () => {
  const { c, s, p } = fixture();
  const E = await loadEngine();
  const r = E.plan(c, s, p, DAY, 't1');
  assert.equal(r.first_pass.length, 6);
  assert.equal(r.new_count, 6);
  for (const task of r.first_pass) assert.equal(task.direction, 'es-ru');
  assert.equal(r.attempt_cap, 20);
});

test('AC-3: plan принимает cards_per_session = 5', async () => {
  const { c, s, p } = fixture();
  const E = await loadEngine();
  const r = E.plan(c, { ...s, cards_per_session: 5 }, p, DAY, 't1');
  assert.equal(r.first_pass.length, 2);
  assert.equal(r.attempt_cap, 5);
});

test('AC-4: apply записывает занятие и не меняет исходный прогресс', async () => {
  const data = fixture();
  const { c, s, p } = data;
  const E = await loadEngine();
  const out = E.apply(c, s, p, lessonSession(E, data, 0));
  assert.equal(out.revision, 1);
  assert.equal(out.sessions.length, 1);
  assert.equal(out.review_log.length, 3);
  assert.equal(p.revision, 0);
});

test('AC-5: ошибка движка Stale progress доходит до вызывающего', async () => {
  const data = fixture();
  const { c, s, p } = data;
  const E = await loadEngine();
  const session = lessonSession(E, data, 1);
  assert.throws(
    () => E.apply(c, s, p, session),
    (err) => err.message.includes('Stale progress'),
  );
});

test('AC-6: аналитика и validate работают на фикстуре', async () => {
  const { c, s, p } = fixture();
  const E = await loadEngine();
  assert.equal(E.teacherAssignments(c, s, p, DAY).lesson.first_pass, 6);
  assert.equal(E.teacherAnalytics(c, s, p, DAY).next_lesson.first_pass_count, 6);
  assert.equal(E.teacherAdaptive(c, s, p, DAY).current.first_pass, 6);
  const week = E.teacherCalendarWeek(c, s, p, DAY);
  assert.equal(week.window_start, '2026-12-07');
  assert.equal(week.sessions, 0);
  assert.doesNotThrow(() => E.validate(c, s, p));
  assert.throws(() => E.validate(c, s, { ...p, revision: 1 }));
});

test('AC-7: engine.js читается из переданного root', async (t) => {
  const { c, s, p } = fixture();
  const source = readText(ENGINE);
  assert.ok(source.includes('attempt_cap:cap,'), 'в engine.js нет подстроки attempt_cap:cap,');
  const dir = tempRoot(t, source.replace('attempt_cap:cap,', 'attempt_cap:cap+1000,'));
  const patched = await loadEngine(dir);
  assert.equal(patched.plan(c, s, p, DAY, 't1').attempt_cap, 1020);
  const original = await loadEngine();
  assert.equal(original.plan(c, s, p, DAY, 't1').attempt_cap, 20);
});

test('AC-8: контекст не получает объектов браузера и Node', async (t) => {
  const probe =
    'function validate(){return [typeof window,typeof document,typeof navigator,' +
    'typeof speechSynthesis,typeof SpeechSynthesisUtterance,typeof fetch,' +
    'typeof process,typeof require].join(",")}';
  const dir = tempRoot(t, `${readText(ENGINE)}\n${probe}\n`);
  const E = await loadEngine(dir);
  assert.equal(E.validate(), Array(8).fill('undefined').join(','));
});
