# t5 — журнал реализации

## План

1. Сверить условия доступа и настройки с исходными функциями, видимым SQL-тестом и mock-auth.
2. Добавить закрытый список клиентов и заменить две приватные функции в одной транзакции. Записать порядок отката в шапке миграции.
3. Добавить workflow PostgreSQL 16 с триггерами и цепочкой из спецификации.
4. Проверить SQL по критериям приёмки чтением и выполнить все команды `gate2()` для текущей платформы.
5. Записать результаты проверок и статус стадии.

## Реализация

- `supabase/personal/v080_agent_access.sql` создаёт пустой закрытый список клиентов с RLS. Агент получает доступ по совпадению claim с OAuth-клиентом действующей сессии и включённой записью списка. Сравнение claim с `oauth_client_id::text` исключает ошибку приведения к UUID. Доступ остаётся привязан к пользователю из списка пилота.
- В приватной функции изменения настроек проверка `client_id` идёт первой и возвращает `AGENT_SETTINGS_DENIED` (`42501`). Сравнение определений подтвердило, что остальные условия `pilot_access()` и остальное тело `change_learning_settings()` совпадают с исходными. Порядок отката описан в шапке миграции.
- AC-1–AC-13 сверены с видимым SQL-тестом и предыдущими файлами цепочки из раздела 8. AC-14 и AC-15 требуют прогона PostgreSQL диспетчером. Без миграции первый блок теста останавливается на проверке наличия `agent_clients` (AC-1). Зафиксированный тест совпадает с `HEAD`.
- AC-16 заблокирован. `pipeline-guard` отклонил создание `.github/workflows/v080-agent-access.yml` с сообщением «файл .github/workflows/v080-agent-access.yml конвейер не меняет». Правило `PROTECTED` включает `.github/**`. Для AC-16 проверкой служит GitHub Actions на PR. Подготовленный текст workflow приведён ниже для диспетчера.

## Полный набор команд `gate2()` для Windows

| Команда | Результат |
|---|---|
| `python -m unittest test_engine test_agent_bridge test_learning_backup test_teacher_report` | 19/19 |
| `python -m unittest supabase/test_v041_fixture.py supabase/test_v043_agent.py` | 10/10 |
| `node test_agent_voice.js` | PASS |
| `node supabase/test_v042_web.js` | PASS |
| `node supabase/test_v044c_recovery.js` | 16/16 |
| `node --test supabase/test_v044c1_shell.js supabase/test_v044c_app_mock.js sites/reader-v044b3/reader.test.mjs sites/pilot-v044b2/test.mjs sites/identity-probe-v044b31/test.mjs` | 28/28 |
| `node --test google-bridge/export-core.test.mjs google-bridge/google-transport.test.mjs oauth-consent-dev/guards.test.mjs supabase/functions/lalepro-al1-probe/probe.test.mjs supabase/functions/lalepro-al2-auth/auth.test.mjs qa/e46-fixture.test.mjs` | 24/24 |

Все семь команд завершились кодом 0. `progress.json` совпадает с примером, `Europe/Madrid` доступен. `git diff --check` прошёл.

## Подготовленный workflow для AC-16

```yaml
name: v080-agent-access
on:
  push:
    branches: ['feat/mcp*']
  pull_request:
    paths:
      - supabase/personal/**
      - qa/v050-mock-auth.sql
      - .github/workflows/v080-agent-access.yml
  workflow_dispatch:
permissions:
  contents: read
jobs:
  sql:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_PASSWORD: local-ci-only
          POSTGRES_DB: laleproqa
        ports:
          - 5432:5432
        options: >-
          --health-cmd "pg_isready -U postgres -d laleproqa"
          --health-interval 5s
          --health-timeout 5s
          --health-retries 10
    env:
      PGHOST: localhost
      PGUSER: postgres
      PGPASSWORD: local-ci-only
      PGDATABASE: laleproqa
    steps:
      - uses: actions/checkout@v4
      - run: |
          psql -v ON_ERROR_STOP=1 -f qa/v050-mock-auth.sql
          psql -v ON_ERROR_STOP=1 -f supabase/personal/v044f3_schema.sql
          psql -v ON_ERROR_STOP=1 -f supabase/personal/v044f31_seed.sql
          psql -v ON_ERROR_STOP=1 -f supabase/personal/v050_settings_candidate.sql
          psql -v ON_ERROR_STOP=1 -f supabase/personal/v080_agent_access.sql
          psql -v ON_ERROR_STOP=1 -f supabase/personal/v080_agent_access_test.sql
```
