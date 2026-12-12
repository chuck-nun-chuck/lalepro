// Настройки конвейера агентов для lalepro. Движок (страж, run-role, gate2) общий и
// ставится из home (https://github.com/chuck-nun-chuck/home, клон в C:/Users/user/dev/home):
// node C:/Users/user/dev/home/pipeline/install.mjs .
// Этот файл установщик не трогает — он принадлежит проекту.

import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

/** Базовая ветка для diff.patch, docs.patch и gate2; PIPELINE_BASE важнее. */
export const BASE_BRANCH = 'master';

/**
 * Тестовые файлы проекта: их меняет только test-author. Старые тесты лежат в корне,
 * supabase/ и sites/; приёмочные тесты задач — в tests/<задача>/.
 */
export const TEST_FILES = [
  'tests/**',
  'test_*.py',
  'test_*.js',
  'supabase/test_*',
  'supabase/*_test.sql',
  'supabase/v041_fixture.json',
  'sites/**/*test.mjs',
];

/** Признак теста в shell-команде исполнителя: такие команды не могут менять файлы. */
export const TEST_SHELL = /(^|[\s/"'])(tests\/|test_\w+|[\w-]*test\.mjs|\w+_test\.sql|v041_fixture)/;

/**
 * Документация проекта. docs/ здесь — веб-приложение на GitHub Pages, это код;
 * документы — Markdown в корне, supabase/, sites/ и docs/.
 */
export const DOC_FILES = ['*.md', 'supabase/*.md', 'sites/*/*.md', 'docs/**/*.md'];

/** Команды проверки: их запускают test-runner, test-author и reviewer. Все — из корня. */
export const CHECKS = [
  /^python -m unittest( -v)?( (test_\w+|(tests|supabase)\/[\w./-]+\.py))+$/,
  /^node (test_agent_voice\.js|supabase\/test_\w+\.js)$/,
  /^node --test( "?(tests|supabase|sites)\/[\w./*-]+"?)+$/,
];

/** Папки, в которые можно сделать cd перед командой проверки: проверки идут из корня. */
export const CD_DIRS = [];

/** Проектные субагенты ревьюера: только читают, не видят impl_log.md. */
export const SUBAGENTS = [];

/** Файлы в папке и подпапках, имя которых подходит под re; пути через /. */
function files(dir, re) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .map((f) => path.join(dir, f).replace(/\\/g, '/'))
    .filter((f) => re.test(path.basename(f)));
}

/**
 * Полный набор проверок гейта 2.
 * Не входят: worker-тесты sites/ (нужен build.sh) и SQL-тесты supabase/ (нужна база).
 */
export function gate2() {
  const problems = [];
  // test_engine читает progress.json из корня, а в репозитории его нет (README, «Быстрый старт»)
  if (!existsSync('progress.json')) problems.push('нет progress.json: copy progress.example.json progress.json');
  const pyAcceptance = files('tests', /^test_\w+\.py$/);
  const jsAcceptance = files('tests', /\.test\.m?js$/);
  const checks = [
    ['.', 'python -m unittest test_engine test_agent_bridge'],
    ['.', 'python -m unittest supabase/test_v041_fixture.py supabase/test_v043_agent.py'],
    // На Windows без прав на симлинки тест падает с WinError 1314
    ...(process.platform === 'win32' ? [] : [['.', 'python -m unittest supabase/test_v044d_backup.py']]),
    ['.', 'node test_agent_voice.js'],
    ['.', 'node supabase/test_v042_web.js'],
    ['.', 'node supabase/test_v044c_recovery.js'],
    ['.', 'node --test supabase/test_v044c1_shell.js supabase/test_v044c_app_mock.js sites/reader-v044b3/reader.test.mjs sites/pilot-v044b2/test.mjs sites/identity-probe-v044b31/test.mjs'],
    ...(pyAcceptance.length ? [['.', `python -m unittest ${pyAcceptance.join(' ')}`]] : []),
    ...(jsAcceptance.length ? [['.', `node --test ${jsAcceptance.join(' ')}`]] : []),
  ];
  return { checks, problems };
}
