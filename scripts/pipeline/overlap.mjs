#!/usr/bin/env node
// Пересечения задач волны по файлам (home/docs/pipeline/README.md, «Гейт 1 на волну»).
// Файл ставит home/pipeline/install.mjs; правьте его в home, не в проекте.
//
//   node scripts/pipeline/overlap.mjs <spec.md> <spec.md> …
//   node scripts/pipeline/overlap.mjs .worktrees/task-t1*/.pipeline/t1*/spec.md
//
// Читает из каждой спецификации блок ```files (раздел 3) и печатает файлы, которые
// меняют две задачи и больше. Код выхода: 0 — пересечений нет, 1 — есть,
// 2 — в какой-то спецификации нет блока files.

import { readFileSync } from 'node:fs';

const specs = process.argv.slice(2);
if (specs.length < 2) {
  process.stderr.write('overlap: нужны хотя бы две спецификации\n');
  process.exit(64);
}

const owners = new Map();
const missing = [];
for (const spec of specs) {
  const norm = spec.replace(/\\/g, '/');
  const task = norm.match(/\.pipeline\/([^/]+)\/spec\.md$/)?.[1] ?? norm;
  const block = readFileSync(spec, 'utf8').match(/^```files\r?\n([\s\S]*?)^```/m);
  if (!block) {
    missing.push(task);
    continue;
  }
  for (const line of block[1].split(/\r?\n/)) {
    const file = line.trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (!file) continue;
    owners.set(file, [...(owners.get(file) ?? []), task]);
  }
}

const shared = [...owners].filter(([, tasks]) => new Set(tasks).size > 1).sort(([a], [b]) => a.localeCompare(b));
for (const [file, tasks] of shared) process.stdout.write(`${file}: ${[...new Set(tasks)].join(', ')}\n`);
for (const task of missing) process.stderr.write(`overlap: в ${task} нет блока files\n`);
if (!shared.length && !missing.length) process.stdout.write('пересечений нет\n');
process.exit(missing.length ? 2 : shared.length ? 1 : 0);
