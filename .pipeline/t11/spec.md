# t11 — mcp/T7: виджет занятия MCP Apps

Источник: issue #11 (эпик #4). Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`: «Поток занятия», «Инструменты» (`start_session`, `finish_session`), «Риски» (где показывается виджет; виджет закрыли посреди занятия), «Анти-цели». План: `docs/specs/2026-12-13-lalepro-mcp-plan.md`: Task 7, Global Constraints (виджет), Review Focus 3 и 5. Интерфейсы зависимостей: `mcp/server.mjs` (t10, `.pipeline/t10/spec.md`, в том числе отложенные вопросы раздела 7), `mcp/tools.mjs` (t9, форма `structuredContent`, коды ошибок), `mcp/engine-host.mjs` (`loadEngine`), `personal/web/engine.js` (`apply`: событие — ровно `card_id`, `direction`, `rating`, `pass`; не меньше одного события).

## 1. Цель

Владелец проходит занятие в чате ChatGPT или Claude в виджете MCP Apps. Виджет показывает лицевую сторону карточки, по кнопке «Показать ответ» — обратную сторону и примеры, затем кнопки «Знаю / С трудом / Не знаю». После первого прохода карточки с оценкой «С трудом» и «Не знаю» повторяются один раз в пределах `attempt_cap`. В конце виджет сам отправляет `finish_session` с нажатиями владельца и сообщает итог агенту. Если отправка не удалась, нажатия не теряются: есть кнопка «Отправить ещё раз». Логика занятия (`mcp/widget/flow.js`) не зависит от DOM и проверяется тестами. Мост к клиенту (`mcp/widget/session.html`) проверяется вручную на тестовой странице-хосте. Сервер отдаёт настоящий виджет вместо заглушки и дополняет `_meta` инструментов: так клиенты показывают виджет и разрешают ему вызвать `finish_session`.

## 2. Критерии приёмки

Обозначения:

- `loadFlow()` — тест читает `mcp/widget/flow.js` и выполняет его через `node:vm` (`runInContext`) в пустом контексте `createContext()`, без `window`, `document` и прочих глобальных объектов браузера. Возвращает `context.createFlow`. Значения из контекста перед `deepEqual` проходят через `JSON.parse(JSON.stringify(…))`, как в `mcp/tools.test.mjs`.
- Карточки синтетические: `card(n, id, direction)` = `{ n, card_id: id, direction, type: 'word', front: 'F-' + id, back: 'B-' + id, examples: [{ text: 'T-' + id, translation: 'R-' + id }] }`. `A = card(1, 'a', 'es-ru')`, `B = card(2, 'b', 'ru-es')`, `C = card(3, 'c', 'es-ru')`.
- `R(cards, attempt_cap)` = `{ session: { session_id: 's-1', date: '2026-12-13', base_revision: 0, catalog_version: 1, settings_revision: 1, cap: null }, attempt_cap, due_count: 0, new_count: cards.length, show_examples: true, speech_locale: 'es-ES', rules: 'r', cards }` — форма `structuredContent` из `start_session` (t9).
- `ev(card, rating, pass)` = `{ card_id: card.card_id, direction: card.direction, rating, pass }`.
- «Ответ» карточки — `rate` после `reveal`: `answer(f, r)` = `f.reveal(); f.rate(r)`.
- `URI = 'ui://lalepro/session.html'`, `MIME = 'text/html;profile=mcp-app'`, `SCHEMES = [{ type: 'oauth2', scopes: ['openid'] }]`.

**Логика занятия `flow.js`** — `mcp/widget/flow.test.mjs`

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-1 | `loadFlow()` | Выполнение не бросает исключение. `typeof context.createFlow === 'function'`. В тексте `flow.js` нет строк, которые начинаются с `import ` или `export ` (скрипт без модулей), и нет подстроки `</script` (иначе встраивание в HTML сломается) | `mcp/widget/flow.test.mjs` |
| AC-2 | `f = createFlow(R([A, B, C], 10))`, без вызовов | `f.done() === false`, `f.events()` — `[]`. `f.current()` содержит все поля `A` с теми же значениями (`n`, `card_id`, `direction`, `type`, `front`, `back`, `examples`), а также `pass: 1`, `revealed: false`, `position: 1`, `total: 3` | `mcp/widget/flow.test.mjs` |
| AC-3 | Тот же `f`: `f.rate('known')` без `reveal`; затем `f.reveal()` | После `rate`: `events()` — `[]`, `current().card_id === 'a'`, `revealed === false`. После `reveal`: `current().revealed === true`, `card_id === 'a'` | `mcp/widget/flow.test.mjs` |
| AC-4 | `f = createFlow(R([A, B, C], 10))`; `answer(f, 'known')`, `answer(f, 'hard')`, `answer(f, 'unknown')` | `current()`: `card_id === 'b'`, `pass === 2`, `revealed === false`, `position === 1`, `total === 2`. Повтор идёт в порядке `cards`: сначала `B` («С трудом»), потом `C` («Не знаю») | `mcp/widget/flow.test.mjs` |
| AC-5 | Продолжение AC-4: `answer(f, 'known')`, `answer(f, 'unknown')` | Перед вторым ответом `current()` — `card_id === 'c'`, `pass === 2`, `position === 2`, `total === 2`. После: `done() === true`, `current() === null`. `events()` глубоко равен `[ev(A,'known',1), ev(B,'hard',1), ev(C,'unknown',1), ev(B,'known',2), ev(C,'unknown',2)]`. У каждого события ключи ровно `card_id`, `direction`, `rating`, `pass` | `mcp/widget/flow.test.mjs` |
| AC-6 | Продолжение AC-5: `f.summary()` | Глубоко равен `{ known: 1, hard: 1, unknown: 1 }`: считается только первый проход | `mcp/widget/flow.test.mjs` |
| AC-7 | `createFlow(R([A, B, C], 4))`, три ответа `'unknown'`; отдельно `createFlow(R([A, B, C], 3))`, три ответа `'unknown'` | `attempt_cap` 4: повторяется только `A` (`pass: 2`). После ответа `'hard'` на неё `done() === true`, `events().length === 4`, последнее событие — `ev(A,'hard',2)`. `attempt_cap` 3: после первого прохода `done() === true`, `events().length === 3`, событий с `pass: 2` нет | `mcp/widget/flow.test.mjs` |
| AC-8 | `createFlow(R([A, B], 10))`: `reveal()`, `rate('hard')`, `rate('hard')` (двойное нажатие) | `events()` — ровно `[ev(A,'hard',1)]`; `current()` — `B`, `revealed === false` | `mcp/widget/flow.test.mjs` |
| AC-9 | `createFlow(R([A], 10))`: `reveal()`, `rate('unknown')`, `rate('unknown')`; затем `reveal()`, `rate('known')`, `rate('known')`; затем `reveal()`, `rate('hard')` | После первой пары — `events()` равен `[ev(A,'unknown',1)]`, `current()` — `A` с `pass: 2`, `revealed: false`. После второй пары — `[ev(A,'unknown',1), ev(A,'known',2)]`, `done() === true`. Вызовы после `done()` ничего не меняют: `events()` тот же, `current() === null` | `mcp/widget/flow.test.mjs` |
| AC-10 | `createFlow(R([A, B], 10))`: `reveal()`, затем `rate('good')`, `rate(undefined)`, `rate('KNOWN')` | `events()` — `[]`; `current()` — `A`, `revealed === true` | `mcp/widget/flow.test.mjs` |
| AC-11 | `createFlow(R([], 10))` | `done() === true`, `current() === null`, `events()` — `[]`, `summary()` глубоко равен `{ known: 0, hard: 0, unknown: 0 }` | `mcp/widget/flow.test.mjs` |
| AC-12 | `createFlow(R([A, B], 10))`, `answer(f, 'known')`; `x = f.events()`; `x.push({})`, `x[0].rating = 'unknown'`; затем `f.events()` | Возвращает `[ev(A,'known',1)]`: изменения копии не попадают в состояние | `mcp/widget/flow.test.mjs` |
| AC-13 | Интеграция. `C`, `S`, `P` — `content/accepted/f4-v2/catalog_candidate_v2.json`, `settings.json`, `progress.example.json`; `E = loadEngine()`. `SR` — `structuredContent` из `createTools({ engine: E, store, now: () => new Date('2026-12-13T12:00:00Z'), newId: () => 'mcp-flow-1' }).startSession('tok', {})`, где `store.loadSnapshot` возвращает снимок фикстуры, как в `mcp/tools.test.mjs`. `f = createFlow(SR)`; в первом проходе карточке с индексом `i` в `SR.cards` отвечать `['known','hard','unknown'][i % 3]`, в повторе — `'known'`, пока `done()` не станет `true` | `SR.session.date === '2026-12-13'`. В `events()` есть хотя бы одно событие с `pass: 2`, `events().length <= SR.attempt_cap`. `E.apply(C, S, P, { session_id: 'mcp-flow-1', date: '2026-12-13', base_revision: 0, events: f.events() })` не бросает исключение; у результата `revision === 1`, а `sessions[0].first_pass_counts` глубоко равен `f.summary()` | `mcp/widget/flow.test.mjs` |

**Сервер: ресурс виджета и `_meta`** — `mcp/server.test.mjs`

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-14 | `html = readWidget()` — экспорт из `mcp/server.mjs`; `flow` — текст `mcp/widget/flow.js` | `html` начинается с `<!doctype html>` (без учёта регистра). `html.includes(flow.trim())`: `flow.js` встроен целиком, без изменений. Внешних адресов нет (все проверки без учёта регистра): нет атрибутов `src` или `href` (с кавычками или без, с пробелами вокруг `=` или без) со значением, которое начинается с `http:`, `https:` или `//`; нет `url(`, за которым (после пробелов и необязательной кавычки) идёт `http:`, `https:` или `//`; нет `@import`, за которым (после пробелов и необязательной кавычки) идёт `http:`, `https:` или `//`. Ни у одного тега `<script` нет атрибута `src`. Слова `<link` и `@import` сами по себе (в комментарии, у `data:`-иконки) проверку не роняют | `mcp/server.test.mjs` |
| AC-15 | `process.chdir(os.tmpdir())`, затем `readWidget()`; рабочую папку тест возвращает в `finally` | Результат строго равен результату из корня репозитория: файлы читаются относительно модуля, а не рабочей папки | `mcp/server.test.mjs` |
| AC-16 | `createHandler` из t10 с настоящим `readWidget` из `mcp/server.mjs` (остальное — поддельное, как в t10). `resources/read` с `uri: URI` | `result.contents` глубоко равен `[{ uri: URI, mimeType: MIME, text: readWidget() }]` | `mcp/server.test.mjs` |
| AC-17 | `tools/list`, инструмент `finish_session` | `_meta.ui.visibility` глубоко равен `['model', 'app']`, `_meta['openai/widgetAccessible'] === true`. `_meta.ui.resourceUri` и `_meta['openai/outputTemplate']` по-прежнему нет (t10, AC-17) | `mcp/server.test.mjs` |
| AC-18 | `tools/list`, инструмент `start_session` | `_meta['openai/widgetAccessible'] === true`; `_meta.ui.resourceUri === URI` и `_meta['openai/outputTemplate'] === URI` (t10, AC-16) | `mcp/server.test.mjs` |
| AC-19 | `tools/list`, все три инструмента | У каждого `securitySchemes` и `_meta.securitySchemes` глубоко равны `SCHEMES` | `mcp/server.test.mjs` |

Старые тесты `mcp/server.test.mjs` из t10 проходят без изменений ожидаемых значений, в том числе AC-7 (`capabilities` ровно `{ tools: {}, resources: {} }`), AC-24 (элемент `contents` без `_meta`) и AC-26 (в `readWidget()` нет `http://` и `https://`).

**Мост MCP Apps и экран** — вручную. Тестовая страница-хост — временный файл вне репозитория. Она встраивает виджет в `<iframe>` (вывод `readWidget()`, сохранённый во временный файл, или `mcp/widget/session.html` с соседним `flow.js`; раздел 6), записывает все сообщения от виджета и отвечает на них. План — ручной JSON ровно с 3 карточками и `attempt_cap: 10`: `P3 = R([A, B, C0], 10)`, где `C0` — `C` с `examples: []`, сериализованный `JSON.stringify` (раздел 6). Интеграция с фикстурой каталога проверяется автоматически в AC-13.

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-M1 | Загрузка виджета | Первое сообщение виджета — JSON-RPC-запрос `{ jsonrpc: '2.0', id, method: 'ui/initialize', params }`, `params.protocolVersion === '2026-01-26'`. До ответа хоста `ui/notifications/initialized` не приходит. После ответа хоста `{ jsonrpc: '2.0', id, result: { protocolVersion: '2026-01-26', hostCapabilities: {}, hostContext: {} } }` приходит уведомление `ui/notifications/initialized` без `id`. До прихода плана на экране «Загрузка занятия…» | вручную, страница-хост |
| AC-M2 | Хост шлёт `{ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: P3, content: [...] } }` | На экране — `F-a`, счётчик `1 / 3` и кнопка «Показать ответ». Кнопок оценки нет | вручную |
| AC-M3 | Нажать «Показать ответ» на `A`; позже (в AC-M4) — на `C0` | У `A`: видны `B-a`, пример `T-a` — `R-a`, кнопки «Знаю», «С трудом», «Не знаю». У `C0` (`examples: []`): `B-c` и кнопки оценки, блока примеров нет | вручную |
| AC-M4 | Первый проход: `A` — «Знаю», `B` — «Не знаю», `C0` — «С трудом». Затем повтор: `B` (счётчик `1 / 2` с пометкой «Повтор») — «Знаю», `C0` (`2 / 2`, «Повтор») — «Знаю» | После последнего ответа хост получает ровно один запрос `tools/call` с `params.name === 'finish_session'`. `params.arguments.session` глубоко равен `P3.session`, `params.arguments.events` глубоко равен `[ev(A,'known',1), ev(B,'unknown',1), ev(C,'hard',1), ev(B,'known',2), ev(C,'known',2)]`. На экране — «Отправка…» | вручную |
| AC-M5 | Хост отвечает на `tools/call` `{ result: { structuredContent: { status: 'committed', first_pass_counts: { known: 1, hard: 1, unknown: 1 }, due_tomorrow: 2, due_week: 3 }, content: [{ type: 'text', text: '…' }] } }`. Отдельно — то же с `status: 'already_applied'` | В обоих случаях на экране итог «Знаю 1, с трудом 1, не знаю 1». Хост получает ровно один запрос `ui/message` с `params` `{ role: 'user', content: { type: 'text', text: 'Занятие записано: знаю 1, с трудом 1, не знаю 1.' } }`. Числа — из `summary()` | вручную |
| AC-M6 | Хост отвечает на `tools/call` результатом `{ isError: true, content: [{ type: 'text', text: 'AUTH_REQUIRED: Авторизуйте подключение к LaLePro заново.' }] }`. Отдельно — JSON-RPC-ошибкой `{ error: { code: -32603, message: 'Network error' } }` | На экране текст ошибки (для `isError` — `content[0].text`, для ошибки JSON-RPC — `error.message`) и кнопка «Отправить ещё раз». `ui/message` не отправлен. Нажатие кнопки даёт новый `tools/call` с другим `id` и `arguments`, глубоко равными первому. Пока ответа нет, кнопка неактивна: двойное нажатие даёт один запрос. Успешный ответ на повтор ведёт к AC-M5 | вручную |
| AC-M7 | Хост не отвечает на `tools/call` 30 с (раздел 6) | Появляются текст «Клиент не ответил. Ответы сохранены в виджете.» и кнопка «Отправить ещё раз»; повтор — как в AC-M6. Если после этого придёт поздний ответ на первый запрос, повторного `ui/message` нет | вручную |
| AC-M8 | План `R([], 10)` (`cards: []`) | Текст «На сегодня карточек нет». `tools/call` и `ui/message` не отправляются | вручную |
| AC-M9 | Хост шлёт `ui/notifications/tool-result` с `isError: true` и `content: [{ type: 'text', text: 'NO_PROFILE: …' }]` без `structuredContent.cards` | На экране этот текст, карточек нет, `tools/call` не отправляется | вручную |
| AC-M10 | а) После `ui/notifications/initialized`, до первого плана от хоста: `ui/notifications/tool-result` с планом `R([B], 10)` приходит из другого окна (`event.source !== window.parent`, например из второго `<iframe>` хоста). Затем родитель шлёт `P3`. б) Во время занятия по `P3` родитель шлёт второй `ui/notifications/tool-result` с планом `R([B], 10)` и `ui/notifications/tool-input` с `{ arguments: { events: [...] } }` | а) После чужого сообщения на экране по-прежнему «Загрузка занятия…»; после плана родителя — `F-a`, счётчик `1 / 3`. б) Текущее занятие не меняется: та же карточка, тот же счётчик. В итоговом `tools/call` только нажатия на кнопки. Оценку ставит только нажатие (дизайн, «Поток занятия», п. 2) | вручную |
| AC-M11 | Хост шлёт запрос `{ jsonrpc: '2.0', id: 9, method: 'ui/resource-teardown', params: {} }` | Виджет отвечает `{ jsonrpc: '2.0', id: 9, result: {} }` | вручную |
| AC-M12 | Любая смена экрана (план, «Показать ответ», следующая карточка, итог, ошибка) | Хост получает уведомление `ui/notifications/size-changed`, в `params.height` — положительное число | вручную |
| AC-M13 | Всё занятие с открытой вкладкой «Сеть» в DevTools | Нет запросов, кроме загрузки документа хоста и виджета (и `flow.js`, если открыт файл с диска; раздел 6) | вручную |

## 3. Что меняется

- **Новый файл `mcp/widget/flow.js`** — браузерный скрипт без модулей и без DOM. Объявляет глобальную функцию `createFlow(startResult)`. `startResult` — `structuredContent` из `start_session`; используются `cards` и `attempt_cap`. Возвращает объект:
  - `current()` → `null`, если занятие закончено. Иначе — новый объект: все поля текущей карточки из `cards` плюс `pass` (1 или 2), `revealed` (булево), `position` (номер в текущем проходе, с 1) и `total` (карточек в текущем проходе: в первом — `cards.length`, в повторе — число карточек повтора);
  - `reveal()` → открыть ответ текущей карточки; после `done()` ничего не делает;
  - `rate(rating)` → если текущая карточка открыта и `rating` — `'known'`, `'hard'` или `'unknown'`: записать событие `{ card_id, direction, rating, pass }` и перейти к следующей карточке (она закрыта). Иначе — ничего. Повторное нажатие по той же карточке игнорируется, потому что следующая карточка ещё закрыта;
  - `done()` → `true`, когда карточек не осталось (сразу при `cards: []`);
  - `events()` → копия событий в порядке нажатий;
  - `summary()` → `{ known, hard, unknown }` — счётчики событий первого прохода.
  - Порядок: первый проход по `cards`. Затем повтор: один раз каждая карточка первого прохода с оценкой `hard` или `unknown`, в порядке `cards`, пока `events().length < attempt_cap`. Список повтора составляется, когда закончился первый проход.
- **Новый файл `mcp/widget/session.html`** — разметка, стиль и мост MCP Apps на `window.parent.postMessage` (JSON-RPC 2.0, без библиотек), всё встроено, без внешних загрузок.
  - Подключает `flow.js` ровно тегом `<script src="flow.js"></script>`, чтобы файл с диска открывался для ручной проверки. `readWidget` заменяет этот тег на встроенный скрипт (раздел 6).
  - Мост:
    - при загрузке — запрос `ui/initialize` с `params` `{ protocolVersion: '2026-01-26', appInfo: { name: 'lalepro-session', version }, appCapabilities: {} }`;
    - после ответа — уведомление `ui/notifications/initialized`;
    - принимаются только сообщения с `event.source === window.parent`;
    - план — из первого `ui/notifications/tool-result` (`params.structuredContent`). Следующие `tool-result` и `tool-input` занятие не меняют. Если `isError` или нет массива `structuredContent.cards` — показать `content[0].text` (AC-M9);
    - когда `done()` и событий не меньше одного, отправить `tools/call` `{ name: 'finish_session', arguments: { session, events: flow.events() } }`, где `session` — `structuredContent.session` без изменений;
    - успех — ответ JSON-RPC с `result`, у которого нет `isError: true`; `already_applied` — тоже успех. Тогда итог на экране и один запрос `ui/message` с текстом `Занятие записано: знаю N, с трудом N, не знаю N.` по `summary()`;
    - ошибка (`isError`, JSON-RPC `error`, нет ответа за 30 с) — текст ошибки и «Отправить ещё раз». Повтор отправляет те же `session` и `events` новым запросом; пока он ждёт ответа, кнопка неактивна. Ответы на запросы, которые уже не ждут (поздние), игнорируются, но успешный поздний ответ, пришедший раньше ответа на повтор, тоже считается успехом — `ui/message` отправляется не больше одного раза;
    - `ui/notifications/size-changed` с `{ height }` (по желанию и `width`) после каждой смены экрана;
    - на запрос `ui/resource-teardown` — ответ `{}`; на другие запросы хоста с `id` — JSON-RPC-ошибка `-32601`; уведомления, которых нет в списке выше, игнорируются.
  - Экран (тексты — дословно): «Загрузка занятия…»; лицевая сторона и счётчик `position / total` (в повторе — с пометкой «Повтор»); кнопка «Показать ответ»; обратная сторона и примеры (`text` — `translation`); кнопки «Знаю», «С трудом», «Не знаю» (`known`, `hard`, `unknown`); «Отправка…»; итог «Знаю N, с трудом N, не знаю N»; ошибка и «Отправить ещё раз»; «На сегодня карточек нет». Внешний вид — на усмотрение исполнителя, без внешних шрифтов и картинок.
- **`mcp/server.mjs`:**
  - `readWidget()` читает `mcp/widget/session.html` и `mcp/widget/flow.js` относительно `import.meta.url` и возвращает HTML, где тег `<script src="flow.js"></script>` заменён на `<script>` + текст `flow.js` + `</script>`. Замена — без подстановки `$`-шаблонов (функцией-заменителем или `split`/`join`), чтобы текст вошёл без изменений (AC-14). Если тега нет, это ошибка разработки: `readWidget` бросает исключение.
  - `TOOL_DEFINITIONS`:
    - у `start_session` в `_meta` добавляется `'openai/widgetAccessible': true`;
    - у `finish_session` появляется `_meta: { ui: { visibility: ['model', 'app'] }, 'openai/widgetAccessible': true }`;
    - у всех трёх — `securitySchemes: [{ type: 'oauth2', scopes: ['openid'] }]` на верхнем уровне и та же копия в `_meta.securitySchemes`, как в AL.2 (`supabase/functions/lalepro-al2-auth/auth.mjs`).
  - `capabilities` в `initialize`, `resources/list` и элемент `resources/read` (без `_meta`) не меняются (раздел 6).
- **Схема данных не меняется.** Новых зависимостей и внешних сервисов нет. `mcp/widget/` попадает в образ вместе с `mcp/` (Task 9 копирует папку целиком).
- **Документация:** задача её не меняет. Описание виджета для владельца — в `mcp/README.md` (Task 9).
- **Существующие тесты:** `mcp/server.test.mjs` дополняется тестами AC-14…AC-19; ожидаемые значения старых тестов не меняются. Новый приёмочный тест — `mcp/widget/flow.test.mjs`. `gate2()` находит тесты в `mcp/` рекурсивно (`scripts/pipeline/project.mjs`, `files('mcp', …)`).

```files
mcp/widget/flow.js
mcp/widget/session.html
mcp/server.mjs
mcp/server.test.mjs
```

## 4. Вне рамок

- Сохранение незаконченного занятия при закрытии виджета (`ui/update-model-context`, `window.openai.widgetState`, черновик на сервере). Риск принят в дизайне («Риски»: виджет закрыли посреди занятия).
- Кнопка «Закончить раньше» и отправка неполного занятия.
- Запасной мост через `window.openai.*` (`toolOutput`, `callTool`) для ChatGPT — только если приёмка покажет, что мост MCP Apps там не работает (раздел 7).
- Объявление расширения `io.modelcontextprotocol/ui` в `capabilities` сервера, `_meta.ui.csp`, `_meta.ui.domain`, `_meta.ui.prefersBorder`, `openai/widgetCSP`, `openai/widgetDomain`, `openai/widgetDescription` у ресурса (раздел 6, раздел 7).
- `_meta["mcp/www_authenticate"]` при отозванном токене (t10, раздел 7, вопрос 1).
- Озвучка (`speech_locale`), тема и `hostContext` (тёмная тема, язык, режим отображения), полноэкранный режим.
- Текстовый режим без виджета и текст `rules` в `mcp/tools.mjs` (в нём повтор «сначала unknown, затем hard», в виджете — порядок плана; раздел 6). Правки `mcp/tools.mjs`, `mcp/auth.mjs`, `mcp/store.mjs`, `mcp/engine-host.mjs`, `mcp/main.mjs`.
- Автоматические тесты моста и разметки в браузере (нет npm-зависимостей, GEN-04): мост проверяется вручную (AC-M1…AC-M13) и на приёмке (Task 10).
- `Dockerfile`, `compose.yml`, `mcp/README.md` — Task 9.

## 5. Данные пользователей

Виджет получает от клиента план занятия (тексты карточек, `session`) и хранит в памяти iframe нажатия владельца до успешной записи. Цель — провести занятие и записать его. Получатели: клиент (ChatGPT или Claude) через `postMessage`, через него — `finish_session` на сервере (дальше — как в t9 и t10), агент получает в `ui/message` только три счётчика первого прохода. Виджет не делает сетевых запросов, ничего не сохраняет в `localStorage` и cookies и не пишет карточки и оценки в консоль. Сервер по-прежнему пишет в лог только метод, инструмент, код и длительность (t10). Тесты и ручная проверка — на синтетических данных и фикстуре репозитория (GEN-07).

## 6. Решения по умолчанию — подтвердить на гейте 1

| Вопрос | Предлагаемое решение | Почему |
|---|---|---|
| Как виджет получает право вызвать `finish_session` | У `finish_session`: `_meta.ui.visibility: ['model', 'app']` (видим и модели для текстового режима, и виджету) и `_meta['openai/widgetAccessible']: true`. У `start_session` — тоже `'openai/widgetAccessible': true` (AC-17, AC-18) | По MCP Apps 2026-01-26 видимость по умолчанию — `['model', 'app']`; явное значение ничего не ломает и не зависит от умолчаний клиента. В Apps SDK ChatGPT вызовы из виджета разрешает `openai/widgetAccessible`. Из документации не ясно, ставить его на вызываемый инструмент или на инструмент с шаблоном, поэтому флаг стоит на обоих. `start_session` только читает данные, так что риска нет. Проверка — на приёмке (раздел 7, вопрос 1) |
| `securitySchemes` | У всех трёх инструментов `securitySchemes: [{ type: 'oauth2', scopes: ['openid'] }]` и копия в `_meta.securitySchemes` (AC-19) | Так было в AL.2, который ChatGPT подключил. ChatGPT по этому полю понимает, что вызов (в том числе из виджета) требует OAuth. Claude поле игнорирует |
| Объявлять ли `io.modelcontextprotocol/ui` в `capabilities` сервера | Нет: `capabilities` остаются `{ tools: {}, resources: {} }` (t10, AC-7 без изменений) | В MCP Apps поддержку расширения объявляет клиент. Сервер связывает инструмент с ресурсом через `_meta.ui.resourceUri`, а клиенту без виджета хватает текстовой копии ответа. Если на приёмке виджет не покажется, первым делом проверить это (раздел 7, вопрос 3) |
| `ui.domain`, `ui.csp` и прочий `_meta` ресурса | Не задаются, элемент `resources/read` — как в t10 (AC-24) | Виджет не делает сетевых запросов и ничего не загружает извне: строгий CSP клиента по умолчанию ему подходит. `ui.domain` нужен только виджету, которому нужен свой origin (дизайн, «Риски»: формат Claude важен лишь «с `ui.domain`»). Проверка — на приёмке (раздел 7, вопрос 2) |
| Как `flow.js` попадает в HTML | На диске `session.html` подключает `<script src="flow.js"></script>`. `readWidget` заменяет тег на встроенный скрипт и читает файлы относительно модуля (AC-14, AC-15) | Один источник логики для теста и виджета. Файл с диска открывается на странице-хосте без сборки, а сервер отдаёт один HTML без внешних загрузок |
| Нет ответа клиента на `tools/call` | Через 30 с — ошибка «Клиент не ответил. Ответы сохранены в виджете.» и «Отправить ещё раз» (AC-M7). Повтор безопасен: `finish_session` идемпотентна по `session_id` (`already_applied`) | Review Focus 5: «нет сети» может выглядеть как зависший запрос, а не как ответ-ошибка. Без таймаута кнопка повтора не появится |
| Ошибки, которые повтор не исправит (`STALE_REVISION`, `SNAPSHOT_CONFLICT`, `INVALID_EVENTS`) | Тот же экран: текст ошибки от сервера и «Отправить ещё раз» | task.md требует кнопку при ошибке. Текст ошибки t9 сам говорит, что делать («начните новое занятие»). Разбирать коды в виджете — лишняя логика |
| `already_applied` | Успех: итог и `ui/message`, как у `committed` (AC-M5) | Занятие записано; так бывает, когда первый ответ потерялся, а повтор дошёл |
| Порядок повтора | Порядок плана (`cards`), как в task.md и плане (Task 7). Текст `rules` в `tools.mjs` («сначала unknown, затем hard») для текстового режима не трогаем | `engine.apply` порядок повтора не проверяет (`personal/web/engine.js`, `contractTransition`). task.md — утверждённое требование |
| Числа в `ui/message` и итоге | Счётчики первого прохода из `summary()`. Совпадают с `first_pass_counts` из ответа `finish_session` | В task.md «знаю N, с трудом N, не знаю N» без уточнения. `first_pass_counts` в t9 тоже считаются по первому проходу |
| Форма `current()` и счётчик | Поля карточки + `pass`, `revealed`, `position`, `total`. Счётчик `position / total` по текущему проходу, в повторе — с пометкой «Повтор» | В task.md есть «счётчик `n / всего`», но не сказано, что такое «всего» в повторе: число повторов известно только после первого прохода |
| Повторный или чужой `tool-result`, `tool-input`, сообщения не от `window.parent` | Игнорируются, занятие не меняется (AC-M10) | Анти-цель: «в базу попадает оценка, которую владелец не давал». Оценки — только из нажатий |
| Пустой план | «На сегодня карточек нет», `finish_session` не вызывается | `engine.apply` требует хотя бы одно событие |
| План для ручной проверки | Ручной JSON `P3 = R([A, B, C0], 10)` вместо `start_session` на фикстуре. Фикстура проверяется в AC-13 | task.md («Проверка») говорит о «плане фикстуры», но фикстура даёт 6 карточек и лимит 20 (AC-13): точные счётчики и число событий ручного сценария на ней не задать. Выбор между ручным JSON и числами фикстуры владелец оставил исполнителю спецификации (гейт 1, 2026-12-14) |
| Где лежат тесты | `mcp/widget/flow.test.mjs` (task.md) и новые случаи в `mcp/server.test.mjs`. Сквозная команда — `node --test mcp/*.test.mjs mcp/widget/*.test.mjs` | `mcp/*.test.mjs` из task.md не захватывает подпапку; `gate2()` ищет рекурсивно |

## 7. Открытые вопросы

Владелец на гейте 1 (2026-12-14) принял решения раздела 6 и предложения ниже. Без живого клиента это не проверить. Предложения уже заложены в раздел 6, проверка — на приёмке (Task 10, `qa/V080-MCP.md`). Если проверка не прошла — отдельная задача.

1. **ChatGPT: мост MCP Apps и вызов из виджета.** Неизвестно, работают ли в пользовательском коннекторе ChatGPT `ui/initialize`, `ui/notifications/tool-result` и `tools/call` из iframe, и на каком инструменте нужен `openai/widgetAccessible`. **Предложение:** флаг на обоих инструментах (раздел 6). **Проверка на приёмке:** в ChatGPT (веб) `start_session` показывает виджет с картами; после последнего ответа занятие появляется в приложении без вызова `finish_session` моделью; агент получает сообщение «Занятие записано: …». Если виджет пустой или вызов отклонён — задача на запасной мост `window.openai.*`.
2. **Claude: показ виджета и вызов из него, `ui.domain`.** **Предложение:** без `ui.domain` и `ui.csp`, потому что сетевых запросов у виджета нет. **Проверка на приёмке:** в Claude (веб) то же, что в п. 1. Если Claude не показывает виджет без `ui.domain` — задать домен в формате из документации Claude отдельной задачей.
3. **Объявление расширения сервером.** **Предложение:** не объявлять. **Проверка на приёмке:** если ни один клиент не показал виджет, хотя `tools/list` отдаёт `_meta.ui.resourceUri`, — добавить в `capabilities` `extensions: { 'io.modelcontextprotocol/ui': {} }` отдельной задачей и повторить.
4. **Подтверждение записи клиентом.** Клиент может спросить владельца, разрешить ли вызов `finish_session` из виджета (`readOnlyHint: false`). **Предложение:** принять — нажатие «Разрешить» и есть подтверждение владельца. **Проверка на приёмке:** записать в `qa/V080-MCP.md`, был ли запрос подтверждения в ChatGPT и Claude.
5. **Мобильные приложения и голосовой режим** — риск из дизайна, «Риски». Проверяется на приёмке, текстовый режим — запасной.

## 8. Сквозная проверка

```bash
node --test mcp/*.test.mjs mcp/widget/*.test.mjs
node scripts/pipeline/gate2.mjs t11
```

Ручной сценарий (AC-M1…AC-M13), без данных владельца:

1. Временная папка вне репозитория. В ней `host.html`: `<iframe>` с виджетом и скрипт, который пишет в консоль все сообщения от iframe и отвечает на `ui/initialize`, `tools/call` (переключатель: успех, `isError`, ошибка JSON-RPC, без ответа) и `ui/message`.
2. Виджет: `node -e "import('./mcp/server.mjs').then(m => process.stdout.write(m.readWidget()))" > <tmp>/widget.html` — вывод сервера. Либо `mcp/widget/session.html` с диска: тогда AC-M13 допускает загрузку `flow.js`.
3. План: `P3` — JSON `R([A, B, C0], 10)` из раздела 2 (3 карточки, `attempt_cap: 10`, у третьей `examples: []`); для AC-M8 — `R([], 10)`, для AC-M10 — ещё `R([B], 10)`. Хост шлёт план в `ui/notifications/tool-result` после `ui/notifications/initialized`.
4. Пройти AC-M1…AC-M13 в браузере (Chrome или Edge), записать итог в `impl_log.md`.

Живые ChatGPT и Claude — на приёмке эпика (Task 10).
