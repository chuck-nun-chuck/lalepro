# t8 — mcp/T4: чтение снимка и запись занятия через PostgREST

Источник: issue #8 (эпик #4); решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, разделы «Как устроено сейчас», «Доступ к данным», «Инструменты» (`finish_session`, ошибки), «Приватность и логи»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 4 и Global Constraints.

## 1. Цель

MCP-серверу нужен один модуль, который ходит в PostgREST личного проекта Supabase с публичным ключом и токеном владельца. Он читает снимок обучения (`lp_learning` и документ каталога нужной версии) и записывает занятие только через RPC `lp_commit_session`. Ответы PostgREST он превращает в `StoreError` с машинным `code`, по которому инструменты (Task 5) объяснят владельцу, что случилось. Токен не попадает ни в одно сообщение.

## 2. Критерии приёмки

Модуль `mcp/store.mjs` экспортирует `createStore` и `StoreError` (`StoreError extends Error`, поле `code` — строка). Все проверки — в `mcp/store.test.mjs` с подделанным `fetch`, переданным в `createStore({ origin, publishableKey, fetch })`. Сети нет. В примерах ниже: `origin = 'https://example.supabase.co'`, `publishableKey = 'sb_publishable_TEST'`, `token = 'tok.SECRET-123'`. Данные синтетические.

Заголовки в тестах нормализуются через `new Headers(init.headers)`: исполнитель может передать объект или `Headers`, регистр имён не важен.

**Чтение снимка**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-1 | `loadSnapshot(token)`; первый `fetch` отвечает 200 `[{catalog_version: 2, settings: S, progress: P, revision: 7}]`, второй — 200 `[{document: D}]` | Ровно два вызова `fetch`, по порядку. URL первого — ровно `https://example.supabase.co/rest/v1/lp_learning?collection_id=eq.ES-CAFE-A1&select=catalog_version,settings,progress,revision`, URL второго — ровно `https://example.supabase.co/rest/v1/lp_collections?collection_id=eq.ES-CAFE-A1&version=eq.2&select=document` | `mcp/store.test.mjs` |
| AC-2 | То же, что в AC-1 | Для каждого из двух вызовов: метод GET (`init.method` нет или `'GET'`), заголовок `apikey` = `sb_publishable_TEST`, `authorization` = `Bearer tok.SECRET-123`, `init.cache === 'no-store'`, `init.redirect === 'error'`, `init.signal` — `AbortSignal`. Строка токена есть только в заголовке `authorization`: её нет ни в URL, ни в других заголовках | `mcp/store.test.mjs` |
| AC-3 | То же, что в AC-1 | `loadSnapshot` возвращает объект, глубоко равный `{ catalogVersion: 2, settings: S, progress: P, revision: 7, cards: D }`. `cards` — весь `document` из второго ответа, как в `personal/learning/app.js:40` | `mcp/store.test.mjs` |
| AC-4 | Первый `fetch` отвечает 200 `[]`: профиля нет, или RLS/`pilot_access()` скрыли строку | Отклонение с `StoreError`, `code` = `NO_PROFILE`; второй `fetch` не вызван | `mcp/store.test.mjs` |
| AC-5 | Первый ответ — как в AC-1, второй — 200 `[]` | `StoreError`, `code` = `CATALOG_NOT_FOUND` (раздел 6, принято на гейте 1) | `mcp/store.test.mjs` |

**Запись занятия**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-6 | `commit(token, { catalogVersion: 2, settingsRevision: 3, session: X, cap: 10 })`, где `X = {session_id: 'mcp-1', date: '2026-12-13', base_revision: 7, events: [{card_id: 'c1', direction: 'es-ru', rating: 'known', pass: 1}]}`; `fetch` отвечает 200 `{status: 'applied', progress: P2}` | Ровно один вызов `fetch`. URL — ровно `https://example.supabase.co/rest/v1/rpc/lp_commit_session`, `init.method === 'POST'`, `JSON.parse(init.body)` глубоко равен `{p_collection: 'ES-CAFE-A1', p_catalog_version: 2, p_settings_revision: 3, p_session: X, p_cap: 10}` и других ключей нет. Заголовки `apikey`, `authorization` — как в AC-2, плюс `content-type` = `application/json`. `cache`, `redirect`, `signal` — как в AC-2 | `mcp/store.test.mjs` |
| AC-7 | То же, но в аргументах нет `cap` (или `cap: undefined`) | В теле `p_cap: null` | `mcp/store.test.mjs` |
| AC-8 | Ответ RPC 200 `{status: 'applied', progress: P2}`, затем 200 `{status: 'already_applied', progress: P2}` | `commit` возвращает объект, глубоко равный телу ответа: `{status: 'applied', progress: P2}` и `{status: 'already_applied', progress: P2}` соответственно | `mcp/store.test.mjs` |

**Отображение ошибок.** Проверяется на `commit`, а AC-9, AC-10 и AC-12…AC-14 — ещё и на `loadSnapshot`, у которого падает первый запрос. В каждом случае обещание отклоняется с `StoreError`, а `code` равен указанному.

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-9 | Ответ не 2xx, JSON-тело с полем `message`, равным одному из кодов `commit_session` (полный список — раздел 3). В тесте как минимум такие пары: 403 + `{code: '42501', message: 'PILOT_ACCESS_DENIED'}`; 409 + `{code: '40001', message: 'STALE_REVISION'}`; 409 + `{code: '40001', message: 'SNAPSHOT_CONFLICT'}`; 409 + `{code: '23505', message: 'SESSION_ID_CONFLICT'}`; 400 + `{code: 'P0001', message: 'LOAD_EXCEEDED'}`; 400 + `{code: 'P0001', message: 'INVALID_EVENT'}` | `code` = значение `message`: `PILOT_ACCESS_DENIED`, `STALE_REVISION`, `SNAPSHOT_CONFLICT`, `SESSION_ID_CONFLICT`, `LOAD_EXCEEDED`, `INVALID_EVENT` | `mcp/store.test.mjs` |
| AC-10 | Код из списка в `message` при статусе 5xx, например 500 + `{code: '40001', message: 'STALE_REVISION'}` | `code` = `STALE_REVISION`: код из `message` важнее статуса | `mcp/store.test.mjs` |
| AC-11 | Каждый из остальных кодов `commit_session` из раздела 3 в `message` ответа 400 | `code` = этот код | `mcp/store.test.mjs` |
| AC-12 | 401 + `{code: 'PGRST301', message: 'JWT expired'}`; 401 без тела; 403 + `{code: '42501', message: 'permission denied for table lp_learning'}` | `AUTH_REQUIRED` | `mcp/store.test.mjs` |
| AC-13 | `fetch` отклоняется с `TypeError('fetch failed')`; ответ 500 с телом не-JSON; ответ 502 и 503 без тела | `UPSTREAM_UNAVAILABLE` | `mcp/store.test.mjs` |
| AC-14 | Таймеры подменены через `mock.timers.enable({ apis: ['setTimeout'] })` из `node:test`. Два случая. (а) Зависли заголовки: `fetch` ждёт, пока сработает `init.signal`, и только тогда отклоняется с `AbortError`. (б) Зависло тело: `fetch` сразу возвращает `new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } })`, где `stream` — `ReadableStream`, который не отдаёт ни байта и завершается ошибкой `AbortError`, когда срабатывает `init.signal` | В обоих случаях после `mock.timers.tick(14999)` обещание ещё не решено, после следующего `tick(1)` оно отклонено с `UPSTREAM_UNAVAILABLE`, `init.signal.aborted === true` | `mcp/store.test.mjs` |
| AC-15 | Ответ 400 или 404, где `message` не из списка, например `{code: 'PGRST202', message: 'Could not find the function …'}` | `UPSTREAM_ERROR` (раздел 6, принято на гейте 1) | `mcp/store.test.mjs` |
| AC-16 | Ответ 2xx неверной формы: у `commit` тело не JSON или `status` не `applied`/`already_applied`; у `loadSnapshot` первый ответ не массив, или в массиве больше одной строки, или второй ответ не массив | `UPSTREAM_UNAVAILABLE` (раздел 6, принято на гейте 1) | `mcp/store.test.mjs` |

**Токен в ошибках**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-17 | Каждый случай AC-4, AC-5, AC-9…AC-16. Кроме того, два враждебных случая: `fetch` отклоняется с `Error`, в тексте которого есть `tok.SECRET-123`; ответ 401 с `message`, где есть `tok.SECRET-123` | В каждом случае `err instanceof StoreError`, `err.message` — непустая строка без подстроки `tok.SECRET-123`, и `String(err)` её тоже не содержит. Во враждебных случаях `code` = `UPSTREAM_UNAVAILABLE` и `AUTH_REQUIRED` соответственно | `mcp/store.test.mjs` |

## 3. Что меняется

- **Слой:** новый модуль MCP-сервера `mcp/store.mjs` (ES-модуль, Node 22, без npm-зависимостей). Его потребитель — `mcp/tools.mjs` (Task 5, другая задача волны), и он пишется под интерфейс из плана.
- **Интерфейс** (план, Task 4): `createStore({ origin, publishableKey, fetch }) → { loadSnapshot(token), commit(token, { catalogVersion, settingsRevision, session, cap }) }`, плюс экспорт `StoreError`. Пары `loadSnapshot` → `commit` модуль не хранит: он без состояния, токен не сохраняет.
- **Коллекция** — константа `ES-CAFE-A1` внутри модуля. Ни коллекция, ни владелец в аргументах не передаются: владельца определяет PostgREST по токену.
- **Ключи:** используется только `publishableKey` из аргументов. Ключа service_role и чтения переменных окружения в модуле нет (анти-цель эпика, Global Constraints).
- **Таймаут** 15 000 мс на каждый запрос отдельно. Реализация — `AbortController` и глобальный `setTimeout`, сигнал передаётся в `fetch` как `init.signal`. Таймер действует до конца чтения тела ответа и снимается только после него, как в `personal/learning/app.js:21–24` (`fetch` и `res.json()` внутри одного `try`, `clearTimeout` в `finally`). Если заголовки пришли, а тело зависло, операция всё равно завершается через 15 с с `UPSTREAM_UNAVAILABLE` (AC-14). Глобальный `setTimeout` нужен, чтобы AC-14 проверялся через `mock.timers` (раздел 6, принято на гейте 1).
- **Порядок отображения ответа не 2xx:**
  1. Тело — JSON-объект, `message` — строка из списка кодов `commit_session` → `code` = `message`, при любом статусе.
  2. Иначе статус 401 или 403 → `AUTH_REQUIRED`.
  3. Иначе статус ≥ 500 → `UPSTREAM_UNAVAILABLE`.
  4. Иначе → `UPSTREAM_ERROR`.

  Сбой `fetch` (сеть, `redirect: 'error'`, прерывание по таймауту) → `UPSTREAM_UNAVAILABLE`.
- **Список кодов `commit_session`** — все `raise exception` из `lalepro_private.commit_session` (`supabase/personal/v044f3_schema.sql:176–222`): `PILOT_ACCESS_DENIED`, `INVALID_SESSION`, `INVALID_SESSION_ID`, `INVALID_DATE`, `INVALID_REVISION`, `INVALID_EVENTS`, `INVALID_CAP`, `LEARNING_NOT_FOUND`, `SESSION_ID_CONFLICT`, `SNAPSHOT_CONFLICT`, `STALE_REVISION`, `FUTURE_REVIEW_DATE`, `LOAD_EXCEEDED`, `INVALID_EVENT`, `DUPLICATE_FIRST_PASS`, `OUT_OF_ORDER_REVIEW`, `INVALID_REMEDIAL`.
- **`message` у `StoreError`** — короткий текст по `code`, например сам `code`. Тексты ответа PostgREST и сообщения исключений `fetch` в него не копируются: так токен не может туда попасть (AC-17). Модуль ничего не пишет в лог: строку лога на запрос пишет HTTP-сервер (Task 6).
- **Схема данных не меняется.** Нужные права в базе даёт миграция Task 1. Без неё токены агентов получают пустой `lp_learning` (`NO_PROFILE`) и `PILOT_ACCESS_DENIED` на RPC, а модуль просто передаёт это дальше.
- **Документация:** задача её не меняет.
- **Существующие тесты** не меняются. Новый приёмочный тест — `mcp/store.test.mjs`, его пишет test-author.

```files
mcp/store.mjs
```

## 4. Вне рамок

- Проверка OAuth-токена (подпись, `iss`, `client_id`) — Task 3, `mcp/auth.mjs`. Store передаёт токен как есть.
- Перевод `code` в понятные владельцу ошибки инструментов (`INVALID_EVENTS` с текстом движка, `committed`/`already_applied`, счётчики) и локальная проверка занятия через `engine.apply` — Task 5, `mcp/tools.mjs`.
- Глубокая проверка содержимого `settings`, `progress` и каталога: её делают движок и инструменты. Store проверяет только форму ответа (AC-16).
- Повторы запросов (retry) и кеширование снимка. Повтор `commit` безопасен благодаря идемпотентности RPC, но решает о нём вызывающий.
- Сравнение `owner_id` строки с `sub` токена, как делает приложение (`app.js:36`): `owner_id` план не запрашивает, а изоляцию даёт RLS.
- Миграция `pilot_access()` и `agent_clients` (Task 1), HTTP-сервер и логи (Task 6), `lp_change_learning_settings` (агент настройки не меняет).

## 5. Данные пользователей

Через модуль проходят токен владельца (только заголовок `Authorization` запроса к Supabase), его настройки, прогресс и ответы занятия: в теле RPC и в ответах PostgREST. Цель — провести занятие и записать его. Получатель — только PostgREST личного проекта Supabase по `origin`. Модуль ничего не сохраняет и не логирует, а токен не попадает в сообщения ошибок (AC-17). В тестах только синтетические данные (GEN-07).

## 6. Решения по умолчанию — подтвердить на гейте 1

Владелец на гейте 1 (2026-12-13) принял все решения этого раздела как есть. Обе строки из бывших «Открытых вопросов» тоже приняты, они в конце таблицы.

| Вопрос | Предлагаемое решение | Почему |
|---|---|---|
| Профиль есть, а каталога нужной версии нет (`lp_collections` → `[]`) | Новый код `CATALOG_NOT_FOUND` (AC-5). Принято на гейте 1 | В списке task.md кода нет. `NO_PROFILE` вводит в заблуждение, а `UPSTREAM_UNAVAILABLE` обещает, что повтор поможет, хотя это несогласованность данных |
| Ответ 4xx (кроме 401/403), `message` не из списка (PGRST202, 404 и т. п.) | Новый код `UPSTREAM_ERROR` (AC-15). Принято на гейте 1 | В task.md случай не назван. Повтором это не лечится: ошибка запроса или конфигурации. `UPSTREAM_UNAVAILABLE` по решению эпика означает «можно повторить тот же вызов» |
| Ответ 2xx неверной формы | `UPSTREAM_UNAVAILABLE` (AC-16) | Для `commit` повтор безопасен: тот же `session_id` вернёт `already_applied`. Для чтения это сбой посредника. Новый код не вводим |
| Код в `message` при статусе 5xx | Код из `message` важнее статуса (AC-10) | Какой статус PostgREST даёт на errcode `40001`, по репозиторию не проверено: мок приложения (`supabase/test_v044c_app_mock.js:25`) отдаёт 409. При 5xx `STALE_REVISION` не должен превращаться в «повторите» |
| 403 с `message` не из списка (например, нет прав на таблицу) | `AUTH_REQUIRED` | Так в task.md: «401/403 без кода» |
| Таймаут | 15 с на каждый HTTP-запрос отдельно, через `AbortController` и глобальный `setTimeout`. Таймер действует до конца чтения тела ответа (уточнено на гейте 1 по замечанию критика F-1) | Так в `app.js:21–24`. Глобальный `setTimeout` нужен, чтобы тест не ждал 15 с (AC-14). Иначе при зависшем теле операция длилась бы дольше 15 с |
| `cap` не передан | `p_cap: null` в теле (AC-7) | Обёртка `public.lp_commit_session` принимает `p_cap default null`. Явный `null` делает тело однозначным для проверки идемпотентности (`temporary_attempt_cap` в `request_doc`) |
| Заголовок `Accept` | Не обязателен, тесты его не проверяют | План требует только `apikey` и `Authorization`. PostgREST и так отвечает JSON |
| Номер версии каталога в URL | `encodeURIComponent(String(catalog_version))` | Так в `app.js:37` |
| Агентский токен без доступа при чтении (бывший открытый вопрос 1) | `NO_PROFILE` (AC-4). В Task 5 его объясняют владельцу как «нет профиля или у этого подключения нет доступа». Принято на гейте 1 | RLS `pilot_learning_gate` при `pilot_access() = false` фильтрует строки, а не бросает ошибку. Поэтому токен без миграции Task 1 или клиент не из `agent_clients` получают при чтении пустой `lp_learning`. Дизайн обещает таким токенам `PILOT_ACCESS_DENIED` и на чтение, но в базе так только для RPC. Store эти случаи не различит |
| Новые коды для Task 5 (бывший открытый вопрос 2) | `CATALOG_NOT_FOUND` и `UPSTREAM_ERROR` остаются. Диспетчер передаёт их в Task 5 (t9). Принято на гейте 1 | Задачи волны идут параллельно, и `mcp/tools.mjs` должен знать все коды `StoreError` |

## 7. Открытые вопросы

Нет: на оба вопроса первого раунда ответ получен на гейте 1, решения перенесены в раздел 6.

## 8. Сквозная проверка

```bash
node --test mcp/store.test.mjs
```

Ручной сценарий на стенде не нужен. Реальный проход через PostgREST личного проекта проверяется на приёмке эпика (Task 10): занятие из ChatGPT и Claude появляется в приложении, повторная отправка даёт `already_applied`.
