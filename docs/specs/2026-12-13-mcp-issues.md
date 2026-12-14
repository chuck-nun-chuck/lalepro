# mcp — черновики эпика и задач

Дата: 2026-12-13
Статус: утверждены владельцем 2026-12-13
Заведены: эпик #4, T1 #5, T2 #6, T3 #7, T4 #8, T5 #9, T6 #10, T7 #11, T8 #12, T9 #13

Тела ниже совпадают с заведёнными issues: заглушки `#E`, `#T1`… заменены номерами, строка
«Зависит от:» в телах T5, T6, T7, T9 — как её вписал оркестратор.

Документ решений — дизайн `docs/specs/2026-12-13-lalepro-mcp-design.md` (согласован владельцем
2026-12-13); план — `docs/specs/2026-12-13-lalepro-mcp-plan.md`. Ссылки «Дизайн, …» указывают на
разделы дизайна, «План, Task N» — на задачи плана. Task 0 плана уже сделан оркестратором.

---

## Эпик

**Заголовок:** `mcp: MCP-сервер для занятий в ChatGPT и Claude`
**Метки:** `epic`, `mcp`

```markdown
## Эпик: MCP-сервер для занятий в ChatGPT и Claude

### Контекст
Владелец хочет заниматься испанским не только в личном приложении, но и в разговоре с ИИ-агентом
в ChatGPT или Claude. Прогресс один: занятие у агента и занятие в приложении — одна история
повторений в той же базе Supabase, запись — через ту же `lp_commit_session`.

Дизайн (согласован владельцем 2026-12-13): `docs/specs/2026-12-13-lalepro-mcp-design.md`.
План реализации: `docs/specs/2026-12-13-lalepro-mcp-plan.md`.

### Что делает эпик
- MCP-сервер на Node 22 без npm-зависимостей (`mcp/`) с тремя инструментами: `start_session`
  (план на сегодня одним вызовом), `finish_session` (результат одним вызовом, идемпотентно),
  `get_learning_report` (аналитика «ИИ-учителя»).
- Виджет MCP Apps: карточки с кнопками «Знаю / С трудом / Не знаю» прямо в чате; без виджета —
  то же занятие текстом.
- Доступ агентских OAuth-сессий в базе — только клиентам из списка `agent_clients`.
- Страница согласия OAuth в личном приложении.
- Образ в GHCR, Compose-проект `lalepro` с туннелем Cloudflare на VPS Hetzner, выкладка из Actions.

### Принятые решения
| Вопрос | Решение |
|---|---|
| Выдача карточек | Весь план одним вызовом, результат одним вызовом в конце (дизайн, «Подходы») |
| Как идёт занятие | Виджет MCP Apps; оценку ставит нажатие владельца, результат отправляет виджет, а не агент (дизайн, «Поток занятия») |
| Размер занятия | `cap` от 5 до 100, можно больше настроек; без `cap` — `cards_per_session` (дизайн, «Инструменты») |
| Язык и зависимости | Node 22, без npm-зависимостей и сборщиков (дизайн, «Где лежит код») |
| Авторизация | OAuth 2.1-сервер Supabase личного проекта, своего сервера авторизации нет; `aud=authenticated` — принятая дыра (дизайн, «Авторизация») |
| Доступ в базе | Только клиенты из `lalepro_private.agent_clients` с `enabled`; запись — только `lp_commit_session`; настройки агент не меняет (дизайн, «Доступ к данным») |
| Правила и аналитика | Те же `personal/web/engine.js` и `personal/learning/features.js`, без копий (дизайн, «Движок и аналитика») |
| Вход в приложение | Отключает коннекторы — принято как ограничение (дизайн, «Авторизация») |
| Адрес | `lalepro-mcp.re-dish.com`, пока; задаётся окружением (дизайн, «Где лежит код») |

### Сквозные правила
- Тесты: `node --test`, без сети и без Supabase, только синтетические данные (каталог,
  `settings.json`, `progress.example.json`). SQL — свой `begin … rollback` с синтетическими UUID.
- Тесты пишет test-author; старые тесты в `qa/` меняет тоже он, по задаче, которая их задевает.
- Тексты для владельца (ошибки инструментов, виджет, страница согласия) — по-русски, как в приложении.
  Комментарии в коде — как в файле-основе (`auth.mjs`, `oauth-consent-dev/`).
- В issues, коде, тестах, логах и CI — ни `client_id`, ни UUID, ни e-mail, ни токенов владельца.
- Профиль всех задач — полный.

### Задачи
- [ ] #5 — `feat(db)`: доступ агентских OAuth-сессий по списку `agent_clients`
- [ ] #6 — `feat(mcp)`: движок и аналитика приложения в Node
- [ ] #7 — `feat(mcp)`: проверка OAuth-токена Supabase
- [ ] #8 — `feat(mcp)`: чтение снимка и запись занятия через PostgREST
- [ ] #9 — `feat(mcp)`: инструменты `start_session`, `finish_session`, `get_learning_report`
- [ ] #10 — `feat(mcp)`: HTTP-сервер MCP
- [ ] #11 — `feat(mcp)`: виджет занятия MCP Apps
- [ ] #12 — `feat(personal)`: страница согласия OAuth для коннекторов
- [ ] #13 — `feat(mcp)`: образ, Compose, выкладка и инструкция владельца

Порядок: T1, T2, T3, T4, T8 независимы и идут параллельно. T5 — после T2 и T4. T6 — после T3 и T5.
T7 — после T6. T9 — последней, после T1, T6, T7, T8.

### Поставка
Делает владелец после слияния всех задач, по шагам `mcp/README.md` (T9).
1. Применить `supabase/personal/v080_agent_access.sql` к личному проекту — только после зелёного
   SQL-теста T1.
2. Опубликовать личное приложение со страницей согласия (`/oauth-consent.html`).
3. Supabase: включить OAuth 2.1-сервер, путь авторизации `/oauth-consent` (без `.html`: Pages отвечает 308 на `.html`), включить DCR.
4. Туннель `lalepro-mcp` в Cloudflare, `.env` на сервере, секреты GitHub; дождаться выкладки,
   `https://lalepro-mcp.re-dish.com/health` → 200.
5. Подключить коннектор в ChatGPT и в Claude; добавить их `client_id` в `agent_clients`
   (`enabled = true`); выключить DCR.
6. Приёмка, в каждом из двух клиентов:
   - [ ] короткое занятие (`cap` 5) в виджете с повтором слабой карточки — записано;
   - [ ] занятие больше, чем `cards_per_session` в настройках, — записано;
   - [ ] занятие в текстовом режиме (на телефоне, если виджета там нет) — записано;
   - [ ] занятия видны в приложении, приложение дальше синхронизируется;
   - [ ] повторный `finish_session` того же занятия → `already_applied`;
   - [ ] запрос без токена и с токеном приложения отклоняется (401);
   - [ ] отчёт агента совпадает с «ИИ-учителем» приложения;
   - [ ] после нового входа в приложение коннектор просит авторизацию заново.
7. Итог — `qa/V080-MCP.md` по образцу `qa/V060AL*.md`: только булевы итоги, без токенов, UUID
   и e-mail. Где виджет не показался (мобильные приложения, голос) — записать как факт.

### Вне объёма
- Занятие по теме («иду к стоматологу») и консультация по слову — отложены.
- Изменение настроек обучения агентом — только в приложении.
- Свой OAuth-сервер, несколько пользователей, привязка токена к ресурсу (RFC 8707).
- Черновик занятия на сервере, запись по одной карточке.
- Изменения в Dot, Google Sheets-мосте, публичном `docs/`, каталоге.
```

---

## Задача T1 — доступ агентских сессий в базе

**Заголовок:** `mcp/T1: доступ агентских OAuth-сессий по списку agent_clients`
**Метки:** `mcp`, `db`
**Зависит от:** —

```markdown
## Задача

Эпик: #4. Профиль: полный (схема и доступы Supabase, токены агентов).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Доступ к данным», «Авторизация»;
план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 1.

### Что сделать
- Миграция `supabase/personal/v080_agent_access.sql` в одной транзакции:
  - таблица `lalepro_private.agent_clients(client_id uuid primary key, label text not null,
    enabled boolean not null default false)` без прав у `public, anon, authenticated`;
  - `create or replace function lalepro_private.pilot_access()` с той же сигнатурой: нынешнее
    условие сохраняется целиком, а пара `not (auth.jwt() ? 'client_id')` и `a.oauth_client_id is null`
    (`v044f3_schema.sql`, строки 78 и 88) заменяется на «либо обе как сейчас, либо
    `auth.jwt()->>'client_id'` есть в `agent_clients` с `enabled` и равен `a.oauth_client_id::text`»;
  - `create or replace` для `lalepro_private.change_learning_settings`: тело из
    `v050_settings_candidate.sql` без изменений плюс первой строкой отказ токену с `client_id` —
    ошибка `AGENT_SETTINGS_DENIED`, errcode `42501`.
  Права и `security definer` — как были.
- SQL-тест `supabase/personal/v080_agent_access_test.sql` по образцу `v044f3_security_test.sql`.
- Workflow `.github/workflows/v080-agent-access.yml` по образцу `v055-personal.yml` (сервис
  `postgres:16`): psql по порядку `qa/v050-mock-auth.sql` → `v044f3_schema.sql` →
  `v044f31_seed.sql` → `v050_settings_candidate.sql` → `v080_agent_access.sql` →
  `v080_agent_access_test.sql`. Триггер: push в `feat/mcp*` и PR с изменениями в `supabase/personal/**`.

### На что обратить внимание
- Сессия приложения должна работать ровно как сейчас: это анти-цель эпика «ломается вход или
  синхронизация приложения».
- Все прочие условия `pilot_access()` (`iss`, `aud=authenticated`, `role`, не анонимный, владелец в
  `pilot_members`, почта подтверждена, сессия жива) действуют и для агентской сессии.
- Реальные `client_id` в миграцию не попадают: таблица заполняется владельцем вручную, как `pilot_members`.
- Миграцию к личному проекту применяет владелец на поставке, не задача.

### Критерии приёмки
SQL-тест падает (`raise exception`), если нарушен любой случай:
- [ ] сессия приложения (без `client_id`, `oauth_client_id is null`) читает `lp_learning`, коммитит, меняет настройки;
- [ ] сессия с `client_id` включённого клиента и тем же `auth.sessions.oauth_client_id` читает `lp_learning`, `lp_commit_session` → `applied`;
- [ ] та же сессия: `lp_change_learning_settings` падает с `AGENT_SETTINGS_DENIED`;
- [ ] `client_id` нет в `agent_clients` → `pilot_access()` false, `lp_learning` пусто, коммит → `PILOT_ACCESS_DENIED`;
- [ ] клиент есть, `enabled = false` → то же;
- [ ] `client_id` в токене ≠ `oauth_client_id` сессии → то же;
- [ ] OAuth-сессия владельца не из `pilot_members` → то же;
- [ ] сессия удалена из `auth.sessions` → то же;
- [ ] `authenticated` не может `select` из `lalepro_private.agent_clients`.
- [ ] Без шага миграции тот же тест падает (показано локальным Docker или прогоном CI без миграции).
- [ ] Workflow `v080-agent-access` зелёный на ветке задачи.

### Проверка
- CI: workflow `v080-agent-access` на PR.
- Локально (Docker): `postgres:16` и тот же порядок `psql -v ON_ERROR_STOP=1 -f …`, что в workflow.
```

---

## Задача T2 — движок и аналитика в Node

**Заголовок:** `mcp/T2: движок и аналитика приложения в Node`
**Метки:** `mcp`
**Зависит от:** —

```markdown
## Задача

Эпик: #4. Профиль: полный (правила занятия, JS-копия движка в MCP).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Движок и аналитика — те же файлы»;
план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 2.

### Что сделать
`mcp/engine-host.mjs`: `loadEngine(root = <корень репо>) → { plan, apply, validate,
teacherAnalytics, teacherAdaptive, teacherAssignments, teacherCalendarWeek }`. Функции берутся из
`personal/web/engine.js` и `personal/learning/features.js`, выполненных одним скриптом в контексте
`node:vm` — так же, как `personal/learning/build.mjs` склеивает их в приложение.

### На что обратить внимание
- Своей копии правил нет (GEN-05): файлы читаются из репозитория как есть, без правок текста.
- Контексту `features.js` даются только глобалы, которые он трогает при загрузке; браузерных
  объектов сверх этого не подставлять.
- Без npm-зависимостей (GEN-04).

### Критерии приёмки
Тест `mcp/engine-host.test.mjs` на фикстуре: `content/accepted/f4-v2/catalog_candidate_v2.json`,
`settings.json`, `progress.example.json`, день `2026-12-13`:
- [ ] `plan(c, s, p, day, 't1').first_pass.length === 6`, `new_count === 6`, все `direction === 'es-ru'`;
- [ ] с `{...s, cards_per_session: 5}` — `first_pass.length === 2`, `attempt_cap === 5`;
- [ ] `apply` занятия из двух первых проходов (`known`, `unknown`) и повтора `unknown` (`pass: 2`) даёт `revision === 1`;
- [ ] `teacherAssignments(c, s, p, day).lesson.first_pass === 6`;
- [ ] при `root` на временной папке с изменённым `engine.js` `loadEngine` видит изменение (файлы читаются, а не копируются).

### Проверка
`node --test mcp/engine-host.test.mjs`
```

---

## Задача T3 — проверка токена

**Заголовок:** `mcp/T3: проверка OAuth-токена Supabase`
**Метки:** `mcp`, `security`
**Зависит от:** —

```markdown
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
```

---

## Задача T4 — доступ к Supabase

**Заголовок:** `mcp/T4: чтение снимка и запись занятия через PostgREST`
**Метки:** `mcp`
**Зависит от:** —

```markdown
## Задача

Эпик: #4. Профиль: полный (запись progress, токен владельца).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Как устроено сейчас», «Доступ к данным»;
план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 4.

### Что сделать
`mcp/store.mjs`: `createStore({ origin, publishableKey, fetch }) → { loadSnapshot(token), commit(token, args) }`.
- `loadSnapshot` → `{ catalogVersion, settings, progress, revision, cards }`:
  `GET /rest/v1/lp_learning?collection_id=eq.ES-CAFE-A1&select=catalog_version,settings,progress,revision`,
  затем `GET /rest/v1/lp_collections?collection_id=eq.ES-CAFE-A1&version=eq.<v>&select=document`
  (как `personal/learning/app.js`, строки 35–37).
- `commit(token, { catalogVersion, settingsRevision, session, cap })` →
  `POST /rest/v1/rpc/lp_commit_session` с `p_collection, p_catalog_version, p_settings_revision,
  p_session, p_cap`; возвращает тело ответа RPC (`{ status: 'applied'|'already_applied', progress }`).
- Заголовки: `apikey`, `Authorization: Bearer <token>`; `cache: 'no-store'`, `redirect: 'error'`;
  таймаут 15 с.
- Ошибки — `StoreError` с `code`: `AUTH_REQUIRED` (401/403 без кода), `PILOT_ACCESS_DENIED`,
  `STALE_REVISION`, `SNAPSHOT_CONFLICT`, `SESSION_ID_CONFLICT`, `LOAD_EXCEEDED`, `INVALID_EVENT` и
  прочие коды `commit_session` — по `message` ответа PostgREST; `NO_PROFILE` (пустой `lp_learning`);
  `UPSTREAM_UNAVAILABLE` (сеть, 5xx, таймаут).

### На что обратить внимание
- Только публичный ключ; ключа service_role нет нигде (анти-цель эпика).
- Коллекция всегда `ES-CAFE-A1`, владелец — только из токена.
- Токен не попадает ни в одно сообщение ошибки.

### Критерии приёмки
Тест `mcp/store.test.mjs` с подделанным `fetch`:
- [ ] точные URL, заголовки (`apikey`, `Authorization`), `cache` и `redirect` обоих чтений;
- [ ] точный URL и тело RPC `lp_commit_session`;
- [ ] каждое отображение ошибок из списка выше даёт `StoreError` с этим `code`, включая таймаут 15 с → `UPSTREAM_UNAVAILABLE` и пустой `lp_learning` → `NO_PROFILE`;
- [ ] ни в одном `message` ошибки нет строки токена.

### Проверка
`node --test mcp/store.test.mjs`
```

---

## Задача T5 — инструменты

**Заголовок:** `mcp/T5: инструменты start_session, finish_session, get_learning_report`
**Метки:** `mcp`
**Зависит от:** #6, #8

```markdown
## Задача

Эпик: #4. Профиль: полный (MCP-инструменты, запись progress, правила занятия).
Зависит от: #6, #8.
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Инструменты», «Поток занятия», «Риски»
(смена дня, параллельная работа с приложением);
план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 5 и Review Focus 1–4.

### Что сделать
`mcp/tools.mjs`: `createTools({ engine, store, now = () => new Date(), newId = () => 'mcp-' + crypto.randomUUID() })`
→ `{ startSession(token, args), finishSession(token, args), learningReport(token, args) }`; каждый
возвращает `{ structuredContent, text }` или бросает `ToolError { code, message }` (сообщение
по-русски — что сказать владельцу).
- `startSession({ cap? })`: `cap` — целое 5…100 или отсутствует; день — `localDay(now(), settings.timezone)`
  через `Intl.DateTimeFormat`; настройки плана — `cap ? {...settings, cards_per_session: cap} : settings`.
  Выход: `{ session: { session_id, date, base_revision, catalog_version, settings_revision, cap: cap ?? null },
  attempt_cap, due_count, new_count, show_examples, speech_locale: 'es-ES', rules,
  cards: [{ n, card_id, direction, type, front, back, examples }] }`; для `es-ru` `front = text`,
  `back = meaning`, для `ru-es` наоборот; `examples` — из карточки или `[]` при выключенном `show_examples`.
- `finishSession({ session, events })`: свежий снимок; `engine.apply(cards, planSettings, progress,
  { session_id, date, base_revision, events })` до RPC (ошибка → `INVALID_EVENTS` с текстом движка);
  затем `store.commit`. Выход: `{ status: 'committed'|'already_applied', first_pass_counts,
  due_tomorrow, due_week }` — пары со сроком `<= date+1` и `<= date+7` в вернувшемся прогрессе.
- `learningReport({})`: `{ analytics, adaptive, assignments, week }` из функций `teacher*` на
  сегодняшний день.

### На что обратить внимание
- Дата занятия берётся из `session`, а не из момента `finish_session`.
- Ошибки `StoreError` превращаются в `ToolError` с тем же кодом и текстом для владельца:
  `STALE_REVISION` — «прогресс изменился, начните новое занятие», `SNAPSHOT_CONFLICT` — поменялись
  настройки, `UPSTREAM_UNAVAILABLE` — можно повторить тот же вызов.
- Отчёт — без сырых событий.

### Критерии приёмки
Тест `mcp/tools.test.mjs` на фикстуре T2 с подделанным `store`:
- [ ] `cards` и счётчики `startSession` совпадают с `engine.plan` на тех же данных;
- [ ] `cap: 4` и `cap: 101` → `ToolError` `INVALID_ARGUMENTS`;
- [ ] старт в 2026-12-13 23:59 Europe/Madrid, финиш 2026-12-14 00:05 → `store.commit` с `date: '2026-12-13'`;
- [ ] `store.commit` бросает `STALE_REVISION` → `ToolError` с этим кодом и текстом про новое занятие;
- [ ] ответ RPC `already_applied` → `status: 'already_applied'`;
- [ ] `direction: 'reverse'`, `show_examples: false` → `front` русский, `examples: []`;
- [ ] событие с карточкой вне плана → `INVALID_EVENTS`, `store.commit` не вызван;
- [ ] отчёт не содержит ключей `review_log`, `states`, `sessions`;
- [ ] пустой план → `cards: []`.

### Проверка
`node --test mcp/tools.test.mjs mcp/engine-host.test.mjs mcp/store.test.mjs`
```

---

## Задача T6 — HTTP-сервер MCP

**Заголовок:** `mcp/T6: HTTP-сервер MCP`
**Метки:** `mcp`, `security`
**Зависит от:** #7, #9

```markdown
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
```

---

## Задача T7 — виджет занятия

**Заголовок:** `mcp/T7: виджет занятия MCP Apps`
**Метки:** `mcp`, `ui`
**Зависит от:** #10

```markdown
## Задача

Эпик: #4. Профиль: полный (MCP, запись progress — виджет отправляет `finish_session`).
Зависит от: #10.
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Поток занятия», «Риски» (где показывается
виджет, виджет закрыли посреди занятия);
план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 7 и Review Focus 3, 5.

### Что сделать
- `mcp/widget/flow.js` — логика занятия без DOM, скрипт без модулей:
  `createFlow(startResult) → { current(), reveal(), rate(rating), done(), events(), summary() }`.
  Порядок: первый проход по `cards`; затем повтор карточек с `hard`/`unknown` в исходном порядке,
  пока `events().length < attempt_cap`. `rate` до `reveal` и повторный `rate` по той же карточке игнорируются.
- `mcp/widget/session.html` — разметка, стиль и мост MCP Apps простым `postMessage` JSON-RPC без
  библиотек: `ui/initialize` (`protocolVersion: '2026-01-26'`) → `ui/notifications/initialized`;
  план — из `ui/notifications/tool-result` (`structuredContent`); отправка — `tools/call`
  `finish_session`; итог агенту — `ui/message` `{ role: 'user', content: { type: 'text',
  text: 'Занятие записано: знаю N, с трудом N, не знаю N.' } }`; размер —
  `ui/notifications/size-changed`; ответ `{}` на `ui/resource-teardown`.
- Экран: лицевая сторона → «Показать ответ» → обратная сторона и примеры → «Знаю / С трудом /
  Не знаю»; счётчик `n / всего`; в конце — итог; при `cards: []` — «На сегодня карточек нет».
- `mcp/server.mjs`: `readWidget()` отдаёт `session.html` со встроенным `flow.js`.

### На что обратить внимание
- Оценку ставит только нажатие владельца; агент её не выставляет и не меняет.
- При ошибке `finish_session` (истёк токен, нет сети) — текст ошибки и кнопка «Отправить ещё раз»
  с теми же событиями; нажатия не теряются.
- Один HTML без внешних загрузок (шрифтов, скриптов, картинок).
- Для Claude с `ui.domain` — формат домена по его документации (дизайн, «Риски»).

### Критерии приёмки
- [ ] Тест `mcp/widget/flow.test.mjs`: первый проход, затем повтор `hard`/`unknown` с `pass: 2`;
- [ ] `attempt_cap` ограничивает повтор;
- [ ] двойной `rate` по одной карточке даёт одно событие;
- [ ] `events()` проходит `engine.apply` из T2 на фикстуре (интеграция).
- [ ] `resources/read` виджета возвращает HTML со встроенным `flow.js` и без внешних URL в `src`/`href`.
- [ ] Ручная проверка: в тестовой странице-хосте занятие проходится до конца, хост получает
  `tools/call` `finish_session` с событиями; при ответе-ошибке видна «Отправить ещё раз», повтор
  уходит с теми же событиями.

### Проверка
- `node --test mcp/*.test.mjs`
- Вручную в браузере: `mcp/widget/session.html` внутри тестовой страницы-хоста (временный файл вне
  репозитория), которая отвечает на `ui/initialize` и шлёт `tool-result` с планом фикстуры.
```

---

## Задача T8 — страница согласия OAuth

**Заголовок:** `mcp/T8: страница согласия OAuth в личном приложении`
**Метки:** `mcp`, `personal`, `security`
**Зависит от:** —

```markdown
## Задача

Эпик: #4. Профиль: полный (авторизация и токены агентов).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Авторизация»;
план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 8.

### Что сделать
- `personal/oauth/guards.js`, `personal/oauth/consent.js`, `personal/oauth/consent.html` на основе
  `oauth-consent-dev/` (тот же поток: `authorization_id` → вход → детали → разрешить/отклонить →
  безопасный редирект). Отличия:
  - проект — личный (`API` и `KEY` из `personal/learning/app.js`);
  - разрешённые callback — константа `ALLOWED_CALLBACKS`:
    `https://chatgpt.com/connector_platform_oauth_redirect`,
    `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`;
    неизвестный callback — отказ с показом этого URI;
  - вход — тот же, что в приложении, с запретом `@lalepro.example`; списка тестовых пользователей нет;
  - страница показывает имя клиента и callback, кнопки «Разрешить» / «Отклонить».
- `personal/learning/build.mjs`: в `--personal`-сборку плоскими файлами `oauth-consent.html`,
  `oauth-guards.js`, `oauth-consent.js`; они попадают в `SHA256SUMS` и `release.json`, как остальные.

### На что обратить внимание
- Не ломать вход и синхронизацию приложения: страница — отдельные файлы, `app.js` не меняется.
- `qa/v065-release.py` сверяет точный набор файлов релиза: при добавлении трёх файлов его ожидание
  обновляет test-author в этой же задаче.
- Проверить, что `_headers` (CSP) и `sw.js` не мешают открыть `/oauth-consent.html` напрямую и
  обратиться к Supabase с этой страницы.
- Версию сборки и публикацию на Pages решает владелец на поставке.

### Критерии приёмки
- [ ] Тест `personal/oauth/consent.test.mjs` (`guards.js` через `node:vm`): `authId`, `allowedScope`,
  `checkDetails` с каждым из трёх callback и с чужим, `safeRedirect` — те же случаи, что
  `oauth-consent-dev/guards.test.mjs`, но для списка callback.
- [ ] `node personal/learning/build.mjs <tmp> --personal` собирается; в `SHA256SUMS` и
  `release.json` есть `oauth-consent.html`, `oauth-guards.js`, `oauth-consent.js`.
- [ ] QA-сборка (без `--personal`) не содержит этих трёх файлов.
- [ ] `qa/v065-release.py` ожидает в личном релизе ровно прежний набор плюс три новых файла.

### Проверка
- `node --test personal/oauth/*.test.mjs`
- `node personal/learning/build.mjs <tmp> --personal`, затем просмотр `<tmp>/SHA256SUMS`
- `node scripts/pipeline/gate2.mjs`
```

---

## Задача T9 — образ, Compose, выкладка, инструкция

**Заголовок:** `mcp/T9: образ, Compose, выкладка и инструкция владельца`
**Метки:** `mcp`, `deploy`
**Зависит от:** #5, #10, #11, #12

```markdown
## Задача

Эпик: #4. Профиль: полный (выкладка MCP, секреты, туннель).
Зависит от: #5, #10, #11, #12.
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Где лежит код и как разворачивается»,
«Проверка»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 9.

### Что сделать
- `mcp/Dockerfile`: `node:22-alpine`; копирует `mcp/`, `personal/web/engine.js`,
  `personal/learning/features.js` в те же относительные пути; `USER node`;
  `CMD ["node","mcp/main.mjs"]`; `HEALTHCHECK` на `/health`.
- `mcp/compose.yml` (проект `lalepro`, на VPS в `/opt/lalepro`): сервис `mcp` (образ `lalepro-mcp`
  в GHCR, как в плане, тег `${TAG:-master}`, без `ports`, `restart: unless-stopped`, `env_file: .env`)
  и `cloudflared` (`tunnel --no-autoupdate run`, `TUNNEL_TOKEN` из `.env` с ошибкой при пустом —
  как в `docker-compose.prod.yml` re-dish).
- `.github/workflows/mcp.yml`: на push в `master` при изменениях в `mcp/**`,
  `personal/web/engine.js`, `personal/learning/features.js` — `node --test mcp/*.test.mjs`, сборка
  и push образа в GHCR, выкладка по SSH (`docker compose pull && up -d` в `/opt/lalepro`) с секретами
  `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`; на PR — только тесты и сборка образа.
- `mcp/README.md` — шаги владельца по порядку: туннель `lalepro-mcp` в Cloudflare Zero Trust
  (hostname `lalepro-mcp.re-dish.com` → `http://mcp:8080`); `.env` на сервере; секреты GitHub;
  Supabase: включить OAuth 2.1-сервер, путь авторизации `/oauth-consent` (без `.html`: Pages отвечает 308 на `.html`) личного сайта,
  включить DCR; применить `v080_agent_access.sql`; подключить коннектор в ChatGPT и Claude;
  добавить их `client_id` в `agent_clients` (`enabled = true`); выключить DCR; чек-лист приёмки из
  дизайна («Проверка»).

### На что обратить внимание
- Отдельный Compose-проект со своей сетью и `.env`, не внутри стека re-dish; портов наружу нет.
- Образ собирается из того же коммита, что и `engine.js`/`features.js`: изменение движка
  перевыкладывает MCP.
- В README и workflow — только имена переменных и секретов, без значений; без `client_id`, UUID, e-mail.
- Ключа service_role нет ни в `.env`-примере, ни в README.

### Критерии приёмки
- [ ] `docker build -f mcp/Dockerfile .` собирается; контейнер с тестовым окружением отвечает
  `GET /health` → 200 (локально или в CI, если Docker недоступен).
- [ ] `docker compose -f mcp/compose.yml config` проходит без ошибок, в выводе нет `ports`.
- [ ] Workflow `mcp` на PR: тесты и сборка образа зелёные, push и выкладки нет.
- [ ] `mcp/README.md` содержит все шаги из списка выше в этом порядке и чек-лист приёмки.

### Проверка
- `docker build -f mcp/Dockerfile .` и `docker run` с `MCP_PUBLIC_URL`, `SUPABASE_URL`,
  `SUPABASE_PUBLISHABLE_KEY` тестовыми значениями; `curl -fsS localhost:8080/health`
- `docker compose -f mcp/compose.yml config`
- Прогон workflow `mcp` на PR
```

---

## Почему так нарезано

Все задачи плана 1–9 оставлены один к одному: каждая — один-два модуля с собственным тестом.
Самая крупная — T7 (логика, разметка, мост и ручная проверка). Её не делю: `flow.js` без
`session.html` нельзя проверить вручную, а мост без логики не имеет смысла. Чтобы T7 не
выкладывалась на прод с заглушкой, T9 зависит от T7.
