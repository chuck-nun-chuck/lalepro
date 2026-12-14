// AC-14, AC-15, AC-16: инструкция владельца и отсутствие реальных значений.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { read } from './lib.mjs';

/** Разделы `## ` README вне блоков кода: { title, body } (body — без самого заголовка). */
function sections() {
  const out = [];
  let fence = null;
  for (const line of read('mcp/README.md').split('\n')) {
    // Блок закрывает ограда того же символа и не короче открывающей.
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark) fence = fence === null ? mark : mark.startsWith(fence) ? null : fence;
    if (fence === null && line.startsWith('## ')) out.push({ title: line, body: '' });
    else if (out.length) out.at(-1).body += `${line}\n`;
  }
  return out;
}

function step(number) {
  const found = sections().find((s) => s.title.startsWith(`## ${number}.`));
  assert.ok(found, `нет шага «## ${number}.»`);
  return found.body;
}

test('AC-14: шаги — заголовки «## 1.» … «## 9.» по порядку', () => {
  const numbers = sections()
    .map((s) => /^## (\d+)\./.exec(s.title)?.[1])
    .filter(Boolean)
    .map(Number);
  assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

const marks = {
  1: ['Zero Trust', 'lalepro-mcp', 'lalepro-mcp.re-dish.com', 'http://mcp:8080'],
  2: [
    're-dish',
    '/opt/lalepro',
    'ghcr.io',
    'MCP_PUBLIC_URL',
    'SUPABASE_URL',
    'SUPABASE_PUBLISHABLE_KEY',
    'CLOUDFLARE_TUNNEL_TOKEN',
  ],
  3: ['DEPLOY_HOST', 'DEPLOY_USER', 'DEPLOY_SSH_KEY', '/health'],
  4: ['OAuth 2.1', 'DCR'],
  5: ['v080_agent_access.sql'],
  6: ['ChatGPT', 'Claude', 'https://lalepro-mcp.re-dish.com/mcp'],
  7: ['agent_clients', 'client_id'],
  8: ['DCR'],
};

for (const [number, expected] of Object.entries(marks)) {
  test(`AC-14: обязательные метки шага ${number}`, () => {
    const body = step(number);
    for (const mark of expected) assert.ok(body.includes(mark), `нет метки «${mark}»`);
  });
}

test('AC-14: шаг 4 — путь /oauth-consent без .html и включение DCR', () => {
  const body = step(4);
  assert.match(body, /\/oauth-consent(?![\w.\/-])/);
  assert.ok(!body.includes('/oauth-consent.html'), 'путь записан с .html');
  assert.match(body, /без\s+`?\.html`?/);
  assert.match(body, /включ/i);
});

test('AC-14: шаг 7 — enabled = true', () => {
  assert.match(step(7), /enabled\s*=\s*true/);
});

test('AC-14: шаг 8 — выключить DCR', () => {
  assert.match(step(8), /выключ/i);
});

test('AC-15: чек-лист приёмки в шаге 9', () => {
  // Пункт — строка «- [ ]» вместе с её продолжениями с отступом.
  const items = [];
  let open = false;
  for (const line of step(9).split('\n')) {
    if (/^\s*- \[ \]/.test(line)) {
      items.push(line);
      open = true;
    } else if (open && /^\s+\S/.test(line)) items[items.length - 1] += ` ${line.trim()}`;
    else open = false;
  }
  assert.ok(items.length >= 8, `пунктов чек-листа: ${items.length}, нужно не меньше 8`);
  assert.ok(items.some((item) => item.includes('already_applied')), 'нет пункта already_applied');
  assert.ok(items.some((item) => item.includes('ИИ-учител')), 'нет пункта об «ИИ-учителе»');
});

const forbidden = {
  UUID: /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  'e-mail': /[^\s@]+@[^\s@]+\.[a-z]{2,}/,
  JWT: /eyJ[\w-]{10,}/,
  'publishable-ключ Supabase': /sb_publishable_\w+/,
  'secret-ключ Supabase': /sb_secret_\w+/,
};

for (const file of ['mcp/README.md', 'mcp/.env.example', 'mcp/compose.yml', 'mcp/Dockerfile']) {
  test(`AC-16: в ${file} нет реальных значений`, () => {
    const text = read(file);
    for (const [name, pattern] of Object.entries(forbidden)) {
      assert.ok(!pattern.test(text), `найдено: ${name}`);
    }
    const addresses = (text.match(/\b\d{1,3}(\.\d{1,3}){3}\b/g) ?? []).filter(
      (ip) => ip !== '127.0.0.1' && ip !== '0.0.0.0',
    );
    assert.deepEqual(addresses, [], 'найдены IPv4-адреса');
    // Слово service_role можно только в пояснении: ни переменной, ни значения с ним.
    assert.doesNotMatch(text, /(\w_service_role|service_role_\w|service_role\s*=)/i);
  });
}
