#!/usr/bin/env node
// Автоматический гейт 2 задачи (home/docs/pipeline/README.md, «Профили задачи»).
// Файл ставит home/pipeline/install.mjs; правьте его в home, не в проекте.
//
//   node scripts/pipeline/gate2.mjs <задача>
//
// Запускается диспетчером из worktree задачи, работа исполнителя закоммичена.
//   1. Сверяет артефакты: review.json — PASS без блокирующих, tests_review.json (если
//      есть) — PASS, во всех status/*.run.json нет violations и error.
//   2. Вливает PIPELINE_BASE (по умолчанию BASE_BRANCH проекта) в ветку задачи, если та отстала.
//   3. Прогоняет полный набор проверок проекта: gate2() в scripts/pipeline/project.mjs.
//   4. Пишет черновик gate2_feedback.md с неблокирующими замечаниями ревью, если его нет.
// Код выхода: 0 — задачу можно вливать, 1 — нет, решает владелец.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

import { BASE_BRANCH, gate2 } from './project.mjs';

const task = process.argv[2];
if (!/^[a-z0-9][a-z0-9-]*$/.test(task || '')) {
  process.stderr.write('gate2: задача — строчные буквы, цифры и дефис, например t148\n');
  process.exit(64);
}

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
const root = git('rev-parse', '--show-toplevel').stdout.trim();
if (!root) {
  process.stderr.write('gate2: запускайте внутри worktree задачи\n');
  process.exit(64);
}
process.chdir(root);

const run = `.pipeline/${task}`;
const base = process.env.PIPELINE_BASE || BASE_BRANCH || 'master';
const fails = [];
const readJson = (f) => {
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};

// ── 1. артефакты стадий ──────────────────────────────────────────────────────

const review = readJson(`${run}/review.json`);
const blocking = (r) => (r?.findings ?? []).filter((f) => f.severity === 'blocking');
if (!review) fails.push('нет review.json');
else if (review.verdict !== 'PASS' || blocking(review).length) fails.push(`ревью: ${review.verdict}, блокирующих ${blocking(review).length}`);

const testsReview = readJson(`${run}/tests_review.json`);
if (testsReview && (testsReview.verdict !== 'PASS' || blocking(testsReview).length)) fails.push(`критика тестов: ${testsReview.verdict}`);

const statusDir = `${run}/status`;
for (const f of existsSync(statusDir) ? readdirSync(statusDir).filter((n) => n.endsWith('.run.json')) : []) {
  const s = readJson(`${statusDir}/${f}`);
  if (s?.violations?.length) fails.push(`${f}: нарушений ${s.violations.length}`);
  if (s?.error) fails.push(`${f}: стадия оборвалась (${s.error})`);
}

const dirtyTree = git('status', '--porcelain', '--', '.', ':(exclude).pipeline').stdout.trim();
if (dirtyTree) fails.push('есть незакоммиченные правки: закоммитьте работу задачи');

if (fails.length) finish();

// ── 2. базовая ветка ─────────────────────────────────────────────────────────

if (git('merge-base', '--is-ancestor', base, 'HEAD').status !== 0) {
  const merge = git('merge', '--no-edit', base);
  if (merge.status !== 0) {
    git('merge', '--abort');
    fails.push(`${base} не вливается без конфликтов: ${merge.stdout.trim().split('\n').pop()}`);
    finish();
  }
  process.stdout.write(`влита ${base}\n`);
}

// ── 3. проверки ──────────────────────────────────────────────────────────────

// Проектная часть: команды [папка, команда] и то, без чего гейт не проходит (база для тестов и т. п.)
const touches = (dir) => git('diff', '--merge-base', base, '--name-only', '--', dir).stdout.trim() !== '';
const { checks, problems = [] } = gate2({ touches });
fails.push(...problems);

for (const [cwd, cmd] of checks) {
  const started = Date.now();
  const res = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const ok = res.status === 0;
  const tail = `${res.stdout}${res.stderr}`.trim().split('\n').slice(-3).join(' | ');
  process.stdout.write(`${ok ? 'ok  ' : 'FAIL'} ${cwd}: ${cmd} (${Math.round((Date.now() - started) / 1000)} с)${ok ? '' : `\n     ${tail}`}\n`);
  if (!ok) fails.push(`${cwd}: ${cmd}`);
}

// ── 4. черновик gate2_feedback.md ────────────────────────────────────────────

const feedback = `${run}/gate2_feedback.md`;
if (!fails.length && !existsSync(feedback)) {
  const date = new Date().toISOString().slice(0, 10);
  const notes = (review.findings ?? [])
    .filter((f) => f.severity !== 'blocking')
    .map((f) => `- ${f.id} (${f.rule_ref}): ${String(f.evidence).split('\n')[0].slice(0, 200)} — решение: …`);
  writeFileSync(
    feedback,
    `# ${task} — гейт 2 (автоматический, диспетчер, ${date})\n\n` +
      `Условия: review PASS (раунд ${review.round}) без блокирующих; violations = 0 у всех стадий; ` +
      `полный набор проверок зелёный (${checks.map(([, cmd]) => cmd).join('; ')}). Влито в ${base}.\n` +
      (notes.length ? `\n${notes.join('\n')}\n` : ''),
  );
  process.stdout.write(`черновик ${feedback} — допишите решения по замечаниям\n`);
}

finish();

function finish() {
  const profile = (existsSync(`${run}/task.md`) ? readFileSync(`${run}/task.md`, 'utf8') : '').match(/^Профиль:\s*(\S+)/m)?.[1];
  if (profile !== 'лёгкий') process.stdout.write('полный профиль: heldout прогоните сами (docs/pipeline/README.md проекта, «Heldout после реализации»)\n');
  for (const f of fails) process.stdout.write(`gate2: ${f}\n`);
  process.stdout.write(fails.length ? 'GATE2 FAIL — решает владелец\n' : `GATE2 PASS — влейте ветку задачи в ${base}\n`);
  process.exit(fails.length ? 1 : 0);
}
