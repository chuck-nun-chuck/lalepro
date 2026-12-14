# t9 — mcp/T5: инструменты start_session, finish_session, get_learning_report

Issue: #9. Эпик: #4 (mcp).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Инструменты», «Поток занятия», «Риски» (смена дня, параллельная работа с приложением); план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 5 и Review Focus 1–4. Черновики задач: `docs/specs/2026-12-13-mcp-issues.md`.
Зависит от: #6 (не влита в базовую ветку), #8 (не влита в базовую ветку)
Профиль: полный (MCP-инструменты, запись progress, правила занятия)
Гейт 1 волны 1 (2026-12-13): `StoreError` из T4 (t8) несёт ещё два кода — `CATALOG_NOT_FOUND` (профиль есть, каталога нужной версии нет) и `UPSTREAM_ERROR` (4xx с неизвестным кодом, повтор не поможет). Агент без доступа в `agent_clients` при чтении получает `NO_PROFILE`, а не `PILOT_ACCESS_DENIED`: объяснять владельцу как «нет профиля или у этого подключения нет доступа». Точные условия — `.pipeline/t8/spec.md`.

## Текст задачи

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

## Уточнения владельца после заведения issue

Пусто — значит «нет».
