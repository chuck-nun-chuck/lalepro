# t12 — mcp/T8: страница согласия OAuth в личном приложении

Issue: #12. Эпик: #4 (mcp).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Авторизация»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 8. Черновики задач: `docs/specs/2026-12-13-mcp-issues.md`.
Зависит от: —
Профиль: полный (авторизация и токены агентов)

## Текст задачи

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

## Уточнения владельца после заведения issue

Пусто — значит «нет».
