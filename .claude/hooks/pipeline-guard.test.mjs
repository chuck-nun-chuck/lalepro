// Проверки стража на настройках этого проекта: node --test .claude/hooks/pipeline-guard.test.mjs
// Заготовка из home. Допишите случаи под свои пути и команды из scripts/pipeline/project.mjs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import { TEST_FILES, decide, writeAllowed } from './pipeline-guard.mjs';

const ROOT = process.platform === 'win32' ? 'C:\\proj' : '/proj';
const env = (role) => ({ PIPELINE_ROLE: role, PIPELINE_TASK_ID: 't1', CLAUDE_PROJECT_DIR: ROOT });
const call = (tool, tool_input) => ({ tool_name: tool, tool_input, cwd: ROOT });
// Пример пути по глобу: ** и * заменяются на x
const sample = (glob) => glob.replace(/\*\*/g, 'x').replace(/\*/g, 'x');

test('тесты проекта меняет только test-author', () => {
  assert.ok(TEST_FILES.length > 0, 'TEST_FILES пуст');
  for (const g of TEST_FILES) {
    const p = sample(g);
    assert.equal(writeAllowed('implementer', 't1', p).ok, false, p);
    assert.equal(writeAllowed('test-author', 't1', p).ok, true, p);
  }
});

test('конфигурацию конвейера никто не меняет', () => {
  for (const role of ['implementer', 'spec-author', 'test-author']) {
    for (const p of ['.claude/settings.json', 'scripts/pipeline/project.mjs', 'docs/pipeline/checklists/general.md']) {
      assert.equal(writeAllowed(role, 't1', p).ok, false, `${role}: ${p}`);
    }
  }
});

test('ревьюер пишет только review.json и не запускает произвольное', () => {
  assert.equal(writeAllowed('reviewer', 't1', '.pipeline/t1/review.json').ok, true);
  assert.equal(writeAllowed('reviewer', 't1', 'README.md').ok, false);
  assert.equal(decide(call('Bash', { command: 'rm -rf .' }), env('reviewer')).ok, false);
  assert.equal(decide(call('Bash', { command: 'git checkout master' }), env('reviewer')).ok, false);
});

test('без PIPELINE=1 страж ничего не блокирует, в конвейере блокирует кодом 2', () => {
  const script = fileURLToPath(new URL('./pipeline-guard.mjs', import.meta.url));
  const input = JSON.stringify(call('Write', { file_path: `${ROOT}/.claude/settings.json` }));
  const { PIPELINE: _drop, ...base } = process.env;
  assert.equal(spawnSync(process.execPath, [script], { input, env: base }).status, 0);
  assert.equal(spawnSync(process.execPath, [script], { input, env: { ...base, PIPELINE: '1', ...env('implementer') } }).status, 2);
});

test('lalepro: команды проверки из корня', () => {
  for (const command of [
    'python -m unittest test_engine test_agent_bridge',
    'python -m unittest -v tests/t3/test_plan.py',
    'python -m unittest supabase/test_v043_agent.py',
    'node test_agent_voice.js',
    'node supabase/test_v042_web.js',
    'node --test tests/t3/plan.test.mjs',
    'node --test "tests/**/*.test.mjs"',
    'python -m unittest test_teacher_report test_learning_backup',
    'python -m unittest discover -s supabase -p "test_backup*.py"',
    'python -m unittest discover -s supabase/personal -p test_personal_backup_v2.py',
    'node --test google-bridge/export-core.test.mjs supabase/functions/lalepro-al2-auth/auth.test.mjs qa/e46-fixture.test.mjs',
    'node --test mcp/*.test.mjs mcp/widget/*.test.mjs',
    'node --test personal/oauth/consent.test.mjs',
  ]) {
    assert.equal(decide(call('Bash', { command }), env('test-runner')).ok, true, command);
  }
  for (const command of ['python engine.py plan', 'node -e "1"', 'python -m unittest test_engine; rm -rf .', 'npm test']) {
    assert.equal(decide(call('Bash', { command }), env('test-runner')).ok, false, command);
  }
});

test('lalepro: docs/ — код, Markdown — документация, релизы и тесты под охраной', () => {
  assert.equal(writeAllowed('implementer', 't1', 'docs/app.js').ok, true);
  assert.equal(writeAllowed('implementer', 't1', 'engine.py').ok, true);
  assert.equal(writeAllowed('implementer', 't1', 'personal/learning/app.js').ok, true);
  assert.equal(writeAllowed('implementer', 't1', 'teacher_report.py').ok, true);
  assert.equal(writeAllowed('implementer', 't1', 'mcp/server.mjs').ok, true);
  assert.equal(writeAllowed('implementer', 't1', 'personal/oauth/guards.js').ok, true);
  assert.equal(writeAllowed('implementer', 't1', 'supabase/personal/v080_agent_access.sql').ok, true);
  for (const p of ['test_engine.py', 'test_teacher_report.py', 'supabase/v041_fixture.json', 'sites/reader-v044b3/reader.test.mjs', 'tests/t1/test_x.py',
    'supabase/personal/test_personal_backup_v2.py', 'supabase/functions/lalepro-al2-auth/auth.test.mjs', 'google-bridge/export-core.test.mjs',
    'oauth-consent-dev/guards.test.mjs', 'mcp/server.test.mjs', 'mcp/widget/flow.test.mjs', 'personal/oauth/consent.test.mjs',
    'supabase/personal/v080_agent_access_test.sql', 'qa/v062-teacher.mjs', 'qa/v050-restore-test.py', 'qa/v055-owner-admission-test.sql']) {
    assert.equal(writeAllowed('implementer', 't1', p).ok, false, p);
  }
  for (const p of ['methodology.md', 'supabase/README-v041.md', 'qa/V065-RELEASE.md', 'oauth-issuer-spike/README.md']) {
    assert.equal(writeAllowed('spec-author', 't1', p).ok, true, p);
  }
  assert.equal(writeAllowed('spec-author', 't1', 'docs/app.js').ok, false);
  assert.equal(decide(call('Bash', { command: 'cp x.mjs google-bridge/export-core.test.mjs' }), env('implementer')).ok, false);
  assert.equal(decide(call('Bash', { command: 'rm qa/v062-teacher.mjs' }), env('implementer')).ok, false);
  assert.equal(decide(call('Bash', { command: 'python -c "open(\'test_engine.py\',\'w\')"' }), env('implementer')).ok, false);
});
