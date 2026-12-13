# t6 — mcp/T2: движок и аналитика приложения в Node

Источник: issue #6 (эпик #4); решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, раздел «Движок и аналитика — те же файлы» и «Анти-цели» (план агента не расходится с планом приложения); план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 2 и Global Constraints (GEN-04, GEN-05).

## 1. Цель

У MCP-сервера появляется модуль `mcp/engine-host.mjs`, который даёт в Node те же функции занятия и аналитики, что и личное приложение: `plan`, `apply`, `validate` из `personal/web/engine.js` и `teacherAnalytics`, `teacherAdaptive`, `teacherAssignments`, `teacherCalendarWeek` из `personal/learning/features.js`. Файлы читаются из репозитория как есть и выполняются в контексте `node:vm`, поэтому своей копии правил у MCP нет и план агента совпадает с планом приложения (GEN-05). Пользователь пока ничего не видит: модуль нужен инструментам `start_session`, `finish_session`, `get_learning_report` (следующие задачи эпика).

## 2. Критерии приёмки

Фикстура для AC-1…AC-6: `c` = `content/accepted/f4-v2/catalog_candidate_v2.json`, `s` = `settings.json`, `p` = `progress.example.json` (все три — `JSON.parse` файла из корня репозитория), `day` = `'2026-12-13'` (воскресенье; дата задаётся явно, а не берётся из часов машины). `E` = `loadEngine()` без аргумента, если в AC не сказано иное. Проверка значений — сравнением полей и чисел (см. раздел 6, «объекты другого realm»).

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-1 | `E = loadEngine()` | у `E` есть ключи `plan`, `apply`, `validate`, `teacherAnalytics`, `teacherAdaptive`, `teacherAssignments`, `teacherCalendarWeek`, у каждого `typeof === 'function'` | `mcp/engine-host.test.mjs` |
| AC-2 | `r = E.plan(c, s, p, day, 't1')` | `r.first_pass.length === 6`, `r.new_count === 6`, у всех шести элементов `r.first_pass` `direction === 'es-ru'`; `r.attempt_cap === 20` | `mcp/engine-host.test.mjs` |
| AC-3 | `r = E.plan(c, {...s, cards_per_session: 5}, p, day, 't1')` | `r.first_pass.length === 2`, `r.attempt_cap === 5` | `mcp/engine-host.test.mjs` |
| AC-4 | `f = E.plan(c, s, p, day, 't1').first_pass`; `session = {session_id: 't1', date: day, base_revision: 0, events: [{card_id: f[0].card_id, direction: f[0].direction, rating: 'known', pass: 1}, {card_id: f[1].card_id, direction: f[1].direction, rating: 'unknown', pass: 1}, {card_id: f[1].card_id, direction: f[1].direction, rating: 'unknown', pass: 2}]}`; `out = E.apply(c, s, p, session)` | `out.revision === 1`, `out.sessions.length === 1`, `out.review_log.length === 3`; исходный `p.revision` по-прежнему `0` | `mcp/engine-host.test.mjs` |
| AC-5 | тот же `session`, но `base_revision: 1` | `E.apply(...)` бросает исключение, его `message` содержит `Stale progress` (текст ошибки движка доходит до вызывающего без замены) | `mcp/engine-host.test.mjs` |
| AC-6 | фикстура | `E.teacherAssignments(c, s, p, day).lesson.first_pass === 6`; `E.teacherAnalytics(c, s, p, day).next_lesson.first_pass_count === 6`; `E.teacherAdaptive(c, s, p, day).current.first_pass === 6`; `E.teacherCalendarWeek(c, s, p, day)` даёт `window_start === '2026-12-07'` и `sessions === 0`; `E.validate(c, s, p)` не бросает, а `E.validate(c, s, {...p, revision: 1})` бросает | `mcp/engine-host.test.mjs` |
| AC-7 | временная папка `T` (создаётся тестом через `fs.mkdtempSync`) с `T/personal/learning/features.js` — копией файла из репозитория — и `T/personal/web/engine.js` — текстом файла из репозитория, где подстрока `attempt_cap:cap,` заменена на `attempt_cap:cap+1000,` (тест проверяет, что подстрока в исходном тексте есть) | `loadEngine(T).plan(c, s, p, day, 't1').attempt_cap === 1020`; после этого `loadEngine().plan(c, s, p, day, 't1').attempt_cap === 20` (правка во временной папке не влияет на загрузку из репозитория) | `mcp/engine-host.test.mjs` |
| AC-8 | временная папка `T` как в AC-7, но в конец `T/personal/web/engine.js` дописана строка `function validate(){return [typeof window,typeof document,typeof navigator,typeof speechSynthesis,typeof SpeechSynthesisUtterance,typeof fetch,typeof process,typeof require].join(",")}` | `loadEngine(T).validate()` возвращает `"undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined"`: контекст не получает браузерных объектов и объектов Node | `mcp/engine-host.test.mjs` |

## 3. Что меняется

- Новый модуль `mcp/engine-host.mjs` (ES-модуль Node 22): экспорт `loadEngine(root = <корень репо>)`.
  - Читает `<root>/personal/web/engine.js` и `<root>/personal/learning/features.js` при каждом вызове, текст не меняет (никаких `replace`, как у `core.js` в `build.mjs`), и выполняет их по очереди в одном новом контексте `node:vm`: `vm.runInContext` для `engine.js`, затем `vm.runInContext` для `features.js`, как два тега `<script>` в `personal/learning/index.html`. Склеивать файлы в один скрипт не нужно (принято на гейте 1, раздел 6).
  - Возвращает объект с семью функциями из этого контекста (AC-1).
  - Контексту не подставляются ни браузерные глобалы, ни `process`/`require`/`fetch`/`console`: при загрузке `features.js` объявляет только константы и функции и не трогает глобалов вне встроенных объектов JS (проверено по тексту файла), поэтому глобалы сверх встроенных не нужны (AC-8).
  - Своей копии правил, интервалов и аналитики в модуле нет (GEN-05).
- Зависимости: только встроенные модули Node (`node:vm`, `node:fs`, `node:path`/`node:url`). npm-пакетов нет (GEN-04). Внешних сервисов нет.
- Схема данных не меняется.
- Документация: задача документов не меняет.
- Существующие тесты не меняются. Приёмочный тест задачи — `mcp/engine-host.test.mjs` (пишет test-author; путь задан в issue и плане; `mcp/**/*.test.mjs` уже входит в `TEST_FILES` и `gate2()` после Task 0).

```files
mcp/engine-host.mjs
```

## 4. Вне рамок

- Инструменты MCP (`start_session`, `finish_session`, `get_learning_report`), HTTP-сервер, проверка токена, доступ к Supabase — другие задачи эпика.
- Подстановка `cap` из `start_session` в `plan()` (через `{...s, cards_per_session: cap}`) и выбор даты по часовому поясу настроек — делает вызывающий код инструментов; здесь только проверяется, что `plan` принимает такие настройки (AC-3).
- Копирование `engine.js`/`features.js` в Docker-образ (Task 9 плана).
- Любые правки `personal/web/engine.js`, `personal/learning/features.js`, `personal/learning/build.mjs`, `engine.py`, каталога `content/accepted/` (GEN-06).
- Экспорт других функций `features.js` (`learningStats`, `practice*`, `teacherHandoff`, `validateLearningSettings`) и функций engine.js вне семи названных (например, `dayIn`).
- Изоляция `node:vm` как граница безопасности: загружаются только файлы своего репозитория.

## 5. Данные пользователей

Не затрагивает: модуль работает с переданными ему объектами, не читает и не пишет хранилище, сеть и логи. Тесты — только на синтетической фикстуре (`progress.example.json`, принятый каталог), GEN-07.

## 6. Решения по умолчанию — подтвердить на гейте 1

Все решения ниже приняты владельцем на гейте 1 (2026-12-13).

| Вопрос | Предлагаемое решение | Почему |
|---|---|---|
| Корень репо по умолчанию | Вычисляется от расположения модуля (`new URL('..', import.meta.url)`), а не от `process.cwd()` (принято на гейте 1) | Сервер и тесты могут запускаться из любой папки; в образе `mcp/` и `personal/` лежат рядом, как в репозитории |
| Кэш | Нет: каждый вызов `loadEngine` читает файлы и создаёт новый контекст; вызывающий сам решает, хранить ли результат (принято на гейте 1) | Проще, и AC-7 проверяет, что разные `root` не смешиваются |
| Объекты другого realm | Результаты и исключения функций возвращаются как есть, без копирования в основной realm. Следствие: `assert.deepStrictEqual` с литералом основного realm и `err instanceof Error` для них не срабатывают; тесты и инструменты сравнивают поля/`JSON` и `err.message` (принято на гейте 1) | Копирование (`structuredClone`, обёртки) — лишний слой, задача его не требует; `JSON.stringify` и сравнение полей работают одинаково |
| AC-5, AC-6, AC-8 сверх списка issue | Добавлены как проверка заявленного интерфейса: AC-5 — ошибки движка доступны вызывающему (нужно `finish_session`: «понятная ошибка до RPC»), AC-6 — остальные функции из интерфейса вызываются на той же фикстуре, AC-8 — пункт issue «браузерных объектов сверх этого не подставлять» (принято на гейте 1) | Каждый пункт следует из task.md или решения дизайна, нового поведения не вводит |
| Один склеенный скрипт или два скрипта в одном контексте (бывший открытый вопрос 1) | Файлы выполняются по очереди в одном контексте `node:vm`: `vm.runInContext` для `engine.js`, затем для `features.js`, как в приложении. Склейку в один скрипт не требовать (принято на гейте 1) | Приложение не склеивает файлы: `build.mjs` кладёт их отдельно, `index.html` подключает двумя тегами `<script>` в одно глобальное окружение. При склейке `"use strict";` в начале `features.js` перестаёт быть директивой, и файл выполняется не в том режиме, что в приложении. Формулировка issue «одним скриптом» уточнена владельцем; AC от способа не зависят |

## 7. Открытые вопросы

Нет.

## 8. Сквозная проверка

```bash
node --test mcp/engine-host.test.mjs
node scripts/pipeline/gate2.mjs t6
```

Ручной сценарий на стенде не нужен: модуль без сети и интерфейса.
