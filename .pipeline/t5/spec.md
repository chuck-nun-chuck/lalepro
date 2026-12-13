# t5 — доступ агентских OAuth-сессий по списку agent_clients

Источник: issue #5 (эпик #4); решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, разделы «Доступ к данным» (решение владельца «пускать только клиентов из списка в базе, с записью») и «Авторизация»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 1, Global Constraints.

## 1. Цель

Сейчас `lalepro_private.pilot_access()` пускает только сессии личного приложения. Токены ChatGPT и Claude несут claim `client_id`, а их сессии — `auth.sessions.oauth_client_id`, поэтому они получают `PILOT_ACCESS_DENIED`. Миграция `v080_agent_access.sql` вводит список `lalepro_private.agent_clients`, который владелец заполняет вручную. Включённый клиент из списка получает те же чтение и запись через `lp_commit_session`, что и приложение, но настройки менять не может. Сессия приложения работает ровно как сейчас (анти-цель эпика: «ломается вход или синхронизация приложения»).

## 2. Критерии приёмки

Все AC проверяет SQL-тест `supabase/personal/v080_agent_access_test.sql`. Он идёт в цепочке из AC-16 на `postgres:16` с `qa/v050-mock-auth.sql`. Нарушение любого AC — `raise exception`, psql завершается с ненулевым кодом. Тест работает в своём `begin … rollback`, на синтетических UUID и с claims через `set_config('request.jwt.claims', …, true)` (образец — `v044f3_security_test.sql`).

Обозначения (всё синтетическое, конкретные UUID выбирает автор теста):
- **U1, U2** — пользователи mock-auth `…0001`, `…0002`. После `v044f31_seed.sql` они в `pilot_members` с `enabled`, у каждого профиль `DEV-041` v1 с ревизией 0. **U3** (`…0003`) в `pilot_members` нет.
- **Сессия приложения U1** — строка `auth.sessions` с `id = user_id = U1` и `oauth_client_id is null` (её создаёт mock-auth).
- **Правильные claims** — `sub`, `session_id`, `role = authenticated`, `aud = authenticated`, `iss = https://dlnvoxuvsrhbpygixhsa.supabase.co/auth/v1`, `is_anonymous = false`.
- **C1, C2** — клиенты в `agent_clients` с `enabled = true`. **C3** — клиент с `enabled = false`. **C4** — UUID, которого в таблице нет. Тест вставляет их от `postgres` до `set local role authenticated`.
- **Агентская сессия U1/C1** — новая строка `auth.sessions(id = S, user_id = U1, oauth_client_id = C1)` и токен: правильные claims, `session_id = S`, `client_id = "<C1>"`.
- **Отказ** означает: `lalepro_private.pilot_access()` = false без ошибки; `select count(*) from public.lp_learning` = 0; `public.lp_commit_session(…)` падает с `sqlerrm = 'PILOT_ACCESS_DENIED'` и `sqlstate = '42501'`. Проверяются оба поля: `LEARNING_NOT_FOUND` даёт тот же `42501`.
- **Коммит** — `public.lp_commit_session('DEV-041', 1, <settings revision>, {"session_id": <новый>, "date": "2026-12-09", "base_revision": <текущая ревизия>, "events": [<пара из плана>]}, null)`. Пример: `DEV-001`, `es-ru`, `pass 1`, `known`, как в `v044f3_security_test.sql`.

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-1 | Цепочка до миграции включительно, сам тест ещё не вставил строк | `lalepro_private.agent_clients` существует с колонками `client_id uuid` (PK), `label text not null`, `enabled boolean not null default false`. Строк 0: реальных `client_id` в миграции нет. `has_table_privilege` для `anon` и `authenticated` по `select`, `insert`, `update`, `delete` = false | SQL-тест |
| AC-2 | Роль `authenticated`, правильные claims сессии приложения U1, `select * from lalepro_private.agent_clients` | ошибка `insufficient_privilege` (`42501`) | SQL-тест |
| AC-3 | Сессия приложения U1: правильные claims без `client_id`, `session_id = U1` | `pilot_access()` = true. `lp_learning` возвращает ≥ 1 строки, все с `owner_id = U1`. Коммит → `status = 'applied'`, ревизия `DEV-041` растёт на 1. `public.lp_change_learning_settings(<ревизия>, 0, <валидный patch из 7 ключей>)` на синтетическом профиле `ES-CAFE-A1` v2 (см. примечание 1) → `status = 'applied'`, `settings->>'revision' = '1'`. Patch отличается от исходных настроек профиля хотя бы одним значением, например `show_examples` противоположно исходному. Иначе функция вернёт `unchanged` (`v050_settings_candidate.sql`, строка 43) | SQL-тест |
| AC-4 | Агентская сессия U1/C1 | `pilot_access()` = true. `lp_learning` возвращает ≥ 1 строки, все с `owner_id = U1`. Коммит с текущей ревизией → `status = 'applied'`, ревизия растёт на 1, в `lp_sessions` появляется строка с этим `session_id` | SQL-тест |
| AC-5 | Агентская сессия U1/C1, `public.lp_change_learning_settings(<ревизия>, <settings revision>, <тот же валидный patch>)` | ошибка с `sqlerrm = 'AGENT_SETTINGS_DENIED'` и `sqlstate = '42501'`. `settings->>'revision'` профиля `ES-CAFE-A1` не изменился | SQL-тест |
| AC-6 | Как AC-4, но клиента нет в списке: (а) `client_id = "<C4>"` и `oauth_client_id` сессии = C4; (б) `client_id = "delegated-test"` (не UUID, как в `v044f3_security_test.sql`, строка 23) | отказ. В случае (б) нет ошибки приведения к uuid | SQL-тест |
| AC-7 | Как AC-4, но клиент C3 (`enabled = false`): `client_id = "<C3>"`, `oauth_client_id` = C3 | отказ | SQL-тест |
| AC-8 | Токен с `client_id = "<C2>"` (включён), сессия с `oauth_client_id = C1` (включён) | отказ | SQL-тест |
| AC-9 | U3 (не в `pilot_members`): сессия `auth.sessions(user_id = U3, oauth_client_id = C1)`, токен с `sub = U3`, `client_id = "<C1>"` | отказ | SQL-тест |
| AC-10 | Агентская сессия U1/C1, после чего её строка удалена из `auth.sessions` (от `postgres`) | отказ | SQL-тест |
| AC-11 | Признаки клиента разъединены: (а) токен с `client_id = "<C1>"`, но `session_id` = сессия приложения U1 (`oauth_client_id is null`); (б) токен без `client_id`, но сессия с `oauth_client_id = C1` | отказ в обоих случаях | SQL-тест |
| AC-12 | Агентская сессия U1/C1, в токене изменено ровно одно: (а) `iss = https://mbciqpgsyxgamdxxlwtw.supabase.co/auth/v1`; (б) `aud = "anon"`; (в) `is_anonymous = true` | отказ в каждом случае | SQL-тест |
| AC-13 | После миграции, каталог `pg_proc` | `lalepro_private.pilot_access()` по-прежнему `returns boolean`. `lalepro_private.change_learning_settings(bigint, integer, jsonb)` по-прежнему `returns jsonb`. У обеих `prosecdef = true` и `proconfig` содержит `search_path=""`. `has_function_privilege('authenticated', …, 'execute')` = true, `has_function_privilege('anon', …, 'execute')` = false | SQL-тест |
| AC-14 | Полный прогон цепочки AC-16 | psql по тесту завершается с кодом 0 и печатает строку, начинающуюся с `PASS`. В конце файла теста, после `rollback`, от исходной роли `postgres` блок `do` проверяет `select count(*) from lalepro_private.agent_clients` = 0 и `select count(*) from public.lp_sessions` = 0, иначе `raise exception`. Строка `PASS` печатается только после этой проверки | CI или локальный Docker |
| AC-15 | Та же цепочка без шага `supabase/personal/v080_agent_access.sql` | psql по `v080_agent_access_test.sql` завершается с ненулевым кодом. Вывод прогона (локальный Docker или ранний прогон CI) приложен к отчёту исполнителя | локальный Docker или CI |
| AC-16 | `.github/workflows/v080-agent-access.yml` | Триггеры: `push` в ветки `feat/mcp*` и `pull_request` с `paths`, включающими `supabase/personal/**`. Job с сервисом `postgres:16`, шаги `psql -v ON_ERROR_STOP=1 -f` по порядку: `qa/v050-mock-auth.sql` → `supabase/personal/v044f3_schema.sql` → `supabase/personal/v044f31_seed.sql` → `supabase/personal/v050_settings_candidate.sql` → `supabase/personal/v080_agent_access.sql` → `supabase/personal/v080_agent_access_test.sql`. Прогон на PR ветки `task/t5` зелёный | GitHub Actions |

Примечания для автора теста:
1. `change_learning_settings` работает только с профилем `ES-CAFE-A1` и `catalog_version = 2`. На любом другом бросает `LEARNING_NOT_FOUND` с тем же `42501`. Цепочка AC-16 такого профиля не создаёт, поэтому тест внутри своей транзакции от `postgres` сам вставляет синтетический `lp_collections('ES-CAFE-A1', 2, …)`: хотя бы одна тема и одна карточка подходящего уровня. Затем вставляет пустой профиль U1 на нём с `settings.revision = 0`. Реальный каталог не нужен.
2. Mock-auth (`qa/v050-mock-auth.sql`) задаёт колонки `auth.users(id, email, email_confirmed_at, is_anonymous, deleted_at, banned_until)` и `auth.sessions(id, user_id, oauth_client_id, not_after)`. Колонок `aud`, `role`, `created_at`, как в `v044f3_security_test.sql`, там нет.
3. Каждый отказ (AC-6…AC-12) отличается от успешного AC-4 ровно одним условием. Иначе тест не различит, какое условие сработало.
4. Даты занятий — 2026-12-09 и другие прошедшие даты в Europe/Madrid. Иначе `FUTURE_REVIEW_DATE`.

## 3. Что меняется

- **База, схема `lalepro_private`.** Новая миграция `supabase/personal/v080_agent_access.sql`, одна транзакция `begin … commit`:
  - `create table lalepro_private.agent_clients(client_id uuid primary key, label text not null, enabled boolean not null default false)`; `revoke all … from public, anon, authenticated`;
  - `create or replace function lalepro_private.pilot_access()` с той же сигнатурой, `language sql stable security definer set search_path=''`. Нынешнее условие из `v044f3_schema.sql`, строки 71–90, сохраняется целиком. Только пара `not (auth.jwt() ? 'client_id')` (строка 78) и `a.oauth_client_id is null` (строка 88) заменяется на «либо обе как сейчас, либо `auth.jwt()->>'client_id'` есть в `agent_clients` с `enabled` и равен `a.oauth_client_id::text`». Сравнение идёт по тексту, без приведения claim к uuid (AC-6б);
  - `create or replace function lalepro_private.change_learning_settings(bigint, integer, jsonb)`: тело из `v050_settings_candidate.sql`, строки 22–48, без изменений. Первым оператором после `begin` идёт `if auth.jwt() ? 'client_id' then raise exception 'AGENT_SETTINGS_DENIED' using errcode='42501'; end if;`;
  - права и атрибуты функций — как были (`revoke … from public, anon, authenticated; grant execute … to authenticated`). `public.lp_change_learning_settings` и `public.lp_commit_session` не меняются.
- **Откат миграции:** в одной транзакции снова выполнить `create or replace` для `pilot_access()` с телом из `v044f3_schema.sql`, строки 71–90, и для `change_learning_settings` с телом из `v050_settings_candidate.sql`, строки 22–48, затем `drop table lalepro_private.agent_clients`. Откат записывается комментарием в шапке миграции. Отдельного файла нет (принято на гейте 1, раздел 6, п. 4).
- **Тест** (пишет test-author): `supabase/personal/v080_agent_access_test.sql`.
- **CI:** новый `.github/workflows/v080-agent-access.yml` по образцу `.github/workflows/v055-personal.yml` (job `sql`, сервис `postgres:16`, `permissions: contents: read`). Python и браузерные шаги не нужны.
- **Документация:** задача её не меняет. Инструкцию владельца о применении миграции и заполнении `agent_clients` даёт Task 9 плана.
- **Существующие тесты не меняются.** `v044f3_security_test.sql` (строка 23, отказ токену с `client_id = "delegated-test"`) остаётся верным благодаря AC-6б.
- Новых зависимостей и внешних сервисов нет (GEN-04).

```files
supabase/personal/v080_agent_access.sql
.github/workflows/v080-agent-access.yml
```

## 4. Вне рамок

- Применение миграции к личному проекту Supabase и заполнение `agent_clients` реальными `client_id` делает владелец на поставке (Task 9 и 10 плана).
- MCP-сервер, проверка токена в Node, страница согласия OAuth (Task 3–8).
- Изменение `lp_commit_session`, `plan_pairs`, RLS-политик и таблиц `public.*`.
- Права агента на изменение настроек: закрыты решением владельца («Не цели» дизайна).
- Привязка токена к ресурсу и свой сервер авторизации — «сознательно принятая дыра» дизайна.
- Поведение `logout?scope=others` для OAuth-сессий проверяет владелец на приёмке, не эта задача.
- Включение этой цепочки в `gate2()`: по дизайну SQL-тесты базы идут вне `gate2` («Проверка»).

## 5. Данные пользователей

Новая таблица `lalepro_private.agent_clients` хранит идентификаторы OAuth-клиентов (ChatGPT, Claude) и подпись. Персональных данных владельца в ней нет. Читать её может только владелец базы: у `anon` и `authenticated` прав нет. В репозитории и CI — только синтетические UUID и `example`-почты из mock-auth. Реальные `client_id` попадают только в базу, вручную (Global Constraints плана).

## 6. Решения по умолчанию — подтвердить на гейте 1

Все решения ниже владелец принял на гейте 1 (2026-12-13) как есть. Пункты 8 и 9 — бывшие открытые вопросы, ответ на них тоже получен на гейте 1.

| Вопрос | Предлагаемое решение | Почему |
|---|---|---|
| 1. Токен с `client_id`, который не UUID | `pilot_access()` = false без ошибки: сравнение по `::text`, без `::uuid` (AC-6б) | Так в задаче («равен `a.oauth_client_id::text`»). Иначе PostgREST ответит ошибкой вместо пустого результата, а `v044f3_security_test.sql`, строка 23, ждёт отказ |
| 2. Разъединённые признаки клиента (AC-11) | Отказ, если `client_id` есть только в токене или только в сессии | Прямо следует из формулы «либо обе как сейчас, либо …». Тест ловит реализацию, где два условия ослаблены по отдельности |
| 3. Прочие условия для агентской сессии (AC-12) | Тест проверяет на агентском токене `iss`, `aud` и `is_anonymous`. Почту, бан и `not_after` не проверяет | Задача требует, чтобы все условия действовали и для агента («На что обратить внимание»). Трёх представителей хватает, чтобы поймать реализацию, где агентская ветка обходит общие условия |
| 4. Откат миграции | Комментарий с шагами отката в шапке `v080_agent_access.sql`, без отдельного файла | SPEC-05 требует описать откат. У прежних миграций `supabase/personal/` файлов отката нет |
| 5. RLS на `agent_clients` | Включить `enable row level security`, как у `pilot_members` (`v044f3_schema.sql`, строка 69), без политик | Тот же образец «таблица владельца без доступа клиентов». На AC не влияет |
| 6. Порядок проверок в `change_learning_settings` | `AGENT_SETTINGS_DENIED` раньше `PILOT_ACCESS_DENIED`: любой токен с `client_id`, даже не из списка, получает `AGENT_SETTINGS_DENIED` | В задаче: «первой строкой». Отказ остаётся отказом с тем же `42501` |
| 7. Триггеры workflow | Как в задаче, плюс `workflow_dispatch` (как в `v055-personal.yml`). В `pull_request.paths`, кроме `supabase/personal/**`, — `qa/v050-mock-auth.sql` и сам `.github/workflows/v080-agent-access.yml` | Ветка задачи — `task/t5`, а не `feat/mcp*`: push её не запустит, проверка идёт через PR (AC-16). Правка mock-auth или workflow тоже должна перезапускать тест |
| 8. Формат `client_id` в реальном Supabase (принято на гейте 1) | Принять `client_id uuid` и сравнение с `auth.sessions.oauth_client_id::text`, как в дизайне и плане. На поставке (Task 9/10) владелец сверяет claim `client_id` реального токена с `auth.sessions.oauth_client_id` до записи в `agent_clients`. Если они не совпадут, нужна отдельная задача на миграцию | Документы не подтверждают, что claim `client_id` в токене OAuth-сервера Supabase — тот же UUID (`auth.oauth_clients.id`) в нижнем регистре. Опыт AL.2 (`qa/V060AL2-RESOURCE-BOUNDARY.md`) говорит только, что `auth.sessions.oauth_client_id` существует |
| 9. Отзыв доступа (принято на гейте 1) | `enabled = false` в `agent_clients` закрывает доступ сразу: база отказывает на каждом запросе, хотя выданные токены живут до `exp`, а сессия остаётся в `auth.sessions`. Задача это не меняет; порядок отзыва описывает инструкция владельца (Task 9) | Проверка идёт в `pilot_access()` на каждом запросе (AC-7) |

## 7. Открытые вопросы

Нет.

## 8. Сквозная проверка

```bash
# Локально, Docker; тот же порядок, что в workflow.
docker run -d --name lp-v080 -e POSTGRES_PASSWORD=local-ci-only -e POSTGRES_DB=laleproqa -p 5432:5432 postgres:16
export PGHOST=localhost PGUSER=postgres PGPASSWORD=local-ci-only PGDATABASE=laleproqa
until pg_isready -d laleproqa; do sleep 1; done
for f in qa/v050-mock-auth.sql supabase/personal/v044f3_schema.sql supabase/personal/v044f31_seed.sql \
         supabase/personal/v050_settings_candidate.sql supabase/personal/v080_agent_access.sql \
         supabase/personal/v080_agent_access_test.sql; do
  psql -v ON_ERROR_STOP=1 -f "$f" || exit 1
done                                   # AC-1…AC-14: код 0, строка PASS
# AC-14: пустоту agent_clients и lp_sessions после rollback проверяет сам тест (do-блок в конце файла);
# дополнительно, вручную:
psql -v ON_ERROR_STOP=1 -tAc "select (select count(*) from lalepro_private.agent_clients), (select count(*) from public.lp_sessions)"   # ожидается 0|0
docker rm -f lp-v080

# AC-15: та же цепочка на чистой базе без v080_agent_access.sql — последний psql с ненулевым кодом.
```

CI: workflow `v080-agent-access` на PR ветки `task/t5` зелёный (AC-16). Ручного сценария на стенде нет: миграцию к личному проекту применяет владелец на поставке.
