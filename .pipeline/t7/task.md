# t7 — mcp/T3: проверка OAuth-токена Supabase

Issue: #7. Эпик: #4 (mcp).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Авторизация», «Приватность и логи»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Global Constraints и Task 3. Черновики задач: `docs/specs/2026-12-13-mcp-issues.md`.
Зависит от: —
Профиль: полный (авторизация и токены агентов)

## Текст задачи

## Задача

Эпик: #4. Профиль: полный (авторизация и токены агентов).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Авторизация», «Приватность и логи»;
план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Global Constraints и Task 3.

### Что сделать
`mcp/auth.mjs`: `createVerifier({ issuer, fetch, now = () => Math.floor(Date.now()/1000),
jwksTtlSec = 600 }) → { verify(authorizationHeader) → Promise<{ sub, clientId } | null> }`.
Основа — `verify` из `supabase/functions/lalepro-al2-auth/auth.mjs`. Токен принимается, только если:
подпись ES256/RS256 по JWKS издателя (`<issuer>/.well-known/jwks.json`), `iss = issuer`,
`aud = authenticated`, `role = authenticated`, `is_anonymous = false`, `exp > now`,
`iat <= now + 30`, непустой строковый `client_id`. JWKS кешируется на `jwksTtlSec`, при
неизвестном `kid` перечитывается один раз.

### На что обратить внимание
- В отличие от AL.2 — без списков клиентов и владельцев в MCP: допуск решает база (T1).
- Токен приложения (без `client_id`) MCP не принимает.
- Токен и `sub` не попадают ни в исключения, ни в вывод.
- Издатель — личный проект (`API` в `personal/learning/app.js`); в тестах — синтетический издатель.

### Критерии приёмки
Тест `mcp/auth.test.mjs` (ключ ES256 из `crypto.subtle.generateKey`, подделанный `fetch` JWKS):
- [ ] верный токен → `{ sub, clientId }`;
- [ ] `null` для каждого случая: нет заголовка; не `Bearer`; чужая подпись; `alg: none`; `HS256`;
  чужой `iss`; `aud` ≠ `authenticated`; нет `client_id`; `role` ≠ `authenticated`;
  `is_anonymous: true`; истёкший `exp`; `iat` в будущем больше чем на 30 с; неизвестный `kid`
  (после ровно одного перечитывания JWKS);
- [ ] второй `verify` в пределах TTL не обращается за JWKS.

### Проверка
`node --test mcp/auth.test.mjs`

## Уточнения владельца после заведения issue

Пусто — значит «нет».
