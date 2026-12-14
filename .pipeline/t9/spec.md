# t9 — mcp/T5: инструменты start_session, finish_session, get_learning_report

Источник: issue #9 (эпик #4). Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, разделы «Инструменты», «Поток занятия», «Риски» (смена дня, параллельная работа с приложением), «Анти-цели». План: `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 5, Global Constraints, Review Focus 1–4. Интерфейсы зависимостей: `mcp/engine-host.mjs` (t6, `.pipeline/t6/spec.md`) и `mcp/store.mjs` (t8, `.pipeline/t8/spec.md`, коды `StoreError` с гейта 1). Гейт 1 t9 (2026-12-14): `.pipeline/t9/gate1_feedback.md`.

## 1. Цель

У MCP-сервера появляется модуль `mcp/tools.mjs` с логикой трёх инструментов. `start_session` строит план занятия на сегодня (по Мадриду) теми же правилами движка, что и приложение. `finish_session` проверяет занятие локально и записывает его через `lp_commit_session` датой начала занятия. `get_learning_report` отдаёт агрегаты «ИИ-учителя» без сырых событий. Любая ошибка приходит агенту как `ToolError` с кодом и русским текстом, который можно сказать владельцу. Непредвиденные ошибки приходят с кодом `INTERNAL` и без текста исходного исключения. HTTP-обёртка инструментов — задача Task 6, здесь её нет.

## 2. Критерии приёмки

Все проверки — в `mcp/tools.test.mjs`, без сети. Обозначения:

- `E = loadEngine()` из `mcp/engine-host.mjs`.
- Фикстура (как в t6): `C` — `content/accepted/f4-v2/catalog_candidate_v2.json` (документ каталога целиком), `S` — `settings.json`, `P` — `progress.example.json`. Всё читается `JSON.parse` из корня репозитория.
- Подделанный `store` — объект `{ loadSnapshot(token), commit(token, args) }`. Он записывает свои вызовы и по умолчанию отдаёт снимок `{ catalogVersion: 2, settings: S, progress: P, revision: P.revision, cards: C }`. Ошибки хранилища тест бросает как `new StoreError(code)` из `mcp/store.mjs`.
- `T = createTools({ engine: E, store, now, newId })`, где `newId = () => 'mcp-test-1'`. Если не сказано иное, `now = () => new Date('2026-12-13T12:00:00Z')`.
- `token = 'tok.SECRET-123'`.
- Результаты движка — объекты другого realm (t6, раздел 6). Значения из движка тест сравнивает через `JSON.stringify` или по полям, а не через `deepStrictEqual` с литералом.
- `ToolError` — класс, который экспортирует `mcp/tools.mjs`.
- `INTERNAL_TEXT = 'Внутренняя ошибка сервера, попробуйте позже.'` (гейт 1, п. 2).

**start_session**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-1 | `T.startSession(token, {})`, снимок по умолчанию | `store.loadSnapshot` вызван ровно один раз, с `token`; `store.commit` не вызван. В `structuredContent`: `session` глубоко равен `{ session_id: 'mcp-test-1', date: '2026-12-13', base_revision: 0, catalog_version: 2, settings_revision: 0, cap: null }`; `speech_locale === 'es-ES'`; `show_examples === true`; `rules` — непустая строка. `text` — непустая строка | `mcp/tools.test.mjs` |
| AC-2 | То же; `r = E.plan(C, S, P, '2026-12-13', 'mcp-test-1')` | `cards.map(x => [x.card_id, x.direction])` равен `r.first_pass.map(x => [x.card_id, x.direction])` по порядку (6 карточек); `attempt_cap`, `due_count`, `new_count` равны одноимённым полям `r` (20, 0, 6); `cards[i].n === i + 1` | `mcp/tools.test.mjs` |
| AC-3 | То же | Для каждой карточки `x` из `cards`, где `k` — карточка каталога `C.cards` с `id === x.card_id`: `x.direction === 'es-ru'`, `x.front === k.text`, `x.back === k.meaning`, `x.type === k.type`, `x.examples` глубоко равен `k.examples` | `mcp/tools.test.mjs` |
| AC-4 | `T.startSession(token, { cap: 5 })`; `r = E.plan(C, {...S, cards_per_session: 5}, P, '2026-12-13', 'mcp-test-1')` | `cards` совпадает с `r.first_pass`, как в AC-2 (2 карточки), `attempt_cap === 5`, `session.cap === 5`. С `cap: 100` вызов успешен, `session.cap === 100`, `attempt_cap === 100` | `mcp/tools.test.mjs` |
| AC-5 | `cap` равен `4`, `101`, `5.5`, `'10'` или `null` | Отклонение с `ToolError`, `code === 'INVALID_ARGUMENTS'`, `message` — непустая строка с кириллицей. `store.loadSnapshot` не вызван | `mcp/tools.test.mjs` |
| AC-6 | Снимок с `settings = {...S, direction: 'reverse', show_examples: false}` (Review Focus 4) | `cards` не пуст; у каждой карточки `direction === 'ru-es'`, `front === k.meaning` (русский), `back === k.text`, `examples` глубоко равен `[]`; `show_examples === false` | `mcp/tools.test.mjs` |
| AC-7 | Снимок с `settings = {...S, new_cards_percent: 0}`: на пустом прогрессе план пуст | `cards` глубоко равен `[]`, `new_count === 0`, `due_count === 0`; `text` содержит «карточек нет» (раздел 6) | `mcp/tools.test.mjs` |
| AC-8 | `now` = `new Date('2026-12-13T23:30:00Z')` (в Мадриде уже 00:30 14 декабря) | `session.date === '2026-12-14'`. С тем же `now` и снимком, где `settings = {...S, timezone: 'UTC'}`, — `session.date === '2026-12-13'`: день считается в поясе из настроек, а не в поясе машины (GEN-08) | `mcp/tools.test.mjs` |
| AC-9 | `createTools({ engine: E, store })` без `newId` и `now`, вызов `startSession(token, {})` | `session.session_id` соответствует `/^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/` | `mcp/tools.test.mjs` |
| AC-10 | Ответ AC-1 (6 карточек), `sc = structuredContent` | `text.includes(JSON.stringify(sc.session))` — объект `session` целиком, в том виде, в каком его возвращают в `finish_session`. Для каждой карточки `x` из `sc.cards` `text` содержит `x.card_id`, `x.direction`, `x.front` и `x.back`. Это копия для клиента без интерфейса (гейт 1, п. 1) | `mcp/tools.test.mjs` |

**finish_session.** Ниже `st` — `structuredContent` вызова `T.startSession(token, {})` на снимке по умолчанию, `f = st.cards`. Если не сказано иное, `ev = [{card_id: f[0].card_id, direction: f[0].direction, rating: 'known', pass: 1}, {card_id: f[1].card_id, direction: f[1].direction, rating: 'unknown', pass: 1}, {card_id: f[1].card_id, direction: f[1].direction, rating: 'unknown', pass: 2}]`. `A = E.apply(C, S, P, { session_id: 'mcp-test-1', date: '2026-12-13', base_revision: 0, events: ev })`. По умолчанию `store.commit` отвечает `{ status: 'applied', progress: A }`.

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-11 | `T.finishSession(token, { session: st.session, events: ev })` | `store.loadSnapshot` вызван один раз; `store.commit` — один раз, с `token` и вторым аргументом, глубоко равным `{ catalogVersion: 2, settingsRevision: 0, session: { session_id: 'mcp-test-1', date: '2026-12-13', base_revision: 0, events: ev }, cap: null }`. `structuredContent.status === 'committed'`, `first_pass_counts` глубоко равен `{ known: 1, hard: 0, unknown: 1 }`; `text` — непустая строка | `mcp/tools.test.mjs` |
| AC-12 | Как AC-11, но `commit` отвечает `{ status: 'applied', progress: {...A, states: Z} }`, где `Z = { 'x1:es-ru': {due: '2026-12-10'}, 'x2:es-ru': {due: '2026-12-14'}, 'x3:ru-es': {due: '2026-12-20'}, 'x4:es-ru': {due: '2026-12-21'} }` | `due_tomorrow === 2` (срок `<=` 2026-12-14), `due_week === 3` (срок `<=` 2026-12-20). Счёт идёт по прогрессу из ответа RPC и дате занятия `session.date` | `mcp/tools.test.mjs` |
| AC-13 | Review Focus 1: `now` при `startSession` = `new Date('2026-12-13T22:59:00Z')` (23:59 в Мадриде), при `finishSession` = `new Date('2026-12-13T23:05:00Z')` (00:05 14 декабря); `events` по плану этого старта. `commit` отвечает `{ status: 'applied', progress: {...A, states: W} }`, где `W = { 'x1:es-ru': {due: '2026-12-15'}, 'x2:es-ru': {due: '2026-12-21'} }` | `st.session.date === '2026-12-13'`; `store.commit` вызван с `session.date === '2026-12-13'`; `due_tomorrow === 0`, `due_week === 1` (отсчёт от 2026-12-13; от даты финиша вышло бы 1 и 2) | `mcp/tools.test.mjs` |
| AC-14 | Review Focus 3: `commit` отвечает `{ status: 'already_applied', progress: A }` | `structuredContent.status === 'already_applied'`, `first_pass_counts` — как в AC-11 | `mcp/tools.test.mjs` |
| AC-15 | Повторная отправка после записи: `loadSnapshot` при финише отдаёт `progress: A, revision: 1` (занятие `mcp-test-1` уже в прогрессе), `commit` отвечает `already_applied` | `store.commit` вызван (локальная проверка пропускает уже записанное занятие), результат `status === 'already_applied'` | `mcp/tools.test.mjs` |
| AC-16 | Review Focus 2: `store.commit` бросает `new StoreError('STALE_REVISION')` | Отклонение с `ToolError`, `code === 'STALE_REVISION'`, `message` содержит «начните новое занятие» | `mcp/tools.test.mjs` |
| AC-17 | Review Focus 2, вариант до RPC. Приложение записало своё занятие: `loadSnapshot` при финише отдаёт `progress: B, revision: 1`, где `B = E.apply(C, S, P, { session_id: 'app-1', date: '2026-12-13', base_revision: 0, events: [первое событие ev] })` | `ToolError` `STALE_REVISION`, текст — как в AC-16; `store.commit` не вызван (раздел 6) | `mcp/tools.test.mjs` |
| AC-18 | Настройки или каталог сменились после старта: снимок при финише с `settings = {...S, revision: 1}`; отдельно — с `catalogVersion: 3` | В обоих случаях `ToolError` `SNAPSHOT_CONFLICT`, `message` содержит «настройк»; `store.commit` не вызван. Если `commit` сам бросает `StoreError('SNAPSHOT_CONFLICT')`, результат тот же (раздел 6) | `mcp/tools.test.mjs` |
| AC-19 | Событие с карточкой вне плана: `ev` плюс `{card_id: x, direction: 'es-ru', rating: 'known', pass: 1}`, где `x` — `id` карточки из `C.cards`, которой нет среди `f` | `ToolError` `INVALID_EVENTS`, `message` содержит текст ошибки движка `Invalid event`; `store.commit` не вызван | `mcp/tools.test.mjs` |
| AC-20 | `cap` занятия учитывается при проверке. Старт с `{ cap: 5 }` (2 карточки); финиш с событием `pass: 1` по `card_id` третьей карточки плана без `cap` (из AC-2) | `INVALID_EVENTS`, `store.commit` не вызван. Финиш того же старта с событиями только по его двум карточкам: `store.commit` вызван с `cap: 5` | `mcp/tools.test.mjs` |
| AC-21 | `finishSession(token, x)`, где `x` — `{ session: s, events: ev }` с `s = {...st.session, …}`, кроме первых двух случаев. Случаи: без `session`; `session` не объект; в `session` нет одного из ключей `session_id`, `date`, `base_revision`, `catalog_version`, `settings_revision`, `cap`; `session_id` равен `''` или `5`; `date` равен `'13.12.2026'`, `'2026-12-13T00:00'` или `20261213`; каждое из `base_revision`, `catalog_version`, `settings_revision` равно `'0'`, `-1`, `1.5` или `null`; `cap` равен `4`, `101`, `5.5` или `'10'`; `events` отсутствует или равен `{}` | `ToolError` `INVALID_ARGUMENTS`, `message` — непустая строка с кириллицей; ни `loadSnapshot`, ни `commit` не вызваны. В частности, `base_revision: '0'` при снимке с `revision: 0` даёт `INVALID_ARGUMENTS`, а не `STALE_REVISION` или `INVALID_EVENTS` (гейт 1, п. 3) | `mcp/tools.test.mjs` |

**get_learning_report.** Ниже `Q = E.apply(C, S, P, { session_id: 's1', date: '2026-12-13', base_revision: 0, events: [по событию pass 1 на каждую из 6 карточек плана: 'known', 'hard', 'unknown', 'unknown', 'known', 'hard'] })`; снимок с `progress: Q, revision: 1`; `now = () => new Date('2026-12-14T09:00:00Z')`.

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-22 | `T.learningReport(token, {})` | `store.loadSnapshot` вызван один раз с `token`, `commit` не вызван. Ключи `structuredContent` — ровно `analytics`, `adaptive`, `assignments`, `week`. Их `JSON.stringify` равен `JSON.stringify` от `E.teacherAnalytics`, `E.teacherAdaptive`, `E.teacherAssignments`, `E.teacherCalendarWeek` соответственно, вызванных с `(C, S, Q, '2026-12-14')`. `text` — непустая строка | `mcp/tools.test.mjs` |
| AC-23 | То же | Обход `structuredContent` на любую глубину не находит ключей `review_log` и `states`, а ключ `sessions` если и есть, то только со значением-числом (счётчик `week.sessions`, гейт 1, п. 4). Ни в `structuredContent`, ни в `text` нет строк `s1:1`…`s1:6` (`event_id` сырых событий) | `mcp/tools.test.mjs` |

**Ошибки — во всех трёх инструментах**

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-24 | `loadSnapshot` бросает `new StoreError(code)`, проверяется в каждом инструменте. Дополнительно `commit` бросает `new StoreError(code)` в `finishSession`. `code` пробегает все коды t8: `AUTH_REQUIRED`, `NO_PROFILE`, `CATALOG_NOT_FOUND`, `UPSTREAM_ERROR`, `UPSTREAM_UNAVAILABLE` и 17 кодов `commit_session` из `.pipeline/t8/spec.md`, раздел 3 | Отклонение с `ToolError` (`err instanceof ToolError`, `err instanceof Error`), `err.code === code`, `err.message` — непустая строка с кириллицей, без подстроки `tok.SECRET-123`; `String(err)` её тоже не содержит | `mcp/tools.test.mjs` |
| AC-25 | Те же случаи для отдельных кодов | `message` содержит: для `STALE_REVISION` — «начните новое занятие»; для `SNAPSHOT_CONFLICT` — «настройк»; для `UPSTREAM_UNAVAILABLE` — «повтор»; для `AUTH_REQUIRED` — «авториз»; для `NO_PROFILE` — и «профил», и «доступ»: обе возможные причины (гейт 1 t8: «нет профиля или у этого подключения нет доступа»; гейт 1 t9) | `mcp/tools.test.mjs` |
| AC-26 | Непредвиденные исключения (гейт 1, п. 2): (а) `startSession(token, {})` на снимке с `settings = {...S, cards_per_session: 4}` — `engine.plan` бросает `Invalid setting cards_per_session`; (б) `learningReport(token, {})` с `engine` — обёрткой над `E`, где `teacherAnalytics` бросает `new Error('engine-boom-7')`, а остальные методы делегируют `E`; (в) в каждом из трёх инструментов `loadSnapshot` бросает `new TypeError('fetch failed tok.SECRET-123')`; (г) в `finishSession` (вход AC-11) `commit` бросает `new Error('commit-boom-9')` | Отклонение с `ToolError`, `code === 'INTERNAL'`, `message === INTERNAL_TEXT`. Ни `err.message`, ни `String(err)` не содержат `Invalid setting`, `engine-boom-7`, `fetch failed`, `tok.SECRET-123`, `commit-boom-9` | `mcp/tools.test.mjs` |

## 3. Что меняется

- **Новый модуль** `mcp/tools.mjs` (ES-модуль, Node 22, без npm-зависимостей).
  - Экспортирует `createTools({ engine, store, now = () => new Date(), newId = () => 'mcp-' + crypto.randomUUID() })` → `{ startSession(token, args), finishSession(token, args), learningReport(token, args) }`. Каждый метод асинхронный и возвращает `{ structuredContent, text }`.
  - Экспортирует `class ToolError extends Error` с полями `code` и `message` (русский текст для владельца) и `name = 'ToolError'`. Это нужно HTTP-серверу (Task 6).
  - `localDay(date, tz)` — своя функция внутри модуля: `Intl.DateTimeFormat('en-CA', { timeZone: tz, … })` от переданного `Date`, как `dayIn` в `engine.js`. Правила занятия модуль не дублирует (GEN-05): план, проверка и аналитика берутся только из `engine` (`loadEngine`, t6).
  - Коллекцию и владельца модуль не принимает: их задают `store` и токен (Global Constraints).
  - Модуль ничего не пишет в лог и в консоль. Строку лога на запрос пишет Task 6.
- **`startSession(token, { cap? })`.**
  1. Проверить `cap` (AC-5).
  2. `snap = store.loadSnapshot(token)`.
  3. `day = localDay(now(), snap.settings.timezone)`, `id = newId()`, `planSettings = cap ? {...settings, cards_per_session: cap} : settings`.
  4. `r = engine.plan(snap.cards, planSettings, snap.progress, day, id)`.
  5. `session = { session_id: id, date: day, base_revision: snap.revision, catalog_version: snap.catalogVersion, settings_revision: settings.revision, cap: cap ?? null }`.
  6. Карточки — `r.first_pass` по порядку, с данными карточки каталога из `snap.cards.cards`. Для `es-ru`: `front = text`, `back = meaning`; для `ru-es` — наоборот. `examples = settings.show_examples ? (k.examples ?? []) : []`.
  7. `text` содержит `JSON.stringify(session)` и по каждой карточке `card_id`, `direction`, `front`, `back` (AC-10); при пустом плане — «карточек нет» (AC-7).
- **`finishSession(token, { session, events })`.**
  1. Проверить форму аргументов (AC-21) до снимка и до сравнения ревизий: `session` — объект со всеми шестью ключами; `session_id` — непустая строка; `date` — строка вида `YYYY-MM-DD` (`/^\d{4}-\d{2}-\d{2}$/`); `base_revision`, `catalog_version`, `settings_revision` — `Number.isSafeInteger(x) && x >= 0`; `cap` — `null` или безопасное целое 5…100; `events` — массив. Нарушение → `INVALID_ARGUMENTS`. Содержимое событий проверяет движок (шаг 4).
  2. Взять свежий снимок.
  3. Если в `progress.sessions` ещё нет `session.session_id`, проверить по порядку, как это делает `commit_session` (`v044f3_schema.sql:194–195`):
     - `catalog_version`/`settings_revision` не равны снимку → `SNAPSHOT_CONFLICT`;
     - `base_revision !== snap.revision` → `STALE_REVISION`.
  4. `engine.apply(snap.cards, planSettings, snap.progress, { session_id, date, base_revision, events })`, где `planSettings` строится из `session.cap`, как в старте. Исключение превращается в `INVALID_EVENTS`, в `message` которого есть `err.message` движка.
  5. `store.commit(token, { catalogVersion: session.catalog_version, settingsRevision: session.settings_revision, session: { session_id, date, base_revision, events }, cap: session.cap })`.
  6. `status`: `applied` → `committed`, `already_applied` → `already_applied`.
  7. `first_pass_counts` — `{ known, hard, unknown }` по событиям `pass: 1` этого занятия, отсутствующие оценки дают 0.
  8. `due_tomorrow` / `due_week` — число записей `receipt.progress.states` со сроком `due <= session.date + 1` / `<= session.date + 7` дней.
  9. `now()` в финише для даты не используется.
- **`learningReport(token, {})`.** Свежий снимок; `day = localDay(now(), settings.timezone)`; `{ analytics, adaptive, assignments, week }` — результаты `teacherAnalytics`, `teacherAdaptive`, `teacherAssignments`, `teacherCalendarWeek` с `(snap.cards, settings, progress, day)` как есть. Аргументы инструмента не читаются.
- **Ошибки.**
  - `StoreError` из `mcp/store.mjs` → `ToolError` с тем же `code` и русским текстом по коду. Обязательные фрагменты текстов перечислены в AC-25. Для остальных кодов текст свободный, но непустой и без токена.
  - `ToolError`, брошенный самим модулем (`INVALID_ARGUMENTS`, `INVALID_EVENTS`, `SNAPSHOT_CONFLICT`, `STALE_REVISION`), уходит как есть.
  - Ошибка `engine.apply` в `finishSession` → `INVALID_EVENTS` (шаг 4).
  - Любое другое исключение, включая ошибки движка в `startSession` и `learningReport` и не-`StoreError` из `store`, → `ToolError { code: 'INTERNAL', message: 'Внутренняя ошибка сервера, попробуйте позже.' }`. Текст исходного исключения в `message` не попадает (AC-26).
- **Схема данных не меняется.** Зависимостей и внешних сервисов не добавляется: используются только `mcp/engine-host.mjs`, `mcp/store.mjs` (импорт `StoreError`) и встроенные `crypto.randomUUID` и `Intl`.
- **Документация:** задача её не меняет.
- **Существующие тесты** не меняются. Новый приёмочный тест — `mcp/tools.test.mjs`, его пишет test-author. `mcp/**/*.test.mjs` уже входит в `TEST_FILES` и `gate2()` (`scripts/pipeline/project.mjs`).

```files
mcp/tools.mjs
```

## 4. Вне рамок

- HTTP/JSON-RPC, схемы входа инструментов, `_meta` виджета, `isError`, логи — Task 6 (`mcp/server.mjs`).
- Виджет и повтор слабых карточек на стороне клиента, кнопка «Отправить ещё раз» — Task 7.
- Проверка токена — Task 3 (`mcp/auth.mjs`). Сюда токен приходит уже проверенным и передаётся в `store` как есть.
- Правки `mcp/engine-host.mjs`, `mcp/store.mjs`, `personal/web/engine.js`, `personal/learning/features.js`, каталога (GEN-05, GEN-06).
- Повторы запросов и кеширование снимка, черновик занятия на сервере (решение эпика, «Подходы»).
- Предупреждение владельцу о возможно открытом приложении — его делает агент, сервер не может (дизайн, «Риски»).
- Изменение настроек обучения агентом.
- Проверка календарной корректности `session.date` сверх формата `YYYY-MM-DD` — это делает движок или RPC.
- Точный текст `rules`, описаний и текстовых копий сверх фрагментов из AC-7, AC-10, AC-25 и AC-26 — оставлено исполнителю (дизайн, «Оставлено исполнителю»).

## 5. Данные пользователей

Через модуль проходят токен владельца (только в аргументах `store`), его настройки, прогресс, карточки плана, оценки занятия и агрегаты аналитики. Цель — провести занятие, записать его и пересказать ход обучения. Получатели — `store` (PostgREST личного проекта) и вызывающий HTTP-слой, то есть агент владельца. Отчёт не содержит сырых событий (AC-23). Модуль ничего не сохраняет и не логирует. Токен и тексты непредвиденных исключений не попадают в тексты ошибок (AC-24, AC-26). В тестах только синтетические данные (GEN-07).

## 6. Решения по умолчанию — подтвердить на гейте 1

Гейт 1 пройден 2026-12-14: строки помечены «Принято» или «Изменено на гейте 1».

| Вопрос | Решение | Почему |
|---|---|---|
| Приложение записало занятие между стартом и финишем: локальный `apply` падает с `Stale progress` ещё до RPC | **Принято.** Перед `apply`, если занятия нет в свежем прогрессе, `finishSession` сам сравнивает `catalog_version`/`settings_revision` (→ `SNAPSHOT_CONFLICT`) и `base_revision` (→ `STALE_REVISION`) в порядке `commit_session`. Если занятие уже в прогрессе, проверки пропускаются, и RPC отвечает `already_applied` (AC-15, AC-17, AC-18) | В task.md любая ошибка `apply` превращается в `INVALID_EVENTS`. Но тогда в реальном сценарии Review Focus 2 владелец получил бы `INVALID_EVENTS: Stale progress` вместо «прогресс изменился, начните новое занятие», что противоречит дизайну («Инструменты», `finish_session`, ошибки). То же и со сменой настроек: план на новых настройках отклонил бы события как `Invalid event` |
| Что считать неверным `cap` | **Принято.** Ошибка `INVALID_ARGUMENTS`, если ключ `cap` есть и его значение не безопасное целое 5…100. Это касается и `null`, и строки `'10'`. Отсутствие ключа или `undefined` означает «без cap» | В task.md: «целое 5…100 или отсутствует». `null` разрешён только внутри `session.cap`, которую вернул сам `start_session` |
| Форма `session` в `finish_session` | **Изменено на гейте 1 (п. 3).** Проверка до снимка и сравнения ревизий: шесть ключей; `session_id` — непустая строка; `date` — строка `YYYY-MM-DD`; `base_revision`, `catalog_version`, `settings_revision` — безопасные целые ≥ 0; `cap` — `null` или целое 5…100; `events` — массив. Нарушение → `INVALID_ARGUMENTS` (AC-21). Содержимое событий проверяет движок (`INVALID_EVENTS`) | Иначе строковый `base_revision` давал бы `STALE_REVISION` или `INVALID_EVENTS` в зависимости от порядка проверок (замечание F-3 критика) |
| Откуда `base_revision` | **Принято.** Из `revision` снимка (столбец `lp_learning.revision`, его сверяет RPC) | RPC сравнивает `base_revision` со столбцом (`v044f3_schema.sql:195`). В согласованных данных он равен `progress.revision` |
| Форма `first_pass_counts` | **Принято.** Всегда три ключа `known`, `hard`, `unknown`, отсутствующие оценки дают 0 | Движок хранит только встретившиеся оценки (`{known: 1, unknown: 1}`). Виджету и агенту нужны все три числа («знаю N, с трудом N, не знаю N», Task 7) |
| Какие пары считать в `due_tomorrow`/`due_week` | **Принято.** Все записи `states` из прогресса ответа RPC, без фильтра по текущим темам и направлениям | Так в task.md: «пары со сроком … в вернувшемся прогрессе». Фильтр по настройкам — новое правило, его нет в решениях |
| `sessions` в отчёте | **Принято (гейт 1, п. 4).** Результаты `teacher*` отдаются как есть. В `week` остаётся числовое поле `sessions` из `teacherCalendarWeek`. Запрещены ключи `review_log` и `states` на любой глубине и `sessions` со значением-массивом или объектом (AC-23). Владелец подтвердил: это уточнение плана его автором (диспетчером), а не противоречие task.md | Буквальное «нет ключа `sessions`» не выполнить без переименования поля из `features.js`, а дизайн требует отдавать агрегаты тех же функций. Цель пункта — «без сырых событий» (дизайн, `get_learning_report`), а счётчик сырым событием не является |
| Текстовая копия `start_session` | **Изменено на гейте 1 (п. 1).** `text` содержит весь объект `session` в виде JSON, то есть ровно то, что нужно вернуть в `finish_session`, и по каждой карточке `card_id`, `direction`, `front`, `back` (AC-10). При пустом плане — «карточек нет» (AC-7). Остальной формат — на усмотрение исполнителя | Дизайн: «Инструменты обязаны работать и без интерфейса». Клиент, который читает только текст, должен суметь собрать аргументы `finish_session` (замечание F-2) |
| Обязательные фрагменты текстов ошибок | **Принято, с уточнением для `NO_PROFILE`.** «начните новое занятие», «настройк», «повтор», «авториз»; для `NO_PROFILE` — «профил» и «доступ» (AC-25); для непредвиденных ошибок — точный текст `INTERNAL_TEXT` (AC-26) | Взяты из task.md, дизайна («Инструменты», ошибки; «Авторизация»: после входа в приложение коннектор нужно авторизовать заново), гейта 1 t8 и гейта 1 t9 |
| Ошибки, которые не являются `StoreError` или `ToolError`, и исключения движка в `start_session`/`get_learning_report` | **Изменено на гейте 1 (п. 2).** Превращаются в `ToolError { code: 'INTERNAL', message: 'Внутренняя ошибка сервера, попробуйте позже.' }` без текста исходной ошибки (AC-26). Ошибки `engine.apply` в `finish_session` остаются `INVALID_EVENTS` | task.md: метод возвращает результат или бросает `ToolError` (замечание F-4). Текст исключения может содержать внутренние детали и токен |
| `SESSION_ID_CONFLICT` до RPC | **Принято.** Если `session_id` уже в прогрессе, но события другие, движок бросает `Session ID conflict`, и ответ — `INVALID_EVENTS` с этим текстом. Отдельного отображения нет | task.md: ошибка `apply` → `INVALID_EVENTS` с текстом движка. Агент виджета так не ошибается, повторная отправка шлёт те же события |

## 7. Открытые вопросы

Нет. Замечания критика раунда 1 закрыты: F-1 — гейт 1, п. 4 (AC-23); F-2 — п. 1 (AC-10); F-3 — п. 3 (AC-21, §3 шаг 1 финиша); F-4 — п. 2 (AC-26, §3 «Ошибки»); F-5 — AC-13 (сроки 15 и 21 декабря); F-6 — AC-25 (`NO_PROFILE`: «профил» и «доступ»).

## 8. Сквозная проверка

```bash
node --test mcp/tools.test.mjs mcp/engine-host.test.mjs mcp/store.test.mjs
node scripts/pipeline/gate2.mjs t9
```

Ручной сценарий на стенде не нужен: модуль без сети и HTTP. Реальный проход (занятие из ChatGPT и Claude, `already_applied` при повторе, `STALE_REVISION` после занятия в приложении) проверяется на приёмке эпика (Task 10).
