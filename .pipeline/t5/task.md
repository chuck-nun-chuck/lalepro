# t5 — mcp/T1: доступ агентских OAuth-сессий по списку agent_clients

Issue: #5. Эпик: #4 (mcp).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Доступ к данным», «Авторизация»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 1. Черновики задач: `docs/specs/2026-12-13-mcp-issues.md`.
Зависит от: —
Профиль: полный (схема и доступы Supabase, токены агентов)

## Текст задачи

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

## Уточнения владельца после заведения issue

Пусто — значит «нет».
