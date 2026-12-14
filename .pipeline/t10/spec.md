# t10 — mcp/T6: HTTP-сервер MCP

Источник: issue #10 (эпик #4). Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, разделы «Инструменты», «Авторизация», «Приватность и логи», «Где лежит код и как разворачивается», «Анти-цели». План: `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 6 и Global Constraints. Интерфейсы зависимостей: `mcp/auth.mjs` (t7, `.pipeline/t7/spec.md`), `mcp/tools.mjs` (t9, `.pipeline/t9/spec.md`, в том числе код `INTERNAL`), `mcp/store.mjs`, `mcp/engine-host.mjs`. Виджет `mcp/widget/session.html` делает t11 (Task 7); здесь `readWidget` — заглушка.

## 1. Цель

У MCP-сервера появляется HTTP-слой: `mcp/server.mjs` с обработчиком `createHandler` и `mcp/main.mjs`, который поднимает его на `node:http` по переменным окружения. Сервер отвечает по MCP Streamable HTTP без состояния. Он отдаёт метаданные защищённого ресурса OAuth, на `POST /mcp` без валидного токена отвечает `401` (на `GET` и `DELETE` `/mcp` — `405` без проверки токена) и вызывает три инструмента из `mcp/tools.mjs` только после проверки токена. В лог на каждый запрос уходит одна запись: время, метод или инструмент, код результата и длительность. Строку лога формирует экспортируемая функция `logLine`, `main.mjs` пишет её в `stdout`. Токена, `sub` и тела запроса в логе нет. После этой задачи ChatGPT и Claude могут подключить сервер как коннектор (виджет — t11, выкладка — Task 9).

## 2. Критерии приёмки

Все проверки, кроме AC-30…AC-32, — в `mcp/server.test.mjs`, без сети. AC-30…AC-32 запускают `node mcp/main.mjs` дочерним процессом. Они могут лежать в `mcp/server.test.mjs` или в отдельном `mcp/main.test.mjs` — на усмотрение test-author; оба файла попадают в `node --test mcp/*.test.mjs`.

Обозначения:

- `PUB = 'https://mcp.test'`, `ISS = 'https://issuer.test/auth/v1'`, `URI = 'ui://lalepro/session.html'`, `MIME = 'text/html;profile=mcp-app'`.
- `TOKEN = 'hdr.SECRET-TOKEN-7.sig'`, `SUB = '0f3c9a51-SUB-SECRET'`.
- Поддельный `verifier`: `async verify(h)` записывает свои вызовы и разрешается в `{ sub: SUB, clientId: 'client-1' }`, если `h === 'Bearer ' + TOKEN`, иначе в `null` — асинхронно, как `verify` в `mcp/auth.mjs`.
- Поддельный `tools`: объект `{ startSession, finishSession, learningReport }`, все три метода `async`, как в `mcp/tools.mjs`. Каждый записывает `(token, args)` и по умолчанию разрешается в `{ structuredContent: { tool: '<имя метода>' }, text: 'TEXT-<имя метода>' }`. «Метод бросает X» значит: метод `async` и его Promise отклоняется с X.
- `readWidget` в тестах обработчика — заглушка теста `() => '<!doctype html><p>WIDGET-STUB</p>'`, которая записывает свои вызовы.
- `log` — функция, которая складывает аргументы в массив `logged`.
- `H = createHandler({ publicUrl: PUB, issuer: ISS, verifier, tools, readWidget, log })`. Параметр `issuer` утверждён на гейте 1 (раздел 6).
- `rpc(body, { auth = true, raw } = {})` — `new Request(PUB + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer ' + TOKEN } : {}) }, body: raw ?? JSON.stringify(body) })`.
- «Ответ JSON-RPC» — HTTP 200, тело `{ jsonrpc: '2.0', id, result }` или `{ jsonrpc: '2.0', id, error: { code, message } }`.
- `ToolError` — класс из `mcp/tools.mjs`. `INTERNAL_TEXT = 'Внутренняя ошибка сервера, попробуйте позже.'`.

**Служебные адреса**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-1 | `GET PUB + '/health'` без заголовка `Authorization` | 200, тело — JSON, глубоко равный `{ ok: true }`. `verifier.verify`, методы `tools` и `readWidget` не вызваны | `mcp/server.test.mjs` |
| AC-2 | `GET PUB + '/.well-known/oauth-protected-resource'` и `GET PUB + '/.well-known/oauth-protected-resource/mcp'` без `Authorization` | Оба — 200, тело глубоко равно `{ resource: 'https://mcp.test/mcp', authorization_servers: ['https://issuer.test/auth/v1'], scopes_supported: ['openid'], bearer_methods_supported: ['header'] }`: в `authorization_servers` — значение параметра `issuer` (утверждено на гейте 1). `verifier.verify` не вызван | `mcp/server.test.mjs` |
| AC-3 | `GET PUB + '/mcp'`, `DELETE PUB + '/mcp'`; `GET PUB + '/nope'`, `POST PUB + '/health'` | Для `/mcp` — 405 и заголовок `Allow: POST`. Для остальных — 404. Во всех случаях `verifier.verify`, `tools` и `readWidget` не вызваны | `mcp/server.test.mjs` |

**Авторизация**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-4 | `POST /mcp` с телами `initialize`, `tools/list`, `tools/call` (`start_session`), `resources/read` (`URI`) и уведомлением `{ jsonrpc: '2.0', method: 'notifications/initialized' }`, каждое в трёх вариантах: без `Authorization`; `Authorization: Bearer other.token.x`; `Authorization: Basic dXNlcjpwYXNz` | Каждый ответ — 401, заголовок `WWW-Authenticate` строго равен `Bearer resource_metadata="https://mcp.test/.well-known/oauth-protected-resource"`. Методы `tools` и `readWidget` не вызваны | `mcp/server.test.mjs` |
| AC-5 | `rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'start_session', arguments: { cap: 5 } } })` | `verifier.verify` вызван ровно один раз, с аргументом `'Bearer ' + TOKEN`. `tools.startSession` вызван ровно один раз, с `(TOKEN, { cap: 5 })`: токен — без префикса `Bearer ` | `mcp/server.test.mjs` |
| AC-6 | Подставной `Request` для `POST /mcp` без токена с телом 300 000 байт (больше предела) и отдельно — с невалидным JSON. У подставного `Request` обращения к `body`, `text`, `json`, `arrayBuffer`, `blob`, `formData` и `clone` отмечаются и бросают ошибку | 401 (не 413 и не ошибка разбора). Ни одного обращения к телу не отмечено, у исходного `Request` `bodyUsed === false`: токен проверяется раньше, чем читается тело | `mcp/server.test.mjs` |

**Протокол**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-7 | `initialize` с `params.protocolVersion`, равным `'2025-03-26'`, `'2025-06-18'` или `'2025-11-25'` | Ответ JSON-RPC с тем же `id`: `result.protocolVersion` равен запрошенной версии, `result.capabilities` глубоко равен `{ tools: {}, resources: {} }`, `result.serverInfo.name === 'lalepro-mcp'`, `result.serverInfo.version` — непустая строка | `mcp/server.test.mjs` |
| AC-8 | `initialize` с `protocolVersion: '2099-01-01'` и без `params` | `result.protocolVersion === '2025-11-25'` | `mcp/server.test.mjs` |
| AC-9 | `{ jsonrpc: '2.0', id: 'p1', method: 'ping' }` | Ответ JSON-RPC с `id: 'p1'`, `result` глубоко равен `{}` | `mcp/server.test.mjs` |
| AC-10 | С токеном: уведомления `{ jsonrpc: '2.0', method: 'notifications/initialized' }` и `{ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } }` | 202, пустое тело. Методы `tools` и `readWidget` не вызваны | `mcp/server.test.mjs` |
| AC-11 | С токеном: тело `{` (невалидный JSON); массив `[{ jsonrpc: '2.0', id: 1, method: 'ping' }]`; `{ id: 1, method: 'ping' }` без `jsonrpc`; `{ jsonrpc: '2.0', id: {}, method: 'ping' }`; `{ jsonrpc: '2.0', id: 1 }` без `method` | Первый — ответ JSON-RPC с `id: null` и `error.code === -32700`. Остальные — `error.code === -32600`, `id: null`. Методы `tools` не вызваны | `mcp/server.test.mjs` |
| AC-12 | `{ jsonrpc: '2.0', id: 7, method: 'prompts/list' }` | Ответ JSON-RPC с `id: 7`, `error.code === -32601` | `mcp/server.test.mjs` |
| AC-13 | С токеном: `tools/call` с телом ровно 262 144 байт (валидный JSON, дополненный пробелами) | Обычный ответ JSON-RPC, `tools.startSession` вызван | `mcp/server.test.mjs` |
| AC-14 | С токеном: тело 262 145 байт; отдельно — тело из 140 000 символов кириллицы внутри строки JSON (меньше 262 144 символов, но больше 262 144 байт в UTF-8) | 413. Методы `tools` и `readWidget` не вызваны. Предел считается в байтах | `mcp/server.test.mjs` |

**Инструменты**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-15 | `tools/list` | В `result.tools` ровно три инструмента с `name` `start_session`, `finish_session`, `get_learning_report`. У каждого непустой `description` | `mcp/server.test.mjs` |
| AC-16 | То же, `start_session` | `_meta.ui.resourceUri === URI`, `_meta['openai/outputTemplate'] === URI`, `annotations.readOnlyHint === true` | `mcp/server.test.mjs` |
| AC-17 | То же, `finish_session` и `get_learning_report` | `finish_session`: `annotations.readOnlyHint === false`, `annotations.idempotentHint === true`. `get_learning_report`: `annotations.readOnlyHint === true`. Ни у одного из них нет `_meta.ui.resourceUri` и `_meta['openai/outputTemplate']` | `mcp/server.test.mjs` |
| AC-18 | То же, `inputSchema` всех трёх | У каждого `type === 'object'`, `additionalProperties === false`. `start_session`: `properties` — ровно `cap`, `{ type: 'integer', minimum: 5, maximum: 100 }`, `cap` не обязателен. `finish_session`: `properties` — ровно `session` и `events`, оба в `required`, `events.type === 'array'`. `get_learning_report`: `properties` пуст | `mcp/server.test.mjs` |
| AC-19 | `tools/call` для `start_session` (`arguments: { cap: 5 }`), `finish_session` (`arguments: { session: { session_id: 's' }, events: [] }`) и `get_learning_report` (без ключа `arguments`) | Вызваны `tools.startSession`, `tools.finishSession`, `tools.learningReport` соответственно, каждый один раз, с `(TOKEN, args)`. `args` глубоко равен переданным `arguments`; без ключа `arguments` это `{}`. `result` глубоко равен `{ structuredContent: { tool: '<имя метода>' }, content: [{ type: 'text', text: 'TEXT-<имя метода>' }] }`, ключа `isError` нет | `mcp/server.test.mjs` |
| AC-20 | Promise `tools.finishSession` отклоняется с `new ToolError('STALE_REVISION', 'Прогресс изменился, начните новое занятие.')` | Ответ JSON-RPC (не `error`): `result` глубоко равен `{ isError: true, content: [{ type: 'text', text: 'STALE_REVISION: Прогресс изменился, начните новое занятие.' }] }` | `mcp/server.test.mjs` |
| AC-21 | Promise `tools.learningReport` отклоняется с `new Error('boom-SECRET-9')`; отдельно — с `new TypeError('fetch failed')` | `result` глубоко равен `{ isError: true, content: [{ type: 'text', text: 'INTERNAL: ' + INTERNAL_TEXT }] }`. Тело ответа не содержит `boom-SECRET-9` и `fetch failed` | `mcp/server.test.mjs` |
| AC-22 | `tools/call` с `name: 'drop_tables'`; без `name`; `name: 5` | Ответ JSON-RPC с `error.code === -32602`. Методы `tools` не вызваны | `mcp/server.test.mjs` |
| AC-23 | `tools/call` `start_session`: (а) `arguments` равен `null`, `[]`, `'x'` или `5`; (б) `arguments: { cap: 5, owner: 'x' }`; (в) `get_learning_report` с `arguments: { collection: 'X' }` | (а) Ответ JSON-RPC с `error.code === -32602`. (б), (в) `result.isError === true`, `content[0].text` начинается с `'INVALID_ARGUMENTS: '`, дальше непустой текст с кириллицей (раздел 6). Во всех случаях методы `tools` не вызваны | `mcp/server.test.mjs` |

**Ресурс виджета**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-24 | `resources/list`; `resources/read` с `params: { uri: URI }` | `resources/list`: `result.resources` — ровно один элемент, `uri === URI`, `mimeType === MIME`, непустой `name`; `readWidget` не вызван. `resources/read`: `result.contents` глубоко равен `[{ uri: URI, mimeType: MIME, text: '<!doctype html><p>WIDGET-STUB</p>' }]`, `readWidget` вызван один раз | `mcp/server.test.mjs` |
| AC-25 | `resources/read` с `uri: 'ui://lalepro/other.html'`; `'file:///etc/passwd'`; без `params` | Ответ JSON-RPC с `error.code === -32002` (ресурс не найден) для первых двух и `-32602` для последнего. `readWidget` не вызван | `mcp/server.test.mjs` |
| AC-26 | Экспорт `readWidget` из `mcp/server.mjs` (заглушка до t11) | Возвращает строку, которая начинается с `<!doctype html>` (без учёта регистра) и не содержит `http://` и `https://`: внешних загрузок нет | `mcp/server.test.mjs` |

**Лог и приватность**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-27 | По одному запросу из случаев справа, каждый на чистом `logged` | `log` вызван ровно один раз на запрос, с объектом, ключи которого ровно `method`, `tool`, `status`, `ms`. `ms` — конечное число `>= 0`. Значения `method`, `tool`, `status` (в фигурных скобках по порядку): `GET /health` → `{ 'GET /health', null, 200 }`; `GET` метаданных (любой из двух путей) → `{ 'GET /.well-known/oauth-protected-resource', null, 200 }`; путь `/nope` → `{ 'GET other', null, 404 }`; `POST /mcp` без токена (AC-4) → `{ 'POST /mcp', null, 401 }`; тело 262 145 байт → `{ 'POST /mcp', null, 413 }`; `tools/list` → `{ 'tools/list', null, 200 }`; `tools/call` `start_session` с успехом → `{ 'tools/call', 'start_session', 200 }`; AC-20 → `{ 'tools/call', 'finish_session', 'STALE_REVISION' }`; AC-21 → `{ 'tools/call', 'get_learning_report', 'INTERNAL' }`; AC-22 с `drop_tables` → `{ 'tools/call', null, -32602 }`; уведомление (AC-10) → `{ 'notification', null, 202 }`; метод `'x/BODY-MARKER-3'` с `id` → `{ 'unknown', null, -32601 }`; невалидный JSON → `{ 'POST /mcp', null, -32700 }` | `mcp/server.test.mjs` |
| AC-28 | Все запросы AC-4…AC-27. В телах есть метки: `arguments: { cap: 5, note: 'BODY-MARKER-1' }`, `session_id: 'BODY-MARKER-2'`, имя инструмента `'BODY-MARKER-4'`, метод `'x/BODY-MARKER-3'`; `verifier` возвращает `sub: SUB` | `JSON.stringify(logged)` не содержит `SECRET-TOKEN-7`, `SUB`, `0f3c9a51`, `BODY-MARKER`, `boom-SECRET-9`. На время запросов тест подменяет `console.log`, `console.info`, `console.warn`, `console.error`, `console.debug`, `process.stdout.write` и `process.stderr.write`: ни один не вызван — `log` единственный вывод обработчика | `mcp/server.test.mjs` |
| AC-29 | Исходники `mcp/server.mjs` и `mcp/main.mjs` | Не содержат `lalepro-mcp.re-dish.com` и `dlnvoxuvsrhbpygixhsa`: адреса берутся только из окружения | `mcp/server.test.mjs` |
| AC-33 | `logLine({ method: 'tools/call', tool: 'start_session', status: 200, ms: 3 })` и `logLine({ method: 'POST /mcp', tool: null, status: 401, ms: 0 })` — экспорт из `mcp/server.mjs` | Каждый результат — строка без `\n` и `\r`. `JSON.parse` даёт объект с ключами ровно `time`, `method`, `tool`, `status`, `ms`; `method`, `tool`, `status`, `ms` равны переданным; `time` — строка, `Date.parse(time)` не `NaN`. Вызов `logLine` ничего не пишет в консоль, `stdout` и `stderr` (подмена, как в AC-28) | `mcp/server.test.mjs` |
| AC-34 | `lines = []`; `H2 = createHandler({ ..., log: e => lines.push(logLine(e)) })` с теми же `PUB`, `ISS`, `verifier`, `readWidget`. `tools.startSession` разрешается в `{ structuredContent: { cards: [{ card_id: 'CARD-ID-MARKER-5', front: 'CARD-TEXT-MARKER-6' }] }, text: 'CARD-TEXT-MARKER-6' }`. По очереди 8 запросов: `GET /health`; `GET /nope`; `GET /mcp`; `POST /mcp` без токена с `arguments: { note: 'BODY-MARKER-1' }`; с токеном тело 262 145 байт с `BODY-MARKER-1`; с токеном уведомление `notifications/initialized`; с токеном `tools/call` `start_session` с `arguments: { cap: 5 }`; с токеном `tools/call` `finish_session` с `arguments: { session: { session_id: 'BODY-MARKER-2' }, events: [{ card_id: 'CARD-ID-MARKER-5', grade: 'good' }] }` | `lines.length === 8`: ровно одна строка на каждый запрос, в том числе на 401, 404, 405, 413, уведомление и вызов инструмента. Статусы строк по порядку: 200, 404, 405, 401, 413, 202, 200, 200. Каждая строка разбирается как в AC-33. `lines.join('\n')` не содержит `SECRET-TOKEN-7`, `0f3c9a51`, `SUB-SECRET`, `CARD-ID-MARKER`, `CARD-TEXT-MARKER`, `BODY-MARKER`. Пустой `lines` проваливает проверку | `mcp/server.test.mjs` |

**Запуск `mcp/main.mjs`.** Дочерний процесс `node mcp/main.mjs` из корня репозитория с явным `env` (без наследования переменных окружения теста, кроме `PATH` и `SYSTEMROOT`). Синтетические значения: `MCP_PUBLIC_URL=https://mcp.test`, `SUPABASE_URL=https://supabase.test`, `SUPABASE_PUBLISHABLE_KEY=sb_publishable_test`, `PORT` — свободный порт, найденный тестом.

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-30 | Одна из `MCP_PUBLIC_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` не задана или равна `''` (6 случаев), остальные заданы | Процесс завершается сам в пределах 5 с с ненулевым кодом. `stderr` содержит имя недостающей переменной | `mcp/server.test.mjs` или `mcp/main.test.mjs` |
| AC-31 | Все переменные заданы | В пределах 5 с: `GET http://127.0.0.1:<PORT>/health` → 200 `{ ok: true }`; `GET /.well-known/oauth-protected-resource` → `resource === 'https://mcp.test/mcp'`, `authorization_servers` глубоко равен `['https://supabase.test/auth/v1']`; `POST /mcp` без токена → 401 с `WWW-Authenticate: Bearer resource_metadata="https://mcp.test/.well-known/oauth-protected-resource"`. Затем тест завершает процесс | `mcp/server.test.mjs` или `mcp/main.test.mjs` |
| AC-32 | Все переменные заданы; новый процесс получает по очереди ровно два запроса: `GET /health`, затем `POST /mcp` с `Authorization: Bearer hdr.SECRET-TOKEN-7.sig` и телом с `BODY-MARKER-1` | Ответ на `POST` — 401: заголовок синтетического токена не разбирается как JSON, поэтому `verify` из `mcp/auth.mjs` возвращает `null` без запроса JWKS и без сети. В пределах 5 с после второго ответа в `stdout` ровно две непустые строки, каждая — JSON-объект с ключами ровно `time`, `method`, `tool`, `status`, `ms`, `Date.parse(time)` не `NaN`. Первая: `method === 'GET /health'`, `tool === null`, `status === 200`. Вторая: `method === 'POST /mcp'`, `tool === null`, `status === 401`. `stdout` и `stderr` не содержат `SECRET-TOKEN-7`, `BODY-MARKER-1`, `sb_publishable_test` | `mcp/server.test.mjs` или `mcp/main.test.mjs` |

## 3. Что меняется

- **Новый модуль `mcp/server.mjs`** (ES-модуль, Node 22, без npm-зависимостей). Импортирует только `ToolError` из `mcp/tools.mjs`.
  - `export function createHandler({ publicUrl, issuer, verifier, tools, readWidget, log }) → (request: Request) => Promise<Response>`.
  - `export function logLine({ method, tool, status, ms }, now = new Date()) → string` — форматирует запись лога: `JSON.stringify({ time: now.toISOString(), method, tool, status, ms })` (время — параметром, по умолчанию текущее; гейт 1, уточнение диспетчера), одна строка без перевода строки, ключи ровно эти пять (AC-33). Ничего не выводит сама (утверждено на гейте 1).
  - `export function readWidget() → string` — заглушка HTML до t11, без внешних ссылок (AC-26). t11 заменит её тело на `session.html` со встроенным `flow.js`.
  - Маршрутизация по `new URL(request.url).pathname`. Хост и query не используются.
    1. `GET /health` → 200 `{"ok":true}`.
    2. `GET /.well-known/oauth-protected-resource` и `GET /.well-known/oauth-protected-resource/mcp` → 200 и метаданные (AC-2).
    3. `/mcp` с методом, отличным от `POST`, → 405 и `Allow: POST`. Прочие пути и методы → 404.
    4. `POST /mcp`: сначала `verifier.verify(request.headers.get('authorization'))`. Результат `null` → 401 и `WWW-Authenticate` из AC-4. Тело при этом не читается. Затем тело читается потоком не больше 262 144 байт; больше → 413, чтение прерывается. Затем JSON-RPC.
  - JSON-RPC (один объект, без пакетов):
    - разбор не удался → `-32700`, `id: null`; не объект, массив, `jsonrpc !== '2.0'`, `method` не строка → `-32600`, `id: null`;
    - нет ключа `id` → уведомление: 202, пустое тело, ничего не вызывается;
    - `id` не строка и не число → `-32600`, `id: null`;
    - `initialize`: поддерживаемые версии `['2025-03-26', '2025-06-18', '2025-11-25']`, как в `supabase/functions/lalepro-al2-auth/auth.mjs` (AL.2). Если запрошена поддерживаемая, она и возвращается, иначе `'2025-11-25'`. `capabilities: { tools: {}, resources: {} }`, `serverInfo: { name: 'lalepro-mcp', version }`;
    - `ping` → `{}`;
    - `tools/list` → три инструмента (AC-15…AC-18). Текст `description` — на усмотрение исполнителя (дизайн, «Оставлено исполнителю»). Он должен сказать агенту, что `start_session` открывает виджет, а `finish_session` получает `session` из `start_session` без изменений;
    - `tools/call`: `name` → метод (`start_session` → `startSession`, `finish_session` → `finishSession`, `get_learning_report` → `learningReport`); неизвестное имя → `-32602`. `arguments`: нет ключа → `{}`; не простой объект → `-32602`; ключ вне `properties` схемы инструмента → `isError` `INVALID_ARGUMENTS` (раздел 6). Вызов `tools[метод](token, args)`, где `token` — значение заголовка без `Bearer `. Успех → `{ structuredContent, content: [{ type: 'text', text }] }`. `ToolError` → `{ isError: true, content: [{ type: 'text', text: code + ': ' + message }] }`. Любое другое исключение → то же для `new ToolError('INTERNAL')`, текст исключения в ответ не попадает;
    - `resources/list` → `{ resources: [{ uri: URI, name, mimeType: MIME }] }`;
    - `resources/read`: `params.uri === URI` → `{ contents: [{ uri: URI, mimeType: MIME, text: readWidget() }] }`; другая строка → `-32002`; нет `params.uri` или не строка → `-32602`;
    - прочие методы → `-32601`.
  - Ответы JSON — `Content-Type: application/json`, `Cache-Control: no-store`. Ошибки JSON-RPC идут с HTTP 200, как в AL.2.
  - Лог: ровно один вызов `log({ method, tool, status, ms })` на запрос, в том числе на 401, 404, 405, 413. Значения:
    - `method` — для разобранного JSON-RPC: имя, если это один из шести поддерживаемых методов (`initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`); `'notification'` для уведомлений; `'unknown'` для прочих. Иначе — `'<HTTP-метод> <путь>'`, где путь — `/health`, `/.well-known/oauth-protected-resource` (оба варианта), `/mcp` или `other`. Строки из запроса в лог не копируются;
    - `tool` — имя инструмента, если это один из трёх, иначе `null`;
    - `status` — HTTP-статус для ответов без JSON-RPC и для 202; `200` для успешного JSON-RPC; код ошибки JSON-RPC (число); `code` `ToolError` (строка) для `isError`;
    - `ms` — длительность обработки в миллисекундах.
  - Модуль ничего не пишет в консоль и не хранит состояние между запросами. `sub` и `clientId` из верификатора дальше проверки не используются.
- **Новый файл `mcp/main.mjs`** — точка входа (`CMD` из Task 9).
  - Читает `MCP_PUBLIC_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` и `PORT` (по умолчанию `8080`). Если любая из первых трёх пуста или не задана, пишет в `stderr` имена недостающих переменных без значений и завершается с кодом 1. Сервер не запускается.
  - Завершающие `/` в `MCP_PUBLIC_URL` и `SUPABASE_URL` отбрасываются (раздел 6).
  - Сборка: `issuer = SUPABASE_URL + '/auth/v1'`; `verifier = createVerifier({ issuer })`; `store = createStore({ origin: SUPABASE_URL, publishableKey, fetch })`; `tools = createTools({ engine: loadEngine(), store })`; `readWidget` — из `server.mjs`; `log = entry => process.stdout.write(logLine(entry) + '\n')`, где `logLine` — из `server.mjs` (утверждено на гейте 1). `issuer` передаётся и в `createVerifier`, и в `createHandler` — один и тот же адрес без завершающего `/`.
  - `node:http`: `IncomingMessage` превращается в `Request` (`method`, заголовки, тело потоком, `duplex: 'half'`), ответ `Response` — обратно. Тело в память целиком до обработчика не читается: предел 413 действует в обработчике.
  - Слушает `PORT` на всех интерфейсах: в Compose сервис доступен только `cloudflared`, портов наружу нет (дизайн, «Где лежит код»).
  - Другого вывода, кроме строк лога и сообщения о недостающих переменных, нет.
- **Схема данных не меняется.** Новых зависимостей и внешних сервисов нет: `node:http`, `fetch`, модули `mcp/`.
- **Документация:** задача её не меняет. Инструкция владельцу и переменные окружения описываются в `mcp/README.md` (Task 9).
- **Существующие тесты** не меняются. Новые приёмочные тесты — `mcp/server.test.mjs` и, если test-author вынесет AC-30…AC-32, `mcp/main.test.mjs`. `mcp/**/*.test.mjs` уже входит в `TEST_FILES` и `gate2()`.

```files
mcp/server.mjs
mcp/main.mjs
```

## 4. Вне рамок

- Виджет `mcp/widget/session.html`, `flow.js`, замена заглушки `readWidget` и `_meta` ресурса виджета (`ui.csp`, `ui.domain`) — t11 (Task 7).
- `Dockerfile`, `compose.yml`, workflow, `HEALTHCHECK`, обработка `SIGTERM`, `mcp/README.md` — Task 9.
- Логика инструментов, тексты `ToolError` и проверка содержимого аргументов (`cap`, `session`, `events`) — t9 (`mcp/tools.mjs`). Правки `mcp/tools.mjs`, `mcp/auth.mjs`, `mcp/store.mjs`, `mcp/engine-host.mjs`.
- Поток SSE, `GET /mcp`, `Mcp-Session-Id`, пакетные JSON-RPC, `prompts`, `completions`, подписки на ресурсы.
- CORS и `OPTIONS`: клиенты ChatGPT и Claude обращаются к серверу со своих серверов.
- Проверка `Content-Type` и `Accept` запроса.
- Свой сервер авторизации, привязка токена к ресурсу (RFC 8707), списки клиентов и владельцев в окружении (дизайн, «Авторизация»).
- Ограничение частоты запросов.

## 5. Данные пользователей

Через сервер проходят токен владельца (заголовок `Authorization`), тела запросов агента (`session`, оценки) и ответы инструментов (карточки, прогресс-агрегаты, аналитика). Цель — провести занятие и записать его. Получатели: `verifier` (проверка подписи по JWKS издателя), `tools` → `store` (PostgREST личного проекта с тем же токеном), агент владельца (ответ). Сервер без состояния: ничего не сохраняет. `sub` и `clientId` дальше проверки не идут. В лог попадают только время, имя метода или инструмента из фиксированного списка, код результата и длительность. Токена, `sub`, `card_id`, текстов карточек, тел, текстов исключений в логе нет (AC-27, AC-28, AC-32, AC-34). В тестах только синтетические данные и адреса `*.test` (GEN-07).

## 6. Решения по умолчанию — подтвердить на гейте 1

Владелец принял все решения этого раздела на гейте 1 (2026-12-14).

| Вопрос | Предлагаемое решение | Почему |
|---|---|---|
| Откуда `issuer` для `authorization_servers` | **Утверждено на гейте 1 как поправка к интерфейсу Task 6 и task.md:** `createHandler({ publicUrl, issuer, verifier, tools, readWidget, log })`. `main.mjs` передаёт `SUPABASE_URL + '/auth/v1'` без завершающего `/` — тот же адрес, что получает `createVerifier` (AC-2, AC-31) | В сигнатуре из task.md издателя нет, а `verifier` из t7 его не отдаёт. Дизайн: метаданные указывают на `<проект>/auth/v1` |
| Что проверять первым в `POST /mcp` | Токен, до чтения тела: без токена — всегда 401, даже для огромного или битого тела и для уведомлений (AC-4, AC-6). 413 и 202 — только с валидным токеном | task.md: «Токен проверяется до любого обращения к данным»; так меньше работы для чужих запросов |
| Как считать 256 КБ | 262 144 байт тела в UTF-8; ровно 262 144 — допустимо, 262 145 — 413 | Предел про объём, а не про символы |
| Лишние ключи в `arguments` | Сервер сам отклоняет ключи вне `properties` схемы: `isError`, текст `INVALID_ARGUMENTS: <русский текст>`, инструмент не вызывается. `arguments`, который не объект, — ошибка протокола `-32602` | Схемы объявляют `additionalProperties: false` (task.md), а `tools.mjs` лишние ключи не проверяет, например `{ cap: 5, owner: 'x' }` прошёл бы. Ошибки ввода в MCP 2025-11-25 возвращаются как ошибки выполнения инструмента. Код `INVALID_ARGUMENTS` — тот же, что в t9 |
| Исключение из `tools`, которое не `ToolError` | `isError` с текстом `INTERNAL: Внутренняя ошибка сервера, попробуйте позже.` (`new ToolError('INTERNAL')`), без текста исключения | `tools.mjs` уже так оборачивает ошибки (t9, гейт 1, п. 2); сервер повторяет это как вторую линию защиты |
| `resources/read` с чужим URI | `-32002` (Resource not found в спецификации MCP); без `uri` — `-32602` | Коды из спецификации MCP |
| Поле `status` в логе | HTTP-статус; `200` для успешного JSON-RPC; код JSON-RPC-ошибки; `code` `ToolError` | «Код результата» из дизайна. `code` (`STALE_REVISION`) не персональный и нужен, чтобы видеть отказы записи |
| Поле `method` в логе | Только из фиксированного списка (`'unknown'`, `'notification'`, `'<HTTP> <путь>'`); строка из запроса не копируется | Метод и имя инструмента приходят от клиента и могут содержать что угодно |
| Формат строки лога | **Утверждено на гейте 1:** экспортируемая функция `logLine(entry) → string` в `mcp/server.mjs`, JSON в одну строку с ключами ровно `time` (ISO 8601, UTC), `method`, `tool`, `status`, `ms`; `main.mjs` пишет `logLine(...) + '\n'` в `stdout` (AC-33, AC-34, AC-32) | Формат проверяется без запуска процесса, а пустой лог не проходит приёмку. Удобно `docker logs`. Время UTC — служебная метка, а не дата занятия (GEN-08 о датах занятий) |
| `serverInfo` | `{ name: 'lalepro-mcp', version: <строка> }`, значение версии — на усмотрение исполнителя | Нужно поле `initialize`; имени нет в решениях |
| Ответы на другие маршруты | `/mcp` не-`POST` → 405 `Allow: POST`; прочее → 404; ни то, ни другое не требует токена | Streamable HTTP: сервер без SSE отвечает 405 на `GET` |
| Завершающий `/` в адресах окружения | `main.mjs` его отбрасывает | Иначе `resource` выйдет `https://…//mcp`, и коннектор не сопоставит ресурс |
| Где `readWidget`-заглушка | Экспорт `readWidget` из `mcp/server.mjs`; `main.mjs` передаёт его в `createHandler` | t11 по своему task.md меняет `readWidget` именно в `mcp/server.mjs` |

## 7. Открытые вопросы

Все вопросы закрыты владельцем на гейте 1 (2026-12-14), в t10 ничего не добавляют.

1. **Токен отозван в Supabase, но подпись ещё валидна** (после входа в приложение, дизайн, «Авторизация»). Код ошибки зависит от того, что ответит PostgREST: `store` вернёт `AUTH_REQUIRED` при HTTP 401/403 или `NO_PROFILE`, если под RLS результат пуст. Сервер ответит `isError` с этим кодом и HTTP 200, и клиент сам не поймёт, что нужна повторная авторизация. AL.2 в таком случае добавлял в результат `_meta["mcp/www_authenticate"]`. **Решение:** в t10 не делается. Поведение проверяется на приёмке (Task 10: «после нового входа в приложение коннектор просит авторизацию заново»). Если клиент не просит авторизацию — отдельная задача.
2. **Доступ виджета к `finish_session` в ChatGPT** (`_meta["openai/widgetAccessible"]`, `_meta.ui.visibility`) и **`securitySchemes` у инструментов** (были в AL.2). **Решение:** переносится в t11, t10 их не добавляет.
3. **Объявление расширения MCP Apps в `capabilities`.** **Решение:** переносится в t11. В t10 `capabilities` ровно `{ tools: {}, resources: {} }` (AC-7).

Ответы на замечания критика (раунд 1): F-1 — AC-32 и AC-34 требуют ровно одну строку лога на запрос, AC-33 — формат `logLine`. F-2 — параметр `issuer` утверждён на гейте 1 (раздел 6). F-3 — поддельные `verify` и `tools` асинхронны, AC-20 и AC-21 проверяют отклонённый Promise. F-4 — AC-6 проверяет подставным `Request`, что тело не читалось. F-5 — раздел 1 уточнён: 401 относится к `POST /mcp`. F-6 — открытый вопрос 1 переформулирован.

## 8. Сквозная проверка

```bash
node --test mcp/*.test.mjs
node scripts/pipeline/gate2.mjs t10
```

Ручной сценарий (по желанию, без данных владельца): `MCP_PUBLIC_URL=http://localhost:8080 SUPABASE_URL=https://supabase.test SUPABASE_PUBLISHABLE_KEY=x node mcp/main.mjs`, затем `curl -i localhost:8080/health` → 200 и `curl -i -X POST localhost:8080/mcp` → 401 с `WWW-Authenticate`. В `stdout` — две JSON-строки лога. Подключение коннектора в ChatGPT и Claude — на приёмке эпика (Task 10).
