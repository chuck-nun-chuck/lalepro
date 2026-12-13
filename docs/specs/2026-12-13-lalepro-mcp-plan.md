# MCP-сервер LaLePro — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** MCP-сервер на Hetzner, через который ChatGPT и Claude проводят занятие LaLePro в виджете с кнопками, записывают результат в личную базу Supabase и дают аналитику.

**Architecture:** Сервер без состояния на Node 22 (`mcp/`): проверяет OAuth-токен Supabase, читает снимок
и пишет занятие через PostgREST с токеном владельца, а правила и аналитику берёт из тех же
`personal/web/engine.js` и `personal/learning/features.js`, что и приложение. Доступ агентских сессий
решает база: миграция `pilot_access()` и список `agent_clients`. Виджет — один HTML по стандарту MCP Apps.
Страница согласия OAuth — в личном приложении на Cloudflare Pages.

**Tech Stack:** Node 22 без npm-зависимостей (`node:http`, `node:vm`, `fetch`, `crypto.subtle`), `node --test`;
PostgreSQL/Supabase SQL; MCP (Streamable HTTP, JSON-ответы) + MCP Apps 2026-01-26; Docker Compose,
cloudflared, GHCR, GitHub Actions.

**Spec:** `docs/specs/2026-12-13-lalepro-mcp-design.md`

## Global Constraints

- Без npm-зависимостей и сборщиков в `mcp/` и виджете (GEN-04); Node 22.
- Своих копий правил нет: только `personal/web/engine.js` и `personal/learning/features.js` как есть (GEN-05).
- Коллекция всегда `ES-CAFE-A1`; владелец — только из токена; агент их не передаёт.
- Размер занятия `cap`: целое 5…100; без него — `cards_per_session` из настроек.
- Запись — только `public.lp_commit_session`; ключа service_role нет нигде.
- MCP принимает токен, только если: подпись ES256/RS256 по JWKS `https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1/.well-known/jwks.json`,
  `iss = https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1`, `aud = authenticated`, `role = authenticated`,
  `is_anonymous = false`, `exp > now`, `iat <= now + 30`, непустой строковый `client_id`.
- Адрес задаётся окружением: `MCP_PUBLIC_URL` (сейчас `https://lalepro-mcp.re-dish.com`), ресурс MCP — `${MCP_PUBLIC_URL}/mcp`.
- Виджет: `ui://lalepro/session.html`, mimeType `text/html;profile=mcp-app`, у инструмента `_meta.ui.resourceUri`
  и для ChatGPT `_meta["openai/outputTemplate"]` с тем же URI; без внешних загрузок.
- В логах — только время, метод/инструмент, код результата, длительность. Ни токенов, ни тел, ни `sub`.
- В репозитории и CI — только синтетические данные; реальные `client_id`, UUID, e-mail — только в окружении сервера и в базе.

## Review Focus

1. Занятие начато до полуночи по Мадриду, отправлено после — должно записаться датой начала (тест в задаче 5).
2. Между `start_session` и `finish_session` приложение записало своё занятие — владелец получает понятное
   «прогресс изменился, начните новое занятие», ничего не записано (задача 5).
3. Двойное нажатие оценки или двойная отправка — одна запись, второй раз `already_applied` (задачи 5, 7).
4. Настройки `direction: reverse` и `show_examples: false` — лицевая сторона русская, примеров нет (задача 5).
5. Истёк токен или нет сети при отправке из виджета — нажатия не теряются, есть кнопка «Отправить ещё раз» (задача 7).

---

### Task 0: Конвейер видит новые тесты

**Files:**
- Modify: `scripts/pipeline/project.mjs` (TEST_FILES, CHECKS, gate2)
- Modify: `.claude/hooks/pipeline-guard.test.mjs`
- Modify: `docs/pipeline/README.md` («Полный набор проверок»)

**Interfaces:** Produces: команды `node --test mcp/*.test.mjs` и `node --test personal/oauth/*.test.mjs` разрешены
стражу и входят в `gate2()`; файлы `mcp/**/*.test.mjs`, `personal/**/*.test.mjs`, `supabase/personal/*_test.sql` — тесты.

- [ ] **Step 1:** В guard-тест добавить: `node --test mcp/*.test.mjs` и `node --test personal/oauth/consent.test.mjs`
  разрешены test-runner; `writeAllowed('implementer','t1','mcp/server.test.mjs').ok === false`,
  `writeAllowed('implementer','t1','mcp/server.mjs').ok === true`.
- [ ] **Step 2:** `node --test .claude/hooks/pipeline-guard.test.mjs` — FAIL на новых случаях.
- [ ] **Step 3:** В `TEST_FILES` добавить `'mcp/**/*.test.mjs'`, `'personal/**/*.test.mjs'`; в последний regex
  `CHECKS` к списку папок добавить `mcp|personal`; в `gate2()` — проверку
  `node --test mcp/*.test.mjs personal/oauth/*.test.mjs`, только если папки существуют. README — та же строка.
- [ ] **Step 4:** guard-тест PASS; `node scripts/pipeline/gate2.mjs` (или ручной прогон checks) — зелёный.
- [ ] **Step 5:** Commit `chore(pipeline): тесты mcp/ и personal/oauth/ в конвейере`.

### Task 1: Доступ агентских сессий в базе

**Files:**
- Create: `supabase/personal/v080_agent_access.sql`
- Create: `supabase/personal/v080_agent_access_test.sql`
- Create: `.github/workflows/v080-agent-access.yml`

**Interfaces:**
- Produces: таблица `lalepro_private.agent_clients(client_id uuid primary key, label text not null, enabled boolean not null default false)`,
  без прав у `public, anon, authenticated`; новая `lalepro_private.pilot_access()` (та же сигнатура);
  `lalepro_private.change_learning_settings` отклоняет токен с `client_id` ошибкой `AGENT_SETTINGS_DENIED` (errcode `42501`).

- [ ] **Step 1: Тест.** Файл по образцу `v044f3_security_test.sql` (свой `begin … rollback`, синтетические UUID,
  `set_config('request.jwt.claims', …)`). Случаи, каждый — `raise exception` при нарушении:
  1. сессия приложения (без `client_id`, `oauth_client_id is null`) — читает `lp_learning`, коммитит, меняет настройки;
  2. сессия с `client_id` = включённый клиент и `auth.sessions.oauth_client_id` = тот же — читает, `lp_commit_session` даёт `applied`;
  3. та же сессия — `lp_change_learning_settings` падает с `AGENT_SETTINGS_DENIED`;
  4. `client_id` нет в `agent_clients` → `pilot_access()` false, `lp_learning` пусто, коммит `PILOT_ACCESS_DENIED`;
  5. клиент есть, `enabled=false` → то же;
  6. `client_id` в токене ≠ `oauth_client_id` сессии → то же;
  7. OAuth-сессия чужого владельца (не в `pilot_members`) → то же;
  8. сессия удалена из `auth.sessions` → то же;
  9. `authenticated` не может `select` из `lalepro_private.agent_clients`.
- [ ] **Step 2: Workflow** по образцу `.github/workflows/v055-personal.yml` (сервис `postgres:16`), шаги psql:
  `qa/v050-mock-auth.sql` → `supabase/personal/v044f3_schema.sql` → `supabase/personal/v044f31_seed.sql` →
  `supabase/personal/v050_settings_candidate.sql` → `supabase/personal/v080_agent_access.sql` →
  `supabase/personal/v080_agent_access_test.sql`. Триггер: push в ветки `feat/mcp*` и PR с изменениями в `supabase/personal/**`.
  Без миграции тест должен падать (проверить локальным Docker или первым прогоном CI без шага миграции).
- [ ] **Step 3: Миграция.** В транзакции: таблица; `create or replace function lalepro_private.pilot_access()`,
  где нынешнее условие сохраняется целиком, а пара `not (auth.jwt() ? 'client_id')` и `a.oauth_client_id is null`
  заменяется на «либо обе как сейчас, либо `auth.jwt()->>'client_id'` есть в `agent_clients` с `enabled`
  и равен `a.oauth_client_id::text`»; `create or replace` для `lalepro_private.change_learning_settings`
  с телом из `v050_settings_candidate.sql` без изменений плюс первой строкой проверка `client_id`. Права и `security definer` — как были.
- [ ] **Step 4:** CI зелёный.
- [ ] **Step 5:** Commit `feat(db): доступ агентских OAuth-сессий по списку agent_clients`.

### Task 2: Движок и аналитика в Node

**Files:**
- Create: `mcp/engine-host.mjs`
- Test: `mcp/engine-host.test.mjs`

**Interfaces:**
- Produces: `loadEngine(root = <корень репо>) → { plan, apply, validate, teacherAnalytics, teacherAdaptive, teacherAssignments, teacherCalendarWeek }` —
  функции из `personal/web/engine.js` + `personal/learning/features.js`, выполненных одним скриптом в `node:vm`-контексте
  (как `build.mjs` склеивает их в приложение). Для `features.js` контексту нужны только глобалы, которые он трогает при загрузке.

- [ ] **Step 1: Тест** на фикстуре: каталог `content/accepted/f4-v2/catalog_candidate_v2.json`, `settings.json`,
  `progress.example.json`, день `2026-12-13`:
  - `plan(c,s,p,day,'t1').first_pass.length === 6`, `new_count === 6`, все `direction === 'es-ru'`;
  - с `{...s, cards_per_session: 5}` — `first_pass.length === 2`, `attempt_cap === 5`;
  - `apply` занятия из 2 первых проходов (`known`, `unknown`) и повтора `unknown` (`pass: 2`) даёт `revision === 1`;
  - `teacherAssignments(c,s,p,day).lesson.first_pass === 6`;
  - файлы читаются из репозитория, а не из копии: тест подменяет `root` на временную папку с изменённым `engine.js` и видит изменение.
- [ ] **Step 2:** FAIL. **Step 3:** реализация. **Step 4:** `node --test mcp/engine-host.test.mjs` PASS.
- [ ] **Step 5:** Commit `feat(mcp): движок и аналитика приложения в Node`.

### Task 3: Проверка токена

**Files:**
- Create: `mcp/auth.mjs`
- Test: `mcp/auth.test.mjs`

**Interfaces:**
- Produces: `createVerifier({ issuer, fetch, now = () => Math.floor(Date.now()/1000), jwksTtlSec = 600 }) → { verify(authorizationHeader) → Promise<{ sub, clientId } | null> }`.
  Основа — `verify` из `supabase/functions/lalepro-al2-auth/auth.mjs`, но условия — из Global Constraints
  (`aud = authenticated`, обязательный `client_id`, без списков клиентов и владельцев). JWKS кешируется на `jwksTtlSec`,
  при неизвестном `kid` перечитывается один раз.

- [ ] **Step 1: Тест** (ключ ES256 через `crypto.subtle.generateKey`, подделанный `fetch` JWKS): верный токен → `{sub, clientId}`;
  `null` для: нет заголовка, не `Bearer`, чужая подпись, `alg: none`/`HS256`, чужой `iss`, `aud` ≠ `authenticated`,
  нет `client_id`, `role` ≠ `authenticated`, `is_anonymous: true`, истёк `exp`, `iat` в будущем > 30 с, неизвестный `kid`
  (после одного перечитывания JWKS); второй `verify` в пределах TTL не ходит за JWKS.
- [ ] **Step 2–4:** FAIL → реализация → `node --test mcp/auth.test.mjs` PASS.
- [ ] **Step 5:** Commit `feat(mcp): проверка OAuth-токена Supabase`.

### Task 4: Доступ к Supabase

**Files:**
- Create: `mcp/store.mjs`
- Test: `mcp/store.test.mjs`

**Interfaces:**
- Produces: `createStore({ origin, publishableKey, fetch }) → { loadSnapshot(token), commit(token, args) }`.
  - `loadSnapshot` → `{ catalogVersion, settings, progress, revision, cards }`: `GET /rest/v1/lp_learning?collection_id=eq.ES-CAFE-A1&select=catalog_version,settings,progress,revision`
    и `GET /rest/v1/lp_collections?collection_id=eq.ES-CAFE-A1&version=eq.<v>&select=document` (как `personal/learning/app.js:35-37`).
  - `commit(token, { catalogVersion, settingsRevision, session, cap })` → тело ответа RPC (`{status:'applied'|'already_applied', progress}`):
    `POST /rest/v1/rpc/lp_commit_session` с `p_collection, p_catalog_version, p_settings_revision, p_session, p_cap`.
  - Ошибки — `StoreError` с `code`: `AUTH_REQUIRED` (401/403 без кода), `PILOT_ACCESS_DENIED`, `STALE_REVISION`, `SNAPSHOT_CONFLICT`,
    `SESSION_ID_CONFLICT`, `LOAD_EXCEEDED`, `INVALID_EVENT` (и прочие коды из `commit_session` — по `message` ответа PostgREST),
    `NO_PROFILE` (пустой `lp_learning`; так же выглядит отказ RLS при чтении), `CATALOG_NOT_FOUND` (нет каталога нужной версии), `UPSTREAM_ERROR` (4xx с неизвестным кодом), `UPSTREAM_UNAVAILABLE` (сеть, 5xx, таймаут 15 с). Последние три и пояснение к `NO_PROFILE` — гейт 1, t8.
  - Заголовки: `apikey`, `Authorization: Bearer <token>`, `Accept-Profile`/`Content-Profile` не нужны; `cache: 'no-store'`, `redirect: 'error'`.

- [ ] **Step 1: Тест** с подделанным `fetch`: точные URL, заголовки и тело RPC; каждое отображение ошибок; токен не попадает
  ни в одно сообщение ошибки.
- [ ] **Step 2–4:** FAIL → реализация → PASS.
- [ ] **Step 5:** Commit `feat(mcp): чтение снимка и запись занятия через PostgREST`.

### Task 5: Инструменты

**Files:**
- Create: `mcp/tools.mjs`
- Test: `mcp/tools.test.mjs`

**Interfaces:**
- Consumes: `loadEngine` (Task 2), `createStore` (Task 4).
- Produces: `createTools({ engine, store, now = () => new Date(), newId = () => 'mcp-' + crypto.randomUUID() })` →
  `{ startSession(token, args), finishSession(token, args), learningReport(token, args) }`, каждый → `{ structuredContent, text }`
  или бросает `ToolError { code, message }` (сообщение — по-русски, что сказать владельцу).
  - `startSession({ cap? })`: `cap` целое 5…100 или нет; день — `localDay(now(), settings.timezone)` (своя функция в `tools.mjs` через `Intl.DateTimeFormat`, как `dayIn` в `engine.js`, но от переданного времени);
    настройки плана — `cap ? {...settings, cards_per_session: cap} : settings`. Выход:
    `{ session: { session_id, date, base_revision, catalog_version, settings_revision, cap: cap ?? null }, attempt_cap, due_count, new_count,
    show_examples, speech_locale: 'es-ES', rules, cards: [{ n, card_id, direction, type, front, back, examples }] }`,
    где для `es-ru` `front = text`, `back = meaning`, для `ru-es` наоборот; `examples` — массив из карточки или `[]`, если `show_examples` выключен.
  - `finishSession({ session, events })`: форма как в спецификации; свежий снимок; `engine.apply(cards, planSettings, progress, {session_id, date, base_revision, events})`
    до RPC (ошибка → `INVALID_EVENTS` с текстом движка); затем `store.commit`. Выход: `{ status: 'committed'|'already_applied', first_pass_counts,
    due_tomorrow, due_week }` — число пар со сроком `<= date+1` и `<= date+7` в вернувшемся прогрессе.
  - `learningReport({})`: `{ analytics, adaptive, assignments, week }` из функций `teacher*` на сегодняшний день; без `review_log`, `states`, `sessions`.

- [ ] **Step 1: Тест** на фикстуре Task 2 с подделанным `store`: план = `engine.plan`; `cap: 4` и `cap: 101` → `INVALID_ARGUMENTS`;
  Review Focus 1: `now` = 2026-12-13 23:59 Europe/Madrid при старте и 2026-12-14 00:05 при финише → коммит с `date: '2026-12-13'`;
  Review Focus 2: `store.commit` бросает `STALE_REVISION` → `ToolError` с этим кодом и текстом про новое занятие;
  Review Focus 3: ответ RPC `already_applied` → `status: 'already_applied'`; Review Focus 4: `direction: 'reverse'`, `show_examples: false` →
  `front` русский, `examples: []`; событие с карточкой вне плана → `INVALID_EVENTS` и `store.commit` не вызван;
  отчёт не содержит ключей `review_log`, `states`, `sessions`; пустой план → `cards: []`.
- [ ] **Step 2–4:** FAIL → реализация → PASS.
- [ ] **Step 5:** Commit `feat(mcp): инструменты start_session, finish_session, get_learning_report`.

### Task 6: HTTP-сервер MCP

**Files:**
- Create: `mcp/server.mjs` (обработчик), `mcp/main.mjs` (запуск `node:http`, окружение)
- Test: `mcp/server.test.mjs`

**Interfaces:**
- Consumes: Tasks 3, 5; виджет из Task 7 — `readWidget() → string` (до Task 7 — заглушка-HTML).
- Produces: `createHandler({ publicUrl, verifier, tools, readWidget, log }) → (Request) => Promise<Response>`; `main.mjs` читает
  `MCP_PUBLIC_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `PORT` (по умолчанию 8080) и падает при пустых.
  - `GET /health` → `200 {"ok":true}`; `GET /.well-known/oauth-protected-resource` (и `/.well-known/oauth-protected-resource/mcp`) →
    `{ resource: publicUrl + '/mcp', authorization_servers: [issuer], scopes_supported: ['openid'], bearer_methods_supported: ['header'] }`.
  - `POST /mcp`: без валидного токена — `401` и `WWW-Authenticate: Bearer resource_metadata="<publicUrl>/.well-known/oauth-protected-resource"`;
    JSON-RPC: `initialize` (версии как в `auth.mjs`, `capabilities: { tools: {}, resources: {} }`), `ping`, `tools/list`, `tools/call`,
    `resources/list`, `resources/read` (`ui://lalepro/session.html`, `text/html;profile=mcp-app`), уведомления → `202`; тело > 256 КБ → `413`.
  - `tools/list`: `start_session` (`_meta.ui.resourceUri` и `_meta["openai/outputTemplate"]`, `readOnlyHint: true`), `finish_session`
    (`readOnlyHint: false`, `idempotentHint: true`), `get_learning_report` (`readOnlyHint: true`); схемы входа — `additionalProperties: false`.
  - `tools/call`: результат `{ structuredContent, content: [{type:'text', text}] }`; `ToolError` → `{ isError: true, content: [{type:'text', text: code + ': ' + message}] }`.
  - `log({ method, tool, status, ms })` — единственный вывод.

- [ ] **Step 1: Тест** (поддельные `verifier`/`tools`): 401 с точным `WWW-Authenticate`; метаданные; `tools/list` с `_meta`; `resources/read` с mimeType;
  неизвестный инструмент → JSON-RPC `-32602`; `413`; уведомление → `202`; лог-строки не содержат токена, `sub` и тела (проверить по захваченному `log`).
- [ ] **Step 2–4:** FAIL → реализация → PASS.
- [ ] **Step 5:** Commit `feat(mcp): HTTP-сервер MCP`.

### Task 7: Виджет занятия

**Files:**
- Create: `mcp/widget/flow.js` (логика занятия без DOM), `mcp/widget/session.html` (разметка, стиль, мост MCP Apps)
- Modify: `mcp/server.mjs` — `readWidget()` отдаёт `session.html` с встроенным `flow.js`
- Test: `mcp/widget/flow.test.mjs`

**Interfaces:**
- Produces: `createFlow(startResult) → { current(), reveal(), rate(rating), done(), events(), summary() }` в `flow.js`
  (скрипт без модулей; в тесте загружается через `node:vm`). Порядок: первый проход по `cards`; затем повтор
  карточек с `hard`/`unknown` в исходном порядке, пока `events().length < attempt_cap`; `rate` до `reveal` и повторный `rate`
  по той же карточке игнорируются.
- Мост — простой `postMessage` JSON-RPC без библиотек: `ui/initialize` (`protocolVersion: '2026-01-26'`) → `ui/notifications/initialized`;
  план — из `ui/notifications/tool-result` (`structuredContent`); отправка — `tools/call` `finish_session`; итог агенту — `ui/message`
  `{ role: 'user', content: { type: 'text', text: 'Занятие записано: знаю N, с трудом N, не знаю N.' } }`;
  размер — `ui/notifications/size-changed`; ответ `{}` на `ui/resource-teardown`.
- Экран: лицевая сторона → «Показать ответ» → обратная + примеры → «Знаю / С трудом / Не знаю»; счётчик `n / всего`;
  в конце — итог; при ошибке `finish_session` — текст ошибки и «Отправить ещё раз» с теми же событиями (Review Focus 5);
  при `cards: []` — «На сегодня карточек нет».

- [ ] **Step 1: Тест `flow`:** первый проход + повтор; `attempt_cap` ограничивает повтор; Review Focus 3 — двойной `rate` даёт одно событие;
  `events()` проходит `engine.apply` из Task 2 на фикстуре (интеграция).
- [ ] **Step 2–4:** FAIL → реализация → PASS.
- [ ] **Step 5: Ручная проверка** в браузере: `mcp/widget/session.html` с тестовой страницей-хостом (временный файл вне репозитория),
  которая отвечает на `ui/initialize` и шлёт `tool-result` с планом фикстуры; пройти занятие, увидеть `tools/call` с событиями.
- [ ] **Step 6:** Commit `feat(mcp): виджет занятия MCP Apps`.

### Task 8: Страница согласия OAuth в личном приложении

**Files:**
- Create: `personal/oauth/guards.js`, `personal/oauth/consent.js`, `personal/oauth/consent.html`
- Modify: `personal/learning/build.mjs` — в `--personal`-сборку плоскими файлами `oauth-consent.html`, `oauth-guards.js`, `oauth-consent.js`
  (сборка пишет только плоские файлы); они попадают в `SHA256SUMS` и `release.json` как остальные
- Test: `personal/oauth/consent.test.mjs`

**Interfaces:**
- Основа — `oauth-consent-dev/` (тот же поток: `authorization_id` → вход → детали → разрешить/отклонить → безопасный редирект), отличия:
  - проект — личный (`API` и `KEY` из `personal/learning/app.js`);
  - разрешённые callback — константа `ALLOWED_CALLBACKS = ['https://chatgpt.com/connector_platform_oauth_redirect', 'https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']`;
    неизвестный — отказ с показом этого URI (чтобы владелец добавил его отдельной правкой);
  - вход — тот же, что в приложении, запрет `@lalepro.example`; списка тестовых пользователей нет (решает база);
  - страница показывает имя клиента и callback и кнопки «Разрешить» / «Отклонить».
- [ ] **Step 1: Тест** `guards.js` (через `node:vm`): `authId`, `allowedScope`, `checkDetails` с каждым разрешённым callback и с чужим,
  `safeRedirect` — те же случаи, что `oauth-consent-dev/guards.test.mjs`, но для списка callback.
- [ ] **Step 2–4:** FAIL → реализация → PASS; `node personal/learning/build.mjs <tmp> --personal` собирается, в `SHA256SUMS` есть три новых файла.
- [ ] **Step 5:** Commit `feat(personal): страница согласия OAuth для коннекторов`.

### Task 9: Образ, Compose, выкладка и инструкция владельца

**Files:**
- Create: `mcp/Dockerfile`, `mcp/compose.yml`, `.github/workflows/mcp.yml`, `mcp/README.md`

**Interfaces:**
- `Dockerfile`: `node:22-alpine`, копирует `mcp/`, `personal/web/engine.js`, `personal/learning/features.js` в те же относительные пути,
  `USER node`, `CMD ["node","mcp/main.mjs"]`, `HEALTHCHECK` на `/health`.
- `compose.yml` (проект `lalepro`, на VPS в `/opt/lalepro`): сервисы `mcp` (`ghcr.io/chuck-nun-chuck/lalepro-mcp:${TAG:-master}`,
  без `ports`, `restart: unless-stopped`, `env_file: .env`) и `cloudflared` (`tunnel --no-autoupdate run`, `TUNNEL_TOKEN` из `.env`
  с ошибкой при пустом, как в `docker-compose.prod.yml` re-dish).
- `mcp.yml`: на push в `master` при изменениях в `mcp/**`, `personal/web/engine.js`, `personal/learning/features.js` —
  `node --test mcp/*.test.mjs`, сборка и push образа в GHCR, выкладка по SSH (`docker compose pull && up -d` в `/opt/lalepro`)
  с секретами репозитория `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`; на PR — только тесты и сборка образа.
- `README.md` — шаги владельца по порядку: туннель `lalepro-mcp` в Cloudflare Zero Trust с hostname `lalepro-mcp.re-dish.com` → `http://mcp:8080`;
  `.env` на сервере; секреты GitHub; Supabase: включить OAuth 2.1-сервер, путь авторизации `/oauth-consent` (без `.html`: Pages отвечает 308 на `.html`) личного сайта, включить DCR;
  применить `v080_agent_access.sql`; подключить коннектор в ChatGPT и Claude; добавить их `client_id` в `agent_clients` (`enabled = true`);
  выключить DCR; чек-лист приёмки из спецификации («Проверка»).
- [ ] **Step 1:** `docker build -f mcp/Dockerfile .` и `docker run` с тестовым окружением: `/health` → 200 (если Docker недоступен — в CI).
- [ ] **Step 2:** `docker compose -f mcp/compose.yml config` без ошибок и без `ports`.
- [ ] **Step 3:** Commit `feat(mcp): образ, Compose, выкладка и инструкция`.

### Task 10: Приёмка владельцем (не код)

- [ ] Владелец проходит шаги `mcp/README.md` и чек-лист приёмки из спецификации; итог — `qa/V080-MCP.md` по образцу `qa/V060AL*.md`:
  только булевы итоги, без токенов, UUID и e-mail.
