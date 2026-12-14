// AC-11..AC-13: что названо в тексте workflow mcp. Берётся .github/workflows/mcp.yml;
// пока диспетчер его не положил — последний блок ```yaml с `name:` и `on:` из
// .pipeline/t13/impl_log.md. Условия заданий, permissions, needs, concurrency, повтор
// /health проверяют ревьюер и прогон CI на PR.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { exists, read, uncomment } from './lib.mjs';

function workflowText() {
  if (exists('.github/workflows/mcp.yml')) return read('.github/workflows/mcp.yml');
  assert.ok(exists('.pipeline/t13/impl_log.md'), 'нет ни .github/workflows/mcp.yml, ни impl_log.md');
  const fences = /^([ \t]*)(`{3,}|~{3,})[ \t]*ya?ml\b[^\n]*\n([\s\S]*?)^[ \t]*\2[`~]*[ \t]*$/gm;
  const block = [...read('.pipeline/t13/impl_log.md').matchAll(fences)]
    .map(([, indent, , body]) => body.replace(new RegExp(`^${indent}`, 'gm'), ''))
    .findLast((body) => /^["']?name["']?[ \t]*:/m.test(body) && /^["']?on["']?[ \t]*:/m.test(body));
  assert.ok(block, 'в impl_log.md нет блока ```yaml с workflow');
  return block;
}

/** Текст без строк-комментариев; продолжения строк shell склеены. */
const code = () => uncomment(workflowText()).replace(/\\[ \t]*\n[ \t]*/g, ' ');

function includes(text, ...expected) {
  for (const value of expected) assert.ok(text.includes(value), `нет «${value}»`);
}

test('AC-12: триггеры push в master и pull_request с нужными paths', () => {
  const text = code();
  assert.match(text, /\bpush\b/);
  includes(
    text,
    'pull_request',
    'master',
    'paths',
    'mcp/**',
    'personal/web/engine.js',
    'personal/learning/features.js',
    '.github/workflows/mcp.yml',
  );
});

test('AC-11: тесты mcp и виджета через node --test', () => {
  const text = code();
  assert.match(text, /\bnode\b[^\n]*\s--test\b/, 'нет node --test');
  includes(text, 'mcp/*.test.mjs', 'mcp/widget/*.test.mjs');
});

test('AC-11, AC-12: образ из mcp/Dockerfile, docker run, /health и тестовое окружение', () => {
  const text = code();
  assert.match(text, /\bdocker\s+(container\s+)?run\b/, 'нет docker run');
  includes(
    text,
    'mcp/Dockerfile',
    '/health',
    'https://mcp.example.test',
    'https://example.supabase.co',
    'test-publishable-key',
  );
});

test('AC-12: только разрешённые секреты', () => {
  const expressions = [...code().matchAll(/\$\{\{([\s\S]*?)\}\}/g)].map((m) => m[1]);
  const used = expressions.flatMap((expression) =>
    [...expression.matchAll(/\bsecrets(?:\.|\[\s*['"])(\w+)/gi)].map((m) => m[1].toUpperCase()),
  );
  const required = ['DEPLOY_HOST', 'DEPLOY_USER', 'DEPLOY_SSH_KEY'];
  const allowed = [...required, 'DEPLOY_SSH_HOST_KEY', 'GITHUB_TOKEN'];
  assert.deepEqual(used.filter((name) => !allowed.includes(name)), []);
  for (const name of required) assert.ok(used.includes(name), `нет секрета ${name}`);
});

test('AC-12, AC-16: в workflow нет ключей, токенов, UUID и адресов', () => {
  const text = workflowText();
  for (const [name, pattern] of Object.entries({
    'приватный ключ': /PRIVATE KEY-----\s*[A-Za-z0-9+/=]{20,}/,
    'ключ SSH': /ssh-(rsa|ed25519) AAAA[\w+/]{20,}/,
    'токен GitHub': /\b(ghp_|github_pat_)\w{10,}/,
    JWT: /eyJ[\w-]{10,}/,
    'ключ Supabase': /sb_(publishable|secret)_\w+/,
    UUID: /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  })) {
    assert.ok(!pattern.test(text), `найдено: ${name}`);
  }
  const addresses = (text.match(/\b\d{1,3}(\.\d{1,3}){3}\b/g) ?? []).filter(
    (ip) => ip !== '127.0.0.1' && ip !== '0.0.0.0',
  );
  assert.deepEqual(addresses, []);
});

test('AC-12: внешние Actions — только версии из раздела 3 спецификации', () => {
  const used = [
    ...code().matchAll(
      /(?:^|[\s{,-])["']?uses["']?[ \t]*:[ \t]*(?:&\S+[ \t]+)?["']?(docker:\/\/[^\s"',}]+|[\w.-]+\/[\w./-]*@[\w./-]+)/gm,
    ),
  ].map((m) => m[1]);
  const allowed = [
    'actions/checkout@v4',
    'actions/setup-node@v4',
    'docker/login-action@v3',
    'docker/metadata-action@v5',
    'docker/build-push-action@v6',
  ];
  assert.deepEqual(used.filter((name) => !allowed.includes(name)), []);
});

test('AC-13: GHCR, compose.yml и TAG в /opt/lalepro, pull, up -d, ожидание healthy', () => {
  const text = code();
  includes(text, 'ghcr.io', '/opt/lalepro', 'compose.yml', 'TAG=');
  for (const [what, pattern] of [
    ['pull', /(?<![\w-])pull(?![\w-])/],
    ['up -d', /\bup\b[^\n]*(\s-d\b|--detach\b|--wait\b)/],
    ['ожидание healthy', /\bhealthy\b|--wait\b/],
  ]) {
    assert.match(text, pattern, what);
  }
});
