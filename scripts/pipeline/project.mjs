// Настройки конвейера агентов для lalepro. Движок (страж, run-role, gate2) общий и
// ставится из home (https://github.com/chuck-nun-chuck/home, клон в C:/Users/user/dev/home):
// node C:/Users/user/dev/home/pipeline/install.mjs .
// Этот файл установщик не трогает — он принадлежит проекту.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

/** Базовая ветка для diff.patch, docs.patch и gate2; PIPELINE_BASE важнее. */
export const BASE_BRANCH = 'master';

/**
 * Тестовые файлы проекта: их меняет только test-author. Старые тесты лежат в корне,
 * supabase/, sites/, qa/, mcp/, personal/ и рядом с модулями; приёмочные тесты задач — в tests/<задача>/.
 */
export const TEST_FILES = [
  'tests/**',
  'test_*.py',
  'test_*.js',
  'supabase/test_*',
  'supabase/*_test.sql',
  'supabase/v041_fixture.json',
  'supabase/personal/test_*',
  'supabase/personal/*_test.sql',
  'supabase/**/*.test.mjs',
  'sites/**/*test.mjs',
  'google-bridge/*.test.mjs',
  'oauth-*/*.test.mjs',
  'mcp/**/*.test.mjs',
  'personal/**/*.test.mjs',
  'qa/**/*.mjs',
  'qa/**/*.py',
  'qa/**/*.sql',
];

/** Признак теста в shell-команде исполнителя: такие команды не могут менять файлы. */
export const TEST_SHELL = /(^|[\s/"'])(tests\/|qa\/|test_\w+|[\w.-]*test\.mjs|[\w-]+[-_]test\.(sql|py)|v041_fixture)/;

/**
 * Документация проекта. docs/ здесь — веб-приложение на GitHub Pages, это код;
 * документы — Markdown в корне, supabase/, sites/, qa/, content/, у модулей и в docs/.
 */
export const DOC_FILES = ['*.md', 'supabase/*.md', 'sites/*/*.md', 'qa/**/*.md', 'content/**/*.md', '*/README.md', 'docs/**/*.md'];

/** Команды проверки: их запускают test-runner, test-author и reviewer. Все — из корня. */
export const CHECKS = [
  /^python -m unittest( -v)?( (test_\w+|(tests|supabase)\/[\w./-]+\.py))+$/,
  /^python -m unittest discover -s (supabase|supabase\/personal|tests)( -p "?[\w*.]+"?)?( -v)?$/,
  /^node (test_agent_voice\.js|supabase\/test_\w+\.js)$/,
  /^node --test( "?(tests|supabase|sites|google-bridge|oauth-consent-dev|qa|mcp|personal)\/[\w./*-]+"?)+$/,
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

const py = (code) => spawnSync('python', ['-c', code], { encoding: 'utf8' }).status === 0;

/**
 * Полный набор проверок гейта 2.
 * Не входят: worker-тесты sites/ (нужен build.sh), SQL-тесты (нужна база), браузерные
 * сценарии qa/ (Playwright и сборка), oauth-issuer-spike/ (npm ci) и qa/v050-restore-test.py
 * (ему нужны выгрузки браузерных тестов).
 */
export function gate2() {
  const problems = [];
  // test_engine читает progress.json из корня, а в репозитории его нет (README, «Быстрый старт»)
  if (!existsSync('progress.json')) problems.push('нет progress.json: copy progress.example.json progress.json');
  // Отчёт учителя считает даты в Europe/Madrid; на Windows базы IANA нет без пакета tzdata
  if (!py("import zoneinfo; zoneinfo.ZoneInfo('Europe/Madrid')")) problems.push('нет базы часовых поясов: python -m pip install tzdata');
  // Тесты бэкапов — только POSIX: os.O_NOFOLLOW и симлинки (на Windows WinError 1314)
  const posix = process.platform !== 'win32';
  if (posix && !py('import cryptography')) problems.push('нет cryptography: python -m pip install -r supabase/requirements-v044e2.txt');
  const pyAcceptance = files('tests', /^test_\w+\.py$/);
  const jsAcceptance = files('tests', /\.test\.m?js$/);
  // Тесты MCP-сервера и страницы согласия OAuth (эпик MCP) — когда папки появятся
  const jsModules = [...files('mcp', /\.test\.mjs$/), ...files('personal', /\.test\.mjs$/)];
  const checks = [
    ['.', 'python -m unittest test_engine test_agent_bridge test_learning_backup test_teacher_report'],
    ['.', 'python -m unittest supabase/test_v041_fixture.py supabase/test_v043_agent.py'],
    ...(posix ? [
      ['.', 'python -m unittest supabase/test_v044d_backup.py supabase/test_v044e1_contract.py'],
      ['.', 'python -m unittest discover -s supabase -p "test_backup*.py"'],
      ['.', 'python -m unittest discover -s supabase/personal -p test_personal_backup_v2.py'],
    ] : []),
    ['.', 'node test_agent_voice.js'],
    ['.', 'node supabase/test_v042_web.js'],
    ['.', 'node supabase/test_v044c_recovery.js'],
    ['.', 'node --test supabase/test_v044c1_shell.js supabase/test_v044c_app_mock.js sites/reader-v044b3/reader.test.mjs sites/pilot-v044b2/test.mjs sites/identity-probe-v044b31/test.mjs'],
    ['.', 'node --test google-bridge/export-core.test.mjs google-bridge/google-transport.test.mjs oauth-consent-dev/guards.test.mjs supabase/functions/lalepro-al1-probe/probe.test.mjs supabase/functions/lalepro-al2-auth/auth.test.mjs qa/e46-fixture.test.mjs'],
    ...(jsModules.length ? [['.', `node --test ${jsModules.join(' ')}`]] : []),
    ...(pyAcceptance.length ? [['.', `python -m unittest ${pyAcceptance.join(' ')}`]] : []),
    ...(jsAcceptance.length ? [['.', `node --test ${jsAcceptance.join(' ')}`]] : []),
  ];
  return { checks, problems };
}
