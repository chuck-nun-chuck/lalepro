// Логика стража конвейера (home/docs/pipeline/README.md). Общая для всех проектов:
// всё проектное — пути тестов, документов, команды проверки — приходит из
// scripts/pipeline/project.mjs через createGuard(project).
//
// Хук — .claude/hooks/pipeline-guard.mjs: он подключает этот файл и конфиг проекта.
// Файл ставит home/pipeline/install.mjs; правьте его в home, не в проекте.

import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Роли ядра. Проектные субагенты (только чтение) добавляются из project.SUBAGENTS. */
export const CORE_ROLES = [
  'product-owner', 'researcher',
  'spec-author', 'spec-critic', 'test-author', 'implementer', 'reviewer',
  'test-runner', 'Explore',
];

const WRITE_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const META = /[;&|<>`$\n\r]/;
const PROTECTED = ['.claude/**', '.git/**', '.github/**', 'docs/pipeline/**', 'scripts/pipeline/**'];
const PIPELINE_CONFIG = /\.claude\/|\.github\/|scripts\/pipeline\/|docs\/pipeline\//;

// ── пути ─────────────────────────────────────────────────────────────────────

export function toSlash(p) {
  let s = String(p).replace(/\\/g, '/');
  const m = /^\/([a-zA-Z])\//.exec(s); // /c/Users/... из Git Bash
  if (m) s = `${m[1]}:/${s.slice(3)}`;
  return s;
}

/** Путь относительно корня проекта в виде a/b/c, или null, если он вне проекта. */
export function relToRoot(p, root) {
  if (!p) return '';
  const r = path.posix.normalize(toSlash(root)).replace(/\/+$/, '');
  let a = toSlash(p);
  const absolute = a.startsWith('/') || /^[a-zA-Z]:\//.test(a);
  a = path.posix.normalize(absolute ? a : `${r}/${a}`);
  const caseInsensitive = /^[a-zA-Z]:/.test(r);
  const A = caseInsensitive ? a.toLowerCase() : a;
  const R = caseInsensitive ? r.toLowerCase() : r;
  if (A === R) return '.';
  if (!A.startsWith(`${R}/`)) return null;
  return a.slice(r.length + 1);
}

/** Глоб с ** и * в регулярку. */
export function globRe(pattern) {
  const re = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\/?/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${re}$`);
}

const matches = (rel, patterns) => patterns.some((p) => globRe(p).test(rel));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── страж для проекта ────────────────────────────────────────────────────────

export function createGuard(project) {
  const TEST_FILES = project.TEST_FILES ?? [];
  const DOC_FILES = project.DOC_FILES ?? [];
  const CHECKS = project.CHECKS ?? [];
  const TEST_SHELL = project.TEST_SHELL ?? null;
  const SUBAGENTS = project.SUBAGENTS ?? [];
  const ROLES = [...CORE_ROLES, ...SUBAGENTS];
  // cd в папку проекта: backend, ../frontend, "C:/…/proj/bot", /home/…/backend
  const CD_TARGET = new RegExp(`(^|[\\\\/])(${(project.CD_DIRS ?? []).map(escapeRe).join('|') || '(?!)'})[\\\\/]?$`);

  const isDocFile = (rel) => matches(rel, DOC_FILES) && !matches(rel, PROTECTED);
  const isEnvFile = (rel) => /(^|\/)\.env[^/]*$/.test(rel);

  // ── что можно писать ───────────────────────────────────────────────────────

  /** Можно ли роли role в задаче task менять файл rel (путь от корня). */
  function writeAllowed(role, task, rel) {
    if (rel === null) return { ok: false, why: 'запись вне репозитория' };
    if (matches(rel, PROTECTED) || isEnvFile(rel)) return { ok: false, why: `файл ${rel} конвейер не меняет` };

    const run = `.pipeline/${task}`;
    if (rel === `${run}/status/${role}.json`) return { ok: true };

    const inPipeline = rel.startsWith('.pipeline/');
    const own = (list) => (matches(rel, list) ? { ok: true } : { ok: false, why: `роль ${role} пишет только в: ${list.join(', ')}` });

    switch (role) {
      case 'product-owner':
        // эпик: решения, spike, черновики issues, task.md для задач конвейера
        return own(['docs/specs/**', '.pipeline/*/task.md', `${run}/**`]);
      case 'researcher':
        return own(['docs/research/**']);
      case 'spec-author':
        // аналитик: спецификация, согласование правок документации и сами документы
        return own([`${run}/spec.md`, `${run}/handoff.md`, `${run}/doc_review.md`, ...DOC_FILES]);
      case 'spec-critic':
        return own([`${run}/spec_review.json`, `${run}/tests_review.json`]);
      case 'test-author':
        return own([...TEST_FILES, `${run}/tests_manifest.json`, `${run}/heldout/**`, `${run}/handoff.md`]);
      case 'implementer':
        if (inPipeline) return own([`${run}/impl_log.md`, `${run}/handoff.md`, `${run}/doc_changes.md`]);
        if (matches(rel, TEST_FILES)) return { ok: false, why: `тесты меняет только test-author: ${rel}` };
        return { ok: true };
      case 'reviewer':
        return own([`${run}/review.json`]);
      default:
        return { ok: false, why: `роль ${role} ничего не пишет` };
    }
  }

  /**
   * Роли, которые этот агент вызывает субагентами. Их записи после стадии
   * засчитываются ему: product-owner поручает исследование researcher.
   */
  const DELEGATES = { 'product-owner': ['researcher'] };

  /** Можно ли файл rel изменить на стадии роли role, с учётом её субагентов. */
  function stageWriteAllowed(role, task, rel) {
    const r = writeAllowed(role, task, rel);
    if (r.ok) return r;
    for (const d of DELEGATES[role] || []) if (writeAllowed(d, task, rel).ok) return { ok: true };
    return r;
  }

  // ── какие команды можно запускать ──────────────────────────────────────────

  const GIT_C = '(-C ("[^"]*"|\'[^\']*\'|\\S+) )?';
  const GIT_READ = new RegExp(`^git ${GIT_C}(diff|log|show|status|ls-files)( |$)`);
  // Get-Content, Get-ChildItem, Select-String — чтение в PowerShell: это shell codex на Windows
  const EXPLORE = new RegExp(`^(ls|cat|head|tail|wc|grep|rg|Get-Content|Get-ChildItem|Select-String|git ${GIT_C}(log|show|diff|status|ls-files|grep))( |$)`, 'i');
  const readOnly = (c) => !META.test(c) && (EXPLORE.test(c) || (/^find /.test(c) && !/-(exec|execdir|delete|ok|fprint)/.test(c)));
  const CD = /^cd ("[^"]*"|'[^']*'|\S+)$/;
  /** Чтение issues и PR без изменений: gh issue view 148, gh pr list --state open. */
  const GH_READ = /^gh (issue|pr) (view|list)( |$)/;

  /**
   * Цепочка «[cd <папка> && ]a && b && …», где каждое звено проходит allowed().
   * Конвейеры, перенаправления, подстановки и «;» запрещены.
   */
  function chainAllowed(cmd, allowed) {
    const parts = cmd.trim().split(/\s+&&\s+/);
    if (parts.some((p) => !p || META.test(p))) return false;
    const first = CD.exec(parts[0]);
    if (first) {
      if (!CD_TARGET.test(first[1].replace(/^["']|["']$/g, ''))) return false;
      parts.shift();
    }
    return parts.length > 0 && parts.every(allowed);
  }

  const isOneCheck = (c) => CHECKS.some((re) => re.test(c));

  /** Команды проверки, при желании после cd в папку проекта и цепочкой через &&. */
  function isCheckCommand(cmd) {
    return chainAllowed(cmd, isOneCheck);
  }

  function bashAllowed(role, task, cmd, heldoutDir) {
    const c = cmd.trim();
    const readOnlyGit = chainAllowed(c, (p) => GIT_READ.test(p) || isOneCheck(p));

    switch (role) {
      case 'test-runner':
        return isCheckCommand(c) ? { ok: true } : { ok: false, why: 'test-runner запускает только команды проверки проекта (CHECKS в scripts/pipeline/project.mjs)' };
      case 'reviewer':
      case 'test-author':
        return isCheckCommand(c) || readOnlyGit
          ? { ok: true }
          : { ok: false, why: 'разрешены только команды проверки и git diff/log/show/status' };
      case 'product-owner':
        return chainAllowed(c, (p) => GH_READ.test(p) || GIT_READ.test(p))
          ? { ok: true }
          : { ok: false, why: 'product-owner только читает: gh issue|pr view|list и git log/show/diff/status; issues заводит владелец' };
      case 'Explore':
        return readOnly(c) ? { ok: true } : { ok: false, why: 'Explore только читает' };
      case 'spec-critic':
        // В Claude Code у критика нет Bash; в codex файлы читаются только через shell
        return readOnly(c)
          ? { ok: true }
          : { ok: false, why: 'spec-critic только читает: cat, rg, Get-Content, git diff/log/show — без конвейеров и перенаправлений' };
      case 'implementer': {
        if (/\bgit\s+(push|commit|reset|checkout|switch|restore|rebase|merge|stash|worktree|clean|tag|branch|am|cherry-pick|revert)\b/.test(c)) {
          return { ok: false, why: 'операции git выполняет оркестратор или человек' };
        }
        if (/\bgh\s/.test(c)) return { ok: false, why: 'issues и PR ведёт человек' };
        if (/heldout/.test(c) || (heldoutDir && toSlash(c).includes(toSlash(heldoutDir)))) {
          return { ok: false, why: 'отложенные тесты недоступны исполнителю' };
        }
        const touchesTests = TEST_SHELL ? TEST_SHELL.test(toSlash(c)) : false;
        const mutates = /(^|[\s;&|(])(sed|tee|mv|cp|rm|truncate|touch|chmod|perl|python3?|node|Set-Content|Add-Content|Clear-Content|Out-File|Remove-Item|Move-Item|Copy-Item|Rename-Item|New-Item)(\s|$)|>/i.test(c);
        if (touchesTests && mutates && !isCheckCommand(c)) return { ok: false, why: 'тесты нельзя менять через shell' };
        if (PIPELINE_CONFIG.test(toSlash(c)) && mutates) {
          return { ok: false, why: 'конфигурацию конвейера не меняют' };
        }
        return { ok: true };
      }
      default:
        return { ok: false, why: `роли ${role} shell не нужен` };
    }
  }

  // ── решение по одному вызову ───────────────────────────────────────────────

  // Проверяющие роли не читают рассуждений исполнителя: ревьюер и его субагенты
  const NO_PEEK = ['reviewer', ...SUBAGENTS];

  function decide(input, env) {
    const role = input.agent_type || env.PIPELINE_ROLE || '';
    const task = env.PIPELINE_TASK_ID || '';
    if (!ROLES.includes(role)) return { ok: false, why: `неизвестная роль «${role}»` };
    if (!/^[a-z0-9][a-z0-9-]*$/.test(task)) return { ok: false, why: 'PIPELINE_TASK_ID не задан или содержит лишние символы' };

    const root = env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
    const tool = input.tool_name || '';
    const ti = input.tool_input || {};
    const run = `.pipeline/${task}`;
    const target = ti.file_path || ti.notebook_path || ti.path || '';
    const rel = target ? relToRoot(target, root) : '';

    if (WRITE_TOOLS.has(tool)) return writeAllowed(role, task, rel);

    // codex правит файлы через apply_patch: пути — в заголовках патча
    if (tool === 'apply_patch') {
      const patch = String(ti.command || '');
      for (const m of patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) {
        const r = writeAllowed(role, task, relToRoot(m[1].trim(), root));
        if (!r.ok) return r;
      }
      return { ok: true };
    }
    // codex: коннекторы ChatGPT и субагенты обошли бы стража
    if (tool.startsWith('mcp__') || tool === 'spawn_agent') return { ok: false, why: `${tool} в конвейере недоступен` };

    if (tool === 'Read' || tool === 'Grep') {
      if (role === 'implementer') {
        const heldout = env.PIPELINE_HELDOUT_DIR;
        if (target && ((rel && rel.startsWith(`${run}/heldout`)) || (heldout && relToRoot(target, heldout) !== null))) {
          return { ok: false, why: 'отложенные тесты недоступны исполнителю' };
        }
      }
      if (NO_PEEK.includes(role) && rel === `${run}/impl_log.md`) {
        return { ok: false, why: 'проверяющие роли не читают рассуждения исполнителя' };
      }
      return { ok: true };
    }

    if (tool === 'Bash') {
      const cmd = String(ti.command || '');
      // E21: headless-сессия заканчивалась на «жду прогона», не дождавшись фоновой команды
      if (ti.run_in_background) return { ok: false, why: 'в конвейере команды только на переднем плане: фоновый результат в эту сессию не вернётся' };
      // E21: `> NUL` в Git Bash создал файл frontend/NUL, и стадия ревьюера провалилась
      if (/\d?>>?\s*NUL/i.test(cmd)) return { ok: false, why: 'в Git Bash `> NUL` создаёт файл NUL — пишите в /dev/null' };
      return bashAllowed(role, task, cmd, env.PIPELINE_HELDOUT_DIR);
    }

    return { ok: true };
  }

  return { ROLES, TEST_FILES, DOC_FILES, isDocFile, writeAllowed, stageWriteAllowed, isCheckCommand, decide };
}

/** Тело хука: вход PreToolUse из stdin, exit 0 — разрешить, 2 — заблокировать с причиной в stderr. */
export function runHook(guard) {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
    const r = guard.decide(input, process.env);
    if (r.ok) return 0;
    const role = input.agent_type || process.env.PIPELINE_ROLE || '?';
    process.stderr.write(`pipeline-guard[${role}]: ${r.why}\n`);
    return 2;
  } catch (e) {
    process.stderr.write(`pipeline-guard: внутренняя ошибка, вызов заблокирован: ${e && e.message}\n`);
    return 2;
  }
}
