# t6 — mcp/T2: движок и аналитика приложения в Node

Issue: #6. Эпик: #4 (mcp).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Движок и аналитика — те же файлы»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 2. Черновики задач: `docs/specs/2026-12-13-mcp-issues.md`.
Зависит от: —
Профиль: полный (правила занятия, JS-копия движка в MCP)

## Текст задачи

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

## Уточнения владельца после заведения issue

Пусто — значит «нет».
