# t11 — mcp/T7: виджет занятия MCP Apps

Issue: #11. Эпик: #4 (mcp).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Поток занятия», «Риски» (где показывается виджет, виджет закрыли посреди занятия); план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 7 и Review Focus 3, 5. Черновики задач: `docs/specs/2026-12-13-mcp-issues.md`.
Зависит от: #10 (не влита в базовую ветку)
Профиль: полный (MCP, запись progress — виджет отправляет `finish_session`)

## Текст задачи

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

## Уточнения владельца после заведения issue

Пусто — значит «нет».
