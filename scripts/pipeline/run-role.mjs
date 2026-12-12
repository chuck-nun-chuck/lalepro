#!/usr/bin/env node
// Запуск одной роли конвейера в текущем worktree (home/docs/pipeline/README.md).
// Файл ставит home/pipeline/install.mjs; правьте его в home, не в проекте.
//
//   node scripts/pipeline/run-role.mjs <роль> <задача> <файл-задание> [-- доп. аргументы claude или codex]
//   node scripts/pipeline/run-role.mjs spec-author t148 --interactive
//   node scripts/pipeline/run-role.mjs product-owner e19 --interactive   — эпик
//
// Что делает:
//   1. Выставляет окружение конвейера (PIPELINE=1, роль, задача), по нему работает
//      .claude/hooks/pipeline-guard.mjs.
//   2. Для reviewer готовит .pipeline/<задача>/diff.patch против базовой ветки, для
//      spec-author — docs.patch с правками документации, если они есть.
//   3. Берёт движок, модель и effort роли из scripts/pipeline/models.json основного клона
//      и запускает `claude -p --agent <роль> --model …` (или интерактивную сессию),
//      Claude Code, направленный в Kimi, или `codex exec`.
//   4. Сверяет, какие файлы изменились, с правами роли; для implementer — что тесты
//      не тронуты. Нарушение = провал стадии, что бы ни сообщил агент.
//      Правки документации не нарушение, а предупреждение: исполнитель записывает их
//      в doc_changes.md, аналитик согласует в doc_review.md.
//   5. Печатает строку «STAGE_DONE role=… rc=… violations=… warnings=…» — по ней удобно ждать
//      в herdr: herdr pane wait-output <pane> --regex '^STAGE_DONE'.
//   6. В лёгком профиле (строка «Профиль: лёгкий» в task.md) берёт поля роли из light.
//   7. Если сессия оборвалась (лимит подписки, ошибка API), пишет error и resets в
//      status/<роль>.run.json и выходит с кодом 75 (лимит) или 4.
//   8. codex запускается без коннекторов ChatGPT и субагентов, страж подключён
//      PreToolUse-хуком codex.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import { ROLES, TEST_FILES, isDocFile, stageWriteAllowed } from '../../.claude/hooks/pipeline-guard.mjs';
import { globRe } from './guard.mjs';
import { BASE_BRANCH } from './project.mjs';

const TOOLS = {
  // WebSearch и WebFetch у product-owner — для его субагента researcher; сам он
  // их не получит: список инструментов агента задан в его frontmatter.
  'product-owner': 'Read,Grep,Glob,Write,Edit,Bash,Agent,WebSearch,WebFetch',
  researcher: 'Read,Grep,Glob,Write,Edit,WebSearch,WebFetch,Agent',
  'spec-author': 'Read,Grep,Glob,Write,Edit,Agent',
  'spec-critic': 'Read,Grep,Glob,Write',
  'test-author': 'Read,Grep,Glob,Write,Edit,Bash,Agent',
  implementer: 'Read,Grep,Glob,Write,Edit,Bash,Agent',
  reviewer: 'Read,Grep,Glob,Write,Bash,Agent',
};

function die(msg) {
  process.stderr.write(`run-role: ${msg}\n`);
  process.exit(64);
}

const argv = process.argv.slice(2);
const dash = argv.indexOf('--');
const own = dash === -1 ? argv : argv.slice(0, dash);
const extra = dash === -1 ? [] : argv.slice(dash + 1);
const interactive = own.includes('--interactive');
const [role, task, briefFile] = own.filter((a) => a !== '--interactive');

if (!TOOLS[role]) die(`роль должна быть одной из: ${Object.keys(TOOLS).join(', ')}`);
if (!ROLES.includes(role)) die(`страж не знает роль ${role}`);
if (!/^[a-z0-9][a-z0-9-]*$/.test(task || '')) die('задача: строчные буквы, цифры и дефис, например t148');
if (!interactive && !briefFile) die('нужен файл-задание (или --interactive)');

const git = (...args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const root = git('rev-parse', '--show-toplevel').stdout.trim();
if (!root) die('запускайте внутри репозитория');
process.chdir(root);

const run = `.pipeline/${task}`;
const base = process.env.PIPELINE_BASE || BASE_BRANCH || 'master';
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '');
mkdirSync(`${run}/runs`, { recursive: true });
mkdirSync(`${run}/status`, { recursive: true });

// ── снимок рабочего дерева ───────────────────────────────────────────────────

const SERVICE = [`${run}/runs/`, `${run}/diff.patch`, `${run}/docs.patch`, `${run}/brief`, `${run}/status/${role}.run.json`];
const isService = (p) => SERVICE.some((s) => p.startsWith(s));

function sha(file) {
  try {
    return createHash('sha256').update(readFileSync(file)).digest('hex');
  } catch {
    return 'missing';
  }
}

function dirty() {
  const out = git('status', '--porcelain=v1', '-z', '-uall').stdout;
  const files = new Map();
  const parts = out.split('\0').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    const p = entry.slice(3);
    if (entry[0] === 'R' || entry[0] === 'C') i++; // за переименованием идёт старый путь
    if (!isService(p)) files.set(p, sha(p));
  }
  return files;
}

const TEST_RES = TEST_FILES.map(globRe);

function testHashes() {
  const list = git('ls-files', '-co', '--exclude-standard').stdout.split('\n').filter((p) => TEST_RES.some((re) => re.test(p)));
  return new Map(list.map((p) => [p, sha(p)]));
}

// ── diff для ревьюера и правки документации для аналитика ────────────────────

const EXCLUDE = ':(exclude).pipeline';
const untrackedFiles = () =>
  git('ls-files', '--others', '--exclude-standard', '--', '.', EXCLUDE).stdout.split('\n').filter(Boolean);

function patchAgainstBase(files) {
  const tracked = files ? files.filter((f) => !untrackedFiles().includes(f)) : null;
  let patch = files
    ? tracked.length ? git('diff', '--merge-base', base, '--', ...tracked).stdout : ''
    : git('diff', '--merge-base', base, '--', '.', EXCLUDE).stdout;
  for (const f of untrackedFiles()) {
    if (!files || files.includes(f)) patch += git('diff', '--no-index', '--', '/dev/null', f).stdout;
  }
  return patch;
}

/** Документы, изменённые в задаче относительно базовой ветки. */
function changedDocs() {
  const tracked = git('diff', '--merge-base', base, '--name-only', '--', '.', EXCLUDE).stdout.split('\n').filter(Boolean);
  return [...new Set([...tracked, ...untrackedFiles()])].filter(isDocFile).sort();
}

const mentioned = (file, text) => text.replace(/\\/g, '/').includes(file);
const readOr = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');

const warnings = [];
if (role === 'reviewer') {
  const patch = patchAgainstBase(null);
  writeFileSync(`${run}/diff.patch`, patch);
  if (!patch.trim()) process.stderr.write(`run-role: diff против ${base} пустой\n`);
  // Базовая ветка ушла вперёд и трогает те же файлы: ревью увидит не то, что вольётся
  // (E20: дубли setLang в старых тестах нашлись только при слиянии).
  const lines = (out) => out.split('\n').filter(Boolean);
  const mergeBase = git('merge-base', base, 'HEAD').stdout.trim();
  const mine = new Set([...lines(git('diff', '--merge-base', base, '--name-only', '--', '.', EXCLUDE).stdout), ...untrackedFiles()]);
  for (const p of mergeBase ? lines(git('diff', '--name-only', mergeBase, base, '--', '.', EXCLUDE).stdout) : []) {
    if (mine.has(p)) warnings.push(`${p}: меняется и в ${base} после ответвления — влейте ${base} в ветку задачи до ревью`);
  }
}
if (role === 'spec-author') {
  const docs = changedDocs();
  if (docs.length) writeFileSync(`${run}/docs.patch`, patchAgainstBase(docs));
}

// ── запуск ───────────────────────────────────────────────────────────────────

const before = dirty();
// Артефакты роли, которые читают gate2 и диспетчер: невалидный JSON — провал стадии (E21: критик
// писал кавычки внутри строк без экранирования)
const JSON_OUT = {
  reviewer: ['review.json'],
  'spec-critic': ['spec_review.json', 'tests_review.json'],
  'test-author': ['tests_manifest.json'],
}[role] ?? [];
const jsonBefore = new Map(JSON_OUT.map((f) => [f, sha(`${run}/${f}`)]));
const testsBefore = role === 'implementer' ? testHashes() : null;
const statusFile = `${run}/status/${role}.json`;
const statusBefore = sha(statusFile);

const attrs = [process.env.OTEL_RESOURCE_ATTRIBUTES, `pipeline.task=${task}`, `pipeline.role=${role}`].filter(Boolean).join(',');
const env = {
  ...process.env,
  PIPELINE: '1',
  PIPELINE_ROLE: role,
  PIPELINE_TASK_ID: task,
  CLAUDE_CODE_FORK_SUBAGENT: '0',
  OTEL_RESOURCE_ATTRIBUTES: attrs,
};
// Запуск из другой сессии Claude (например, из агента-диспетчера в herdr) передал бы
// её идентификатор, и роль писала бы в чужую историю. Роль всегда начинает свою.
delete env.CLAUDE_CODE_SESSION_ID;
const shell = process.platform === 'win32'; // claude.cmd при установке через npm
// С shell аргументы склеиваются через пробел: без кавычек начальный промпт после `--`
// доходил до claude одним первым словом (E21)
const quote = (a) => (shell && /[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
let out = `${run}/runs/${role}-${stamp}.json`;
let rc;

// ── движок и модель роли ─────────────────────────────────────────────────────
// scripts/pipeline/models.json основного клона: правка действует сразу во всех worktree
// задач, без переустановки и коммита. В лёгком профиле поля из light заменяют основные.
// --model или -m после `--` важнее конфига.
const light = /^Профиль:\s*лёгкий/m.test(readOr(`${run}/task.md`));
const mainRoot = path.dirname(path.resolve(git('rev-parse', '--git-common-dir').stdout.trim()));
const modelsFile = path.join(mainRoot, 'scripts', 'pipeline', 'models.json');
let models;
try {
  models = JSON.parse(readFileSync(modelsFile, 'utf8'));
} catch (e) {
  die(`${modelsFile}: ${e.message}`);
}
const roleCfg = models.roles?.[role];
if (!roleCfg) die(`${modelsFile}: нет роли ${role}`);
const cfg = { ...roleCfg, ...(light ? roleCfg.light : {}) };
const engine = cfg.engine || 'claude';
if (!['claude', 'codex', 'kimi'].includes(engine)) die(`${modelsFile}: движок ${engine} у ${role} — нужен claude, codex или kimi`);
if (!cfg.model) die(`${modelsFile}: у ${role} нет model`);
if (engine === 'codex' && interactive) die(`${role} идёт в codex только headless; для интерактивной сессии поставьте ему engine claude в ${modelsFile}`);
const ownModel = ['--model', '-m'].map((f) => extra.indexOf(f)).find((i) => i !== -1);
const model = ownModel === undefined ? cfg.model : extra[ownModel + 1];
const effort = cfg.effort || 'high';
// Для claude и kimi; codex получает модель и effort своими флагами
const claudeModelArgs = [...(ownModel === undefined ? ['--model', model] : []), ...(extra.includes('--effort') ? [] : ['--effort', effort])];

const agent = readOr(`.claude/agents/${role}.md`).replace(/\r\n/g, '\n');
const agentFm = /^---\n[\s\S]*?\n---\n?/.exec(agent);

// E21: опечатка в пути heldout у панели исполнителя сняла бы с него запрет чтения
if (role === 'implementer' && !light) {
  const heldout = process.env.PIPELINE_HELDOUT_DIR;
  if (existsSync(`${run}/heldout`)) die(`${run}/heldout ещё в worktree: перенесите его и задайте PIPELINE_HELDOUT_DIR`);
  if (!heldout || !existsSync(heldout)) die(`полный профиль: PIPELINE_HELDOUT_DIR не задан или каталога нет (${heldout ?? ''})`);
}

// kimi — тот же Claude Code, направленный в Kimi: сохраняются агенты, хуки и JSON-итог.
// Эквивалент kimiclaude.bat без интерактивного выбора модели, который съел бы brief из stdin.
if (engine === 'kimi') {
  if (!process.env.KIMI_API_KEY) die(`${role}: задайте KIMI_API_KEY для запуска Kimi`);
  const kimiModel = model;
  Object.assign(env, {
    ANTHROPIC_MODEL: kimiModel,
    CLAUDE_CONFIG_DIR: path.join(homedir(), '.claude-kimi'),
    ANTHROPIC_BASE_URL: 'https://api.kimi.com/coding/',
    ANTHROPIC_API_KEY: process.env.KIMI_API_KEY,
    ANTHROPIC_AUTH_TOKEN: '',
    ANTHROPIC_DEFAULT_FABLE_MODEL: kimiModel,
    ANTHROPIC_DEFAULT_OPUS_MODEL: kimiModel,
    ANTHROPIC_DEFAULT_SONNET_MODEL: kimiModel,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: kimiModel,
    ANTHROPIC_SMALL_FAST_MODEL: kimiModel,
    CLAUDE_CODE_SUBAGENT_MODEL: kimiModel,
    CLAUDE_CODE_EFFORT_LEVEL: effort,
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: '1048576',
    CLAUDE_CODE_MAX_CONTEXT_TOKENS: '1048576',
  });
}

// codex: промпт агента + задание в stdin. Пользовательский конфиг (MCP, плагины) и коннекторы
// ChatGPT (почта, GitHub, Supabase…) отключены, субагентов нет: иначе запись мимо стража.
// Страж — тот же pipeline-guard.mjs, хук codex получает Bash и apply_patch. Хук задан
// в командной строке, поэтому доверие проекта и /hooks не нужны.
const CODEX_NOTE = `

## Как ты работаешь здесь
Ты запущен в codex exec, а не в Claude Code. Инструменты из текста выше: Read, Grep, Glob — чтение через shell (на Windows это PowerShell: Get-Content, rg, Get-ChildItem); Edit и Write — apply_patch. Субагентов нет: команды, которые текст поручает test-runner, запускай сам через shell. Каждый вызов проверяет хук pipeline-guard: отказ с причиной — правило конвейера, не обходи его другим способом.`;
const CODEX_HOOK = "hooks.PreToolUse=[{hooks=[{type='command',command='node .claude/hooks/pipeline-guard.mjs',timeout=60}]}]";

/** Итог codex exec --json: ошибка хода и время сброса лимита. */
function codexError(text) {
  const events = text.split('\n').flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  });
  // item.completed с type error — предупреждения (например, о хуке), не обрыв
  const failed = events.filter((e) => e.type === 'turn.failed' || e.type === 'error');
  if (!failed.length && events.some((e) => e.type === 'turn.completed')) return { error: null, resets: null };
  const msg = failed.map((e) => e.error?.message || e.message || '').join(' ');
  if (msg) process.stderr.write(`run-role: codex: ${msg}\n`);
  if (/usage limit|rate limit/i.test(msg)) {
    return { error: 'usage_limit_reached', resets: /try again (?:at|in) ([^.\n]+)/i.exec(msg)?.[1].trim() ?? null };
  }
  return { error: failed.length ? 'turn_failed' : 'нет turn.completed', resets: null };
}

if (engine === 'codex') {
  const prompt = `${agent.slice(agentFm?.[0].length ?? 0).trim()}${CODEX_NOTE}\n\n## Задание\n\n${readFileSync(briefFile, 'utf8')}`;
  const args = ['exec', '--json', '-C', root, '--ignore-user-config', '--disable', 'apps', '--disable', 'multi_agent',
    '-s', 'workspace-write', '-c', 'approval_policy=never', '-c', 'web_search=disabled',
    '-c', 'sandbox_workspace_write.network_access=true',
    ...(process.platform === 'win32' ? ['-c', 'windows.sandbox=elevated'] : []),
    '--dangerously-bypass-hook-trust', '-c', CODEX_HOOK,
    ...(ownModel === undefined ? ['-m', model] : []),
    '-c', `model_reasoning_effort=${effort}`,
    ...extra, '-'];
  // Песочница codex на Windows запускает команды от другого пользователя, и git отказывает
  // («dubious ownership»). Доверяем только корню этого worktree и только в процессе роли.
  Object.assign(env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory', GIT_CONFIG_VALUE_0: root });
  out = out.replace(/\.json$/, '.jsonl');
  const res = spawnSync('codex', args.map(quote), { input: prompt, env, shell, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  writeFileSync(out, res.stdout || '');
  if (res.stderr) writeFileSync(out.replace(/\.jsonl$/, '.stderr.txt'), res.stderr);
  rc = res.status;
} else if (interactive) {
  rc = spawnSync('claude', ['--agent', role, ...claudeModelArgs, ...extra].map(quote), { stdio: 'inherit', env, shell }).status;
} else {
  const brief = readFileSync(briefFile, 'utf8');
  const budget = process.env.PIPELINE_BUDGET_USD || '3';
  const args = ['-p', '--agent', role, '--permission-mode', 'dontAsk', '--allowedTools', TOOLS[role],
    '--max-budget-usd', budget, '--output-format', 'json', ...claudeModelArgs, ...extra];
  const res = spawnSync('claude', args.map(quote), { input: brief, env, shell, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  writeFileSync(out, res.stdout || '');
  if (res.stderr) writeFileSync(out.replace(/\.json$/, '.stderr.txt'), res.stderr);
  rc = res.status;
}

// claude выходит с 0, даже если сессия оборвалась на лимите подписки (E20: 13 из 65
// стадий). Признак — is_error в итоговом JSON.
let error = null;
let resets = null;
if (engine === 'codex') {
  ({ error, resets } = codexError(readOr(out)));
} else if (!interactive) {
  let res = null;
  try {
    res = JSON.parse(readFileSync(out, 'utf8'));
  } catch {
    error = 'нет итогового JSON';
  }
  if (res?.is_error) {
    error = res.api_error || res.subtype || 'is_error';
    resets = String(res.result || '').match(/resets ([^·\n]+)/)?.[1].trim() ?? null;
  }
}

// ── проверки после стадии ────────────────────────────────────────────────────

const violations = [];
for (const [p, h] of dirty()) {
  if (before.get(p) === h) continue;
  const r = stageWriteAllowed(role, task, p);
  if (!r.ok) violations.push(`${p}: ${r.why}`);
}
for (const [f, h] of jsonBefore) {
  const p = `${run}/${f}`;
  if (!existsSync(p) || sha(p) === h) continue;
  try {
    JSON.parse(readFileSync(p, 'utf8'));
  } catch (e) {
    violations.push(`${p}: невалидный JSON (${e.message})`);
  }
}
if (testsBefore) {
  const after = testHashes();
  for (const p of new Set([...testsBefore.keys(), ...after.keys()])) {
    if (testsBefore.get(p) !== after.get(p)) violations.push(`${p}: тест изменён исполнителем`);
  }
}

// Документация: правки исполнителя записаны в журнал, перед ревью их согласовал аналитик
if (role === 'implementer') {
  const log = readOr(`${run}/doc_changes.md`);
  for (const [p, h] of dirty()) {
    if (before.get(p) !== h && isDocFile(p) && !mentioned(p, log)) {
      warnings.push(`${p}: правка документации не записана в ${run}/doc_changes.md`);
    }
  }
}
if (role === 'reviewer') {
  const review = readOr(`${run}/doc_review.md`);
  const lines = review.replace(/\\/g, '/').split('\n');
  for (const p of changedDocs()) {
    const verdict = lines.filter((l) => l.includes(p)).join(' ');
    if (!verdict) warnings.push(`${p}: правка документации не согласована аналитиком (${run}/doc_review.md)`);
    else if (/отклонен/i.test(verdict)) warnings.push(`${p}: правку документации аналитик отклонил — решите на гейте 2`);
  }
}

// Статус прошлого раунда за статус этой стадии не выдаём
const agentStatus = sha(statusFile) !== statusBefore ? readFileSync(statusFile, 'utf8').trim() : null;
const result = { role, task, rc, at: stamp, output: interactive ? null : out, engine, model, violations, warnings, agentStatus, error, resets };
writeFileSync(`${run}/status/${role}.run.json`, `${JSON.stringify(result, null, 2)}\n`);

for (const v of violations) process.stderr.write(`run-role: нарушение: ${v}\n`);
for (const w of warnings) process.stderr.write(`run-role: предупреждение: ${w}\n`);
if (error) process.stderr.write(`run-role: стадия не закончена: ${error}${resets ? `, лимит сбросится ${resets}` : ''}\n`);
process.stdout.write(`STAGE${'_'}DONE role=${role} rc=${rc} violations=${violations.length} warnings=${warnings.length}${error ? ` error=${error}` : ''} out=${path.posix.join(run, 'status', `${role}.run.json`)}\n`);
// 75 (EX_TEMPFAIL) — лимит подписки: перезапустить стадию после сброса; 4 — другая ошибка агента
const code = violations.length ? 3 : error === 'usage_limit_reached' ? 75 : error ? 4 : rc ?? 1;
process.exit(code);
