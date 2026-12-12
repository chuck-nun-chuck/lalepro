#!/usr/bin/env node
// PreToolUse-страж конвейера агентов (home/docs/pipeline/README.md).
//
// Действует только в сессиях конвейера: PIPELINE=1 в окружении панели.
// Без этой переменной сразу выходит с кодом 0, поэтому обычная работа
// в репозитории не меняется.
//
// В конвейере: exit 0 — разрешить, exit 2 — заблокировать вызов с причиной
// в stderr. Любая внутренняя ошибка в конвейере тоже блокирует.
//
// Логика — scripts/pipeline/guard.mjs, проектные пути и команды —
// scripts/pipeline/project.mjs. Файл ставит home/pipeline/install.mjs.

import { pathToFileURL } from 'node:url';

const isHook = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isHook && process.env.PIPELINE !== '1') process.exit(0);

let guard;
let lib;
try {
  lib = await import('../../scripts/pipeline/guard.mjs');
  guard = lib.createGuard(await import('../../scripts/pipeline/project.mjs'));
} catch (e) {
  if (!isHook) throw e;
  process.stderr.write(`pipeline-guard: не загрузился страж или scripts/pipeline/project.mjs, вызов заблокирован: ${e && e.message}\n`);
  process.exit(2);
}

export const { ROLES, TEST_FILES, DOC_FILES, isDocFile, writeAllowed, stageWriteAllowed, isCheckCommand, decide } = guard;
export const relToRoot = lib.relToRoot;

if (isHook) process.exitCode = lib.runHook(guard);
