// AC-6..AC-10: статические проверки mcp/compose.yml и mcp/.env.example.
// Число сервисов, значения по сервисам, command и ошибку при пустом токене
// проверяет диспетчер через docker compose config.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { read, uncomment } from './lib.mjs';

const compose = () => uncomment(read('mcp/compose.yml'));

function includes(text, ...expected) {
  for (const value of expected) assert.ok(text.includes(value), `нет «${value}»`);
}

test('AC-6: проект называется lalepro, есть сервисы mcp и cloudflared', () => {
  const text = compose();
  assert.match(text, /(^|[\s{,])["']?name["']?\s*:\s*[^\n#]*\blalepro(?![\w-])/m, 'нет name: lalepro');
  for (const name of ['mcp', 'cloudflared']) {
    assert.match(
      text,
      new RegExp(`(^|[\\s{,])["']?${name}["']?[ \\t]*:(?=[\\s{&*]|$)`, 'm'),
      `нет сервиса ${name}`,
    );
  }
});

test('AC-6: в mcp/compose.yml нет ключа ports', () => {
  for (const line of compose().split('\n')) {
    assert.doesNotMatch(line.replace(/\s#.*$/, ''), /(^|[\s{,-])["']?ports["']?\s*:/);
  }
});

test('AC-7: образ mcp — из GHCR с тегом ${TAG:-master}', () => {
  includes(compose(), 'ghcr.io/chuck-nun-chuck/lalepro-mcp', '${TAG:-master}');
});

test('AC-7: env_file .env и restart unless-stopped', () => {
  const text = compose();
  includes(text, 'env_file', 'unless-stopped');
  assert.match(text, /(^|[\s"'[{/:])\.env(?![\w.])/m, 'нет файла .env');
});

test('AC-8: образ cloudflared и --no-autoupdate', () => {
  includes(compose(), 'cloudflare/cloudflared:latest', '--no-autoupdate');
});

test('AC-8, AC-9: TUNNEL_TOKEN и CLOUDFLARE_TUNNEL_TOKEN', () => {
  const text = compose();
  assert.match(text, /(?<![A-Z_])TUNNEL_TOKEN/, 'нет TUNNEL_TOKEN');
  includes(text, 'CLOUDFLARE_TUNNEL_TOKEN');
});

test('AC-10: mcp/.env.example — ровно четыре имени с пустыми значениями', () => {
  const lines = read('mcp/.env.example')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  const names = lines.map((line) => {
    const match = /^([A-Z][A-Z0-9_]*)=(""|'')?(\s+#.*)?$/.exec(line);
    assert.ok(match, `строка не вида ИМЯ= с пустым значением: ${line.split('=')[0]}`);
    return match[1];
  });
  assert.deepEqual(names.sort(), [
    'CLOUDFLARE_TUNNEL_TOKEN',
    'MCP_PUBLIC_URL',
    'SUPABASE_PUBLISHABLE_KEY',
    'SUPABASE_URL',
  ]);
});
