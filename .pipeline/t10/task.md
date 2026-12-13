# t10 — mcp/T6: HTTP-сервер MCP

Issue: #10. Эпик: #4 (mcp).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Инструменты», «Авторизация», «Приватность и логи», «Где лежит код»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 6. Черновики задач: `docs/specs/2026-12-13-mcp-issues.md`.
Зависит от: #7 (не влита в базовую ветку), #9 (не влита в базовую ветку)
Профиль: полный (MCP, авторизация, логи)

## Текст задачи

## Задача

Эпик: #4. Профиль: полный (MCP, авторизация, логи).
Зависит от: #7, #9.
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Инструменты», «Авторизация»,
«Приватность и логи», «Где лежит код»;
план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 6.

### Что сделать
- `mcp/server.mjs`: `createHandler({ publicUrl, verifier, tools, readWidget, log }) → (Request) => Promise<Response>`.
  - `GET /health` → `200 {"ok":true}` без авторизации.
  - `GET /.well-known/oauth-protected-resource` и `/.well-known/oauth-protected-resource/mcp` →
    `{ resource: publicUrl + '/mcp', authorization_servers: [issuer], scopes_supported: ['openid'],
    bearer_methods_supported: ['header'] }`.
  - `POST /mcp`: без валидного токена — `401` и
    `WWW-Authenticate: Bearer resource_metadata="<publicUrl>/.well-known/oauth-protected-resource"`;
    JSON-RPC `initialize` (версии как в `auth.mjs` AL.2, `capabilities: { tools: {}, resources: {} }`),
    `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`
    (`ui://lalepro/session.html`, `text/html;profile=mcp-app`); уведомления → `202`; тело > 256 КБ → `413`.
  - `tools/list`: `start_session` (`_meta.ui.resourceUri` и `_meta["openai/outputTemplate"]` с тем же
    URI, `readOnlyHint: true`), `finish_session` (`readOnlyHint: false`, `idempotentHint: true`),
    `get_learning_report` (`readOnlyHint: true`); схемы входа — `additionalProperties: false`.
  - `tools/call` → `{ structuredContent, content: [{ type: 'text', text }] }`; `ToolError` →
    `{ isError: true, content: [{ type: 'text', text: code + ': ' + message }] }`.
  - `log({ method, tool, status, ms })` — единственный вывод.
- `mcp/main.mjs`: запуск `node:http`; читает `MCP_PUBLIC_URL`, `SUPABASE_URL`,
  `SUPABASE_PUBLISHABLE_KEY`, `PORT` (по умолчанию 8080), при пустых обязательных — падает.
- `readWidget()` до T7 — заглушка-HTML.

### На что обратить внимание
- Токен проверяется до любого обращения к данным.
- Адрес только из окружения: в коде нет `lalepro-mcp.re-dish.com`.
- В логах — только время, метод/инструмент, код результата, длительность. Ни токена, ни тела, ни `sub`.

### Критерии приёмки
Тест `mcp/server.test.mjs` (поддельные `verifier` и `tools`):
- [ ] `POST /mcp` без токена → 401 с точным `WWW-Authenticate`;
- [ ] метаданные защищённого ресурса по обоим путям;
- [ ] `tools/list` содержит три инструмента с `_meta` и подсказками, как выше;
- [ ] `resources/read` отдаёт виджет с mimeType `text/html;profile=mcp-app`;
- [ ] неизвестный инструмент → JSON-RPC ошибка `-32602`;
- [ ] тело > 256 КБ → `413`; уведомление → `202`;
- [ ] `ToolError` → `isError: true` с текстом `code: message`;
- [ ] захваченные строки `log` не содержат токена, `sub` и тела запроса.

### Проверка
`node --test mcp/*.test.mjs`

## Уточнения владельца после заведения issue

Пусто — значит «нет».
