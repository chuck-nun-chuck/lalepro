// AC-1, AC-2, AC-4: статические проверки Dockerfile и .dockerignore (без Docker).
// USER, точный CMD и состав образа проверяет диспетчер через docker inspect / docker run.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { read, uncomment } from './lib.mjs';

const dockerfile = () => uncomment(read('mcp/Dockerfile'));

/** Приближение правил .dockerignore: порядок строк, `!`, `*`, `**`, совпадение родителя. */
function ignored(path) {
  let excluded = false;
  for (const raw of read('.dockerignore').split('\n')) {
    let pattern = raw.trim();
    if (!pattern || pattern.startsWith('#')) continue;
    const negated = pattern.startsWith('!');
    if (negated) pattern = pattern.slice(1).trim();
    pattern = pattern.replace(/^(\.?\/)+/, '').replace(/\/+$/, '');
    const source = pattern
      .split(/(\*\*\/|\*\*|\*|\?)/)
      .map((part) => {
        if (part === '**/') return '(?:.*/)?';
        if (part === '**') return '.*';
        if (part === '*') return '[^/]*';
        if (part === '?') return '[^/]';
        return part.replace(/[.+^${}()|\\]/g, '\\$&');
      })
      .join('');
    const regexp = new RegExp(`^${source}$`);
    const parts = path.split('/');
    if (parts.some((_, i) => regexp.test(parts.slice(0, i + 1).join('/')))) excluded = !negated;
  }
  return excluded;
}

test('AC-1: mcp/Dockerfile начинается с FROM node:22-alpine', () => {
  const first = dockerfile()
    .split('\n')
    .find((line) => line.trim());
  assert.match(first, /^\s*FROM\s+node:22-alpine(\s|$)/i);
});

test('AC-2: Dockerfile называет точку входа mcp/main.mjs', () => {
  assert.ok(dockerfile().includes('mcp/main.mjs'), 'нет mcp/main.mjs');
});

test('AC-2: в Dockerfile есть HEALTHCHECK и адрес /health', () => {
  const text = dockerfile();
  assert.match(text, /^\s*HEALTHCHECK\s/im, 'нет инструкции HEALTHCHECK');
  assert.ok(text.includes('/health'), 'нет /health');
});

test('AC-4: корневой .dockerignore не пускает .env в контекст сборки', () => {
  for (const path of ['mcp/.env', '.env']) {
    assert.equal(ignored(path), true, `${path} попадает в контекст сборки`);
  }
});

test('AC-3, AC-4: .dockerignore не отсекает файлы, нужные образу', () => {
  for (const path of [
    'mcp/main.mjs',
    'mcp/server.mjs',
    'mcp/widget/session.html',
    'mcp/widget/flow.js',
    'personal/web/engine.js',
    'personal/learning/features.js',
  ]) {
    assert.equal(ignored(path), false, `${path} отсечён .dockerignore`);
  }
});
