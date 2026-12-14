# t13 — образ MCP, Compose, выкладка и инструкция владельца

Источник: issue #13 (эпик #4); решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, разделы «Где лежит код и как разворачивается», «Авторизация», «Проверка»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 9 и Global Constraints; гейт 1 от 2026-12-14 (`.pipeline/t13/gate1_feedback.md`).

## 1. Цель

Сервер `mcp/` из базовой ветки упаковывается в образ `ghcr.io/chuck-nun-chuck/lalepro-mcp`.
На VPS он работает в отдельном Compose-проекте `lalepro` (`/opt/lalepro`) рядом со своим `cloudflared`, без опубликованных портов.
GitHub Actions проверяет тестами, сборкой образа и запуском `/health` каждый PR, который меняет `mcp/**`, `personal/web/engine.js`, `personal/learning/features.js` или сам workflow; другие PR этот workflow не запускают.
Push в `master` с теми же путями выкладывает образ того же коммита, что и `engine.js`/`features.js`.
В `mcp/README.md` по порядку описаны шаги владельца: от туннеля до подключения коннекторов ChatGPT и Claude, и дан чек-лист приёмки.

## 2. Критерии приёмки

Обозначения:
- `IMG` — образ, собранный `docker build -f mcp/Dockerfile -t lalepro-mcp:t13 .` из корня репозитория.
- «Тестовое окружение» — `MCP_PUBLIC_URL=https://mcp.example.test`, `SUPABASE_URL=https://example.supabase.co`, `SUPABASE_PUBLISHABLE_KEY=test-publishable-key` (синтетика, GEN-07).
- «Стенд Compose» — временная папка вне рабочей копии, в ней копия `mcp/compose.yml` под именем `compose.yml` и копия `mcp/.env.example` под именем `.env`. В оболочке задано `CLOUDFLARE_TUNNEL_TOKEN=synthetic-token`, `TAG` не задан, если в AC не сказано иное. Локальный `mcp/.env` стенд не трогает.

Где проверить:
- «диспетчер, Docker» — команды из раздела 8 запускает диспетчер: роли конвейера Docker не вызывают.
- «tests/t13» — статическая проверка текстов файлов, без Docker и сети.
- «PR-прогон» — прогон workflow `mcp` на PR этой задачи. Файл `.github/workflows/mcp.yml` кладёт диспетчер: исполнитель пишет его текст в `impl_log.md`, потому что страж не пускает его в `.github/`. Так же было в t5.

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-1 | `docker build -f mcp/Dockerfile -t lalepro-mcp:t13 .` | Код выхода 0. `mcp/Dockerfile` начинается с `FROM node:22-alpine` | диспетчер, Docker; PR-прогон (сборка); tests/t13 (текст `FROM`) |
| AC-2 | `docker inspect IMG` | `.Config.User` = `node`; `.Config.Cmd` = `["node","mcp/main.mjs"]`; `.Config.Healthcheck.Test` содержит `/health` | диспетчер, Docker; tests/t13 (`USER node`, `CMD ["node","mcp/main.mjs"]`, строка `HEALTHCHECK` с `/health` в Dockerfile) |
| AC-3 | `docker run --rm --entrypoint sh IMG -c 'ls mcp/main.mjs mcp/server.mjs mcp/widget/session.html mcp/widget/flow.js personal/web/engine.js personal/learning/features.js && find personal -type f'` из рабочей папки образа | Код выхода 0. `find` выводит ровно два файла: `personal/web/engine.js` и `personal/learning/features.js`. Их SHA-256 в образе совпадает с файлами коммита | диспетчер, Docker |
| AC-4 | В рабочей копии есть `mcp/.env` (свой или созданный из `mcp/.env.example` на время проверки), затем `docker build` как в AC-1 | В образе нет `mcp/.env`: `docker run --rm --entrypoint sh IMG -c 'test ! -e mcp/.env'` → код 0 | диспетчер, Docker |
| AC-5 | `docker run -d -p 8080:8080` с тестовым окружением IMG, затем `curl -fsS localhost:8080/health` с повтором до 60 с после старта | HTTP 200, тело `{"ok":true}`. Не позже чем через 60 с после старта `docker inspect -f '{{.State.Health.Status}}'` = `healthy` | диспетчер, Docker |
| AC-6 | Стенд Compose: `docker compose -f <стенд>/compose.yml config` | Код выхода 0. В выводе: `name: lalepro`; сервисов ровно два — `mcp` и `cloudflared`; ключа `ports` нет ни у одного сервиса; сеть `lalepro_default` | диспетчер, Docker; tests/t13 (в `mcp/compose.yml` нет строки с ключом `ports:`) |
| AC-7 | Стенд Compose, `TAG` не задан / `TAG=sha-abc1234` | `services.mcp.image` = `ghcr.io/chuck-nun-chuck/lalepro-mcp:master` / `ghcr.io/chuck-nun-chuck/lalepro-mcp:sha-abc1234`. У `mcp`: `restart: unless-stopped`, в `environment` есть `MCP_PUBLIC_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (из `env_file: .env`) | диспетчер, Docker; tests/t13 (`mcp/compose.yml` содержит `${TAG:-master}` и `env_file`) |
| AC-8 | Стенд Compose | У `cloudflared`: `image` = `cloudflare/cloudflared:latest`, `command` = `tunnel --no-autoupdate run`, `environment.TUNNEL_TOKEN` = `synthetic-token`, `restart: unless-stopped` | диспетчер, Docker |
| AC-9 | Стенд Compose, но `CLOUDFLARE_TUNNEL_TOKEN` не задан в оболочке, а в `.env` стенда пуст (как в `mcp/.env.example`) | `docker compose -f <стенд>/compose.yml config` завершается с ненулевым кодом, в stderr есть `CLOUDFLARE_TUNNEL_TOKEN` | диспетчер, Docker |
| AC-10 | `mcp/.env.example` | Строки вида `ИМЯ=` ровно с именами `MCP_PUBLIC_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CLOUDFLARE_TUNNEL_TOKEN`, все значения пустые. Комментарии разрешены. Имени, содержащего `SERVICE_ROLE` или `SECRET`, нет | tests/t13 |
| AC-11 | PR с изменениями в `mcp/**` | Workflow `mcp` стартует, все его задания зелёные: тесты (`node --test mcp/*.test.mjs mcp/widget/*.test.mjs` на Node 22); сборка образа из `mcp/Dockerfile`; запуск собранного образа с тестовым окружением и `GET /health` → 200 с ожиданием старта до 60 с. В прогоне нет входа в GHCR, нет push образа, задание выкладки не запускалось (skipped или отсутствует) | PR-прогон |
| AC-12 | Текст `.github/workflows/mcp.yml` | Триггеры: `push` в `master` и `pull_request`, оба с `paths`: `mcp/**`, `personal/web/engine.js`, `personal/learning/features.js`, `.github/workflows/mcp.yml`. На PR есть шаг `docker run` образа этого прогона с тестовым окружением и проверка `/health` с повтором. `packages: write` есть только у задания, которое работает на push. Выкладка зависит (`needs`) от тестов и push образа и не имеет условия, которое пропускает её при пустых секретах. Из секретов упомянуты только `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_SSH_HOST_KEY` и `GITHUB_TOKEN`. Нет литеральных значений хоста, ключей и токенов. Внешние Actions — ровно версии из раздела 3 | ревьюер по тексту в `impl_log.md` и по файлу на PR |
| AC-13 | Push в `master` с изменением в `mcp/**`, в `personal/web/engine.js` или только в `personal/learning/features.js` | Образ уходит в GHCR с тегами `master` и `sha-<7 символов коммита>`. Выкладка по SSH: `mcp/compose.yml` того же коммита копируется в `/opt/lalepro/compose.yml` (`.env` на сервере не трогается); в `/opt/lalepro/.env` пишется `TAG=sha-<7>`; выполняются `docker compose pull` и `docker compose up -d`. Задание зелёное, только когда контейнер `mcp` стал `healthy`, иначе красное. Если пуст любой из `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, задание выкладки красное, а не skipped. Две выкладки идут друг за другом, без отмены | после слияния, владелец (Task 10); ревьюер — по тексту workflow |
| AC-14 | `mcp/README.md` | Шаги — заголовки второго уровня `## 1.` … `## 9.` в этом порядке. В каждом шаге есть свои метки и выполнены проверки значений (таблица ниже). README, где в шаге 4 путь записан как `/oauth-consent.html` или нет «без `.html`», либо в шаге 7 нет `enabled = true`, проверку не проходит | tests/t13; ревьюер — смысл шагов 4, 7, 8 |
| AC-15 | Шаг 9 `mcp/README.md` | Не меньше 8 строк `- [ ]`, по одной на каждый пункт «Приёмки владельцем на проде» из раздела «Проверка» дизайна. Среди них есть строки с `already_applied` и с `ИИ-учител` | tests/t13; ревьюер — соответствие пунктам дизайна |
| AC-16 | `mcp/README.md`, `mcp/.env.example`, `mcp/compose.yml`, `mcp/Dockerfile`, текст `mcp.yml` | Нет UUID (`[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`, без учёта регистра), адресов e-mail (`[^\s@]+@[^\s@]+\.[a-z]{2,}`), JWT (`eyJ[\w-]{10,}`), ключей Supabase (`sb_publishable_\w+`, `sb_secret_\w+`), IPv4-адресов (`\b\d{1,3}(\.\d{1,3}){3}\b`), кроме `127.0.0.1` и `0.0.0.0` (гейт 1, п. 4: без адресов сервера). Слово `service_role` в README допустимо только в пояснении, что ключ не нужен; переменной или значения с ним нет | tests/t13 (текст `mcp.yml` — ревьюер) |

Метки и проверки шагов `mcp/README.md` (AC-14). «Текст шага» — всё между заголовком шага и следующим заголовком `## `. Метка — подстрока текста шага с учётом регистра. Проверка значения — регулярное выражение JavaScript по тексту шага; «без учёта регистра» — флаг `i`.

| Шаг | Содержание | Обязательные метки | Проверки значений |
|---|---|---|---|
| 1 | Туннель в Cloudflare Zero Trust | `Zero Trust`, `lalepro-mcp`, `lalepro-mcp.re-dish.com`, `http://mcp:8080` | — |
| 2 | Сервер: тот же VPS и пользователь выкладки, что у re-dish; своя папка, своя сеть Compose; вход в GHCR; `.env` | `re-dish`, `/opt/lalepro`, `ghcr.io`, `MCP_PUBLIC_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CLOUDFLARE_TUNNEL_TOKEN` | — |
| 3 | Секреты GitHub и первая выкладка | `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `/health` | — |
| 4 | Supabase: OAuth 2.1-сервер, путь согласия, DCR | `OAuth 2.1`, `DCR` | есть `/oauth-consent(?![\w.\/-])`; нет подстроки `/oauth-consent.html`; есть `без\s+`?\.html`?` (явное «без `.html`»); есть `включ` без учёта регистра (включить DCR) |
| 5 | Миграция | `v080_agent_access.sql` | — |
| 6 | Коннекторы | `ChatGPT`, `Claude`, `https://lalepro-mcp.re-dish.com/mcp` | — |
| 7 | Допуск клиентов | `agent_clients`, `client_id` | есть `enabled\s*=\s*true` |
| 8 | Выключить DCR | `DCR` | есть `выключ` без учёта регистра |
| 9 | Чек-лист приёмки | см. AC-15 | — |

## 3. Что меняется

- Образ: `mcp/Dockerfile` на `node:22-alpine`. Он копирует `mcp/`, `personal/web/engine.js` и `personal/learning/features.js` в те же относительные пути от рабочей папки, задаёт `USER node`, `CMD ["node","mcp/main.mjs"]` и `HEALTHCHECK` на `http://127.0.0.1:8080/health`. В `node:22-alpine` нет `curl`, поэтому проверка — `wget` из busybox или `node -e "fetch(…)"`; выбирает исполнитель.
- Контекст сборки: корневой `.dockerignore`, чтобы `.env` и прочее лишнее не попадало в образ (AC-4).
- Compose: `mcp/compose.yml`. Вверху `name: lalepro`, сервисы `mcp` и `cloudflared`, без `ports`.
- Пример окружения: `mcp/.env.example` — только имена (AC-10). `.gitignore` уже исключает `.env` и разрешает `.env.example`, его не трогаем.
- CI/CD: `.github/workflows/mcp.yml`. Текст пишет исполнитель в `impl_log.md`, файл кладёт диспетчер. Образец — `deploy.yml` и `docker.yml` re-dish, но с одним окружением (прод), без staging, без `reset` и с секретами репозитория. На PR образ собирается в локальный Docker раннера без push (например, `load: true`), запускается с тестовым окружением и проверяется `GET /health` с повтором до 60 с (AC-11).
- Схема данных не меняется: `v080_agent_access.sql` уже в базовой ветке, задача только описывает его применение.
- Код сервера (`mcp/*.mjs`, виджет, `personal/oauth/`) не меняется.
- Документация: новый `mcp/README.md`. Другие документы задача не меняет.
- Существующие тесты не меняются. Приёмочные тесты — `tests/t13/` (пишет test-author).
- Новые внешние зависимости (SPEC-07, GEN-04):
  - Базовый образ `node:22-alpine` — как в задаче.
  - Исключение из GEN-04 для выкладки, утверждено владельцем на гейте 1 (2026-12-14): как в re-dish, Actions по мажорным тегам — `actions/checkout@v4`, `actions/setup-node@v4`, `docker/login-action@v3`, `docker/metadata-action@v5`, `docker/build-push-action@v6`; образ туннеля `cloudflare/cloudflared:latest`. Другие Actions и образы без нового согласования не добавляются.
  - Реестр GHCR, Cloudflare Tunnel и SSH до VPS.
  - npm-зависимостей нет.

```files
mcp/Dockerfile
.dockerignore
mcp/compose.yml
mcp/.env.example
mcp/README.md
.github/workflows/mcp.yml
```

## 4. Вне рамок

- Подготовка VPS и Cloudflare руками: туннель, `.env`, секреты, настройки Supabase, коннекторы, `agent_clients`. Это делает владелец по README в Task 10, а итог записывает в `qa/V080-MCP.md` (не эта задача).
- Применение `v080_agent_access.sql` к личному проекту.
- Изменения кода сервера, виджета и страницы согласия. Если сборка или `/health` в образе не работают из-за них, это отдельная задача.
- Стенд staging, `workflow_dispatch`, откат по выбору тега из UI, бэкапы и мониторинг — то, что есть в re-dish, но не просили.
- Свой домен вместо `lalepro-mcp.re-dish.com`.
- Проверка `docker compose config` внутри workflow: это делает диспетчер локально (AC-6–AC-9).
- Запуск workflow на PR, которые не трогают пути из `paths` (решение гейта 1).
- Строки в корневом README.md о MCP.

## 5. Данные пользователей

Задача не затрагивает данные пользователей. В README и workflow только имена переменных и секретов. Реальные `client_id`, UUID, e-mail, адреса серверов и имена пользователей остаются в окружении сервера, в секретах и в базе (AC-16, Global Constraints). Логи сервера не меняются.

## 6. Решения по умолчанию — подтвердить на гейте 1

Владелец принял все решения на гейте 1 (2026-12-14). Строки с пометкой «гейт 1» добавлены по его ответам.

| Вопрос | Решение | Почему |
|---|---|---|
| Как называется токен туннеля в `.env` | `CLOUDFLARE_TUNNEL_TOKEN`, в контейнер он передаётся как `TUNNEL_TOKEN: "${CLOUDFLARE_TUNNEL_TOKEN:?…}"` | Так в `docker-compose.prod.yml` re-dish, на который ссылается задача; одно имя на обоих стеках |
| Тег образа при выкладке | Push тегов `master` и `sha-<7>`; выкладка пишет `TAG=sha-<7>` в `/opt/lalepro/.env`, в Compose по умолчанию `${TAG:-master}` | Как в re-dish: ручной `up -d` и перезагрузка поднимают ту же версию; откат — правка `TAG` |
| Откуда на сервере `compose.yml` | Выкладка копирует `mcp/compose.yml` того же коммита в `/opt/lalepro/compose.yml`, `.env` не трогает | Как в re-dish: обвязка и образ из одного коммита; иначе правка `compose.yml` не доедет до сервера |
| Ждать ли здоровья после `up -d` | Да, до `healthy` контейнера `mcp`; при `unhealthy` или по тайм-ауту задание красное, в лог — хвост `docker logs` | Без этого упавший старт выглядит как успешная выкладка (так в re-dish); `HEALTHCHECK` есть в образе по задаче |
| Ключ хоста SSH | Необязательный секрет `DEPLOY_SSH_HOST_KEY`; без него `ssh-keyscan` и `::warning::` | Как в re-dish; в задаче названы три обязательных секрета, четвёртый не обязателен |
| Тесты виджета в CI | `node --test mcp/*.test.mjs mcp/widget/*.test.mjs` | Виджет входит в `mcp/**` и в образ; `mcp/*.test.mjs` из задачи не находит `mcp/widget/flow.test.mjs`. `gate2()` уже проверяет оба |
| Workflow до настройки владельцем | Без пропусков: если секретов нет, выкладка падает красным (гейт 1, п. 6). README (шаг 3) велит после заведения секретов перезапустить упавший прогон (Re-run) | Молчаливый пропуск прода скрыл бы, что выкладки нет (так в re-dish для прода) |
| `.env` — в `env_file` сервиса `mcp` | Как в задаче: `env_file: .env`, поэтому `CLOUDFLARE_TUNNEL_TOKEN` и `TAG` тоже видны контейнеру `mcp` | Так прямо сказано в задаче. Сервер окружение не логирует. Отдать `mcp` только три переменные — отдельное решение владельца |
| Отсечение `.env` от образа | Корневой `.dockerignore` (пускает только нужные пути или исключает `**/.env`) | Иначе `COPY mcp/` унесёт в образ локальный `mcp/.env`, если он есть (AC-4) |
| VPS и вход в GHCR (гейт 1, п. 4) | Тот же VPS, что у re-dish, тот же пользователь выкладки и тот же вход в GHCR. Проект отдельный: `/opt/lalepro`, своя сеть Compose (`lalepro_default`), свой туннель `lalepro-mcp`. README, шаг 2, говорит это без значений: без адресов, имён пользователей и токенов | Решение владельца; новый вход в GHCR не нужен |
| Пример окружения | Файл `mcp/.env.example` с пустыми значениями | В задаче есть «`.env`-пример»; файл нужен и для проверки `compose config` (AC-6), и владельцу |
| Версии Actions и `cloudflared` (гейт 1, п. 1) | Мажорные теги Actions и `cloudflare/cloudflared:latest`, как в re-dish, — исключение из GEN-04 для выкладки (раздел 3) | Решение владельца |
| `/health` собранного образа (гейт 1, п. 2) | На каждом PR workflow после сборки запускает образ с тестовым окружением и ждёт `GET /health` → 200; диспетчер дополнительно проверяет это локально (AC-5) | Решение владельца: запуск образа проверяется, даже если у диспетчера нет Docker |
| Охват PR (гейт 1) | `pull_request` с тем же фильтром `paths`, что и push: PR без изменений MCP, движка, `features.js` и workflow его не запускают | Решение владельца |

## 7. Открытые вопросы

Нет. Вопрос о VPS и пользователе выкладки закрыт решением гейта 1, п. 4. Вопрос о теге `cloudflared` закрыт п. 1 (раздел 3, исключение из GEN-04).

Замечания критика (spec_review.json, раунд 1):
- F1 — AC-14 и таблица проверок: путь `/oauth-consent` без `.html`, запрет `/oauth-consent.html`, явное «без `.html`», включение DCR в шаге 4, `enabled = true` в шаге 7, выключение DCR в шаге 8.
- F2 — AC-11, AC-12: запуск образа и `/health` в PR-прогоне.
- F3 — раздел 3: исключение из GEN-04 утверждено владельцем.
- F4 — «Стенд Compose» во временной папке, раздел 8 не трогает локальный `mcp/.env`.
- F5 — AC-13 охватывает изменение только `personal/learning/features.js`.
- F6 — цель и раздел 6: охват PR по `paths` осознанный.

## 8. Сквозная проверка

Статические приёмочные тесты (роли конвейера):

```bash
node --test tests/t13/*.test.mjs
node --test mcp/*.test.mjs mcp/widget/*.test.mjs
```

Docker — запускает диспетчер из корня worktree (bash). Локальный `mcp/.env`, если он есть, не перезаписывается и не удаляется:

```bash
docker build -f mcp/Dockerfile -t lalepro-mcp:t13 .                                   # AC-1
docker inspect -f '{{.Config.User}} {{json .Config.Cmd}} {{json .Config.Healthcheck.Test}}' lalepro-mcp:t13   # AC-2
docker run --rm --entrypoint sh lalepro-mcp:t13 -c 'ls mcp/main.mjs mcp/server.mjs mcp/widget/session.html mcp/widget/flow.js personal/web/engine.js personal/learning/features.js && find personal -type f && sha256sum personal/web/engine.js personal/learning/features.js'   # AC-3
sha256sum personal/web/engine.js personal/learning/features.js                         # AC-3, сверить

docker run -d --name t13-mcp -p 8080:8080 \
  -e MCP_PUBLIC_URL=https://mcp.example.test \
  -e SUPABASE_URL=https://example.supabase.co \
  -e SUPABASE_PUBLISHABLE_KEY=test-publishable-key lalepro-mcp:t13
for i in $(seq 30); do curl -fsS localhost:8080/health && break; sleep 2; done        # AC-5: {"ok":true}
for i in $(seq 30); do [ "$(docker inspect -f '{{.State.Health.Status}}' t13-mcp)" = healthy ] && echo healthy && break; sleep 2; done   # AC-5
docker rm -f t13-mcp

# Стенд Compose (AC-6..AC-9) — во временной папке
stand=$(mktemp -d)
cp mcp/compose.yml "$stand/compose.yml"
cp mcp/.env.example "$stand/.env"
CLOUDFLARE_TUNNEL_TOKEN=synthetic-token docker compose -f "$stand/compose.yml" config                   # AC-6, AC-7, AC-8
CLOUDFLARE_TUNNEL_TOKEN=synthetic-token TAG=sha-abc1234 docker compose -f "$stand/compose.yml" config | grep image   # AC-7
env -u CLOUDFLARE_TUNNEL_TOKEN docker compose -f "$stand/compose.yml" config; echo "exit=$?"            # AC-9: exit≠0
rm -rf "$stand"

# AC-4: mcp/.env в контексте сборки; созданный на время проверки файл удаляется, свой — остаётся
created=0; [ -e mcp/.env ] || { cp mcp/.env.example mcp/.env; created=1; }
docker build -f mcp/Dockerfile -t lalepro-mcp:t13 . && docker run --rm --entrypoint sh lalepro-mcp:t13 -c 'test ! -e mcp/.env'; echo "exit=$?"   # AC-4: exit=0
[ "$created" = 1 ] && rm mcp/.env
```

PR-прогон (AC-11): диспетчер кладёт `.github/workflows/mcp.yml` из `impl_log.md` и открывает PR. В Actions у прогона `mcp` должны быть зелёные тесты, сборка и проверка `/health` собранного образа, без входа в GHCR, без push и без задания выкладки.

После слияния (AC-13, владелец, Task 10): владелец проходит шаги 1–3 README и запускает (или перезапускает) прогон `mcp` на `master`. Ожидается: в GHCR есть теги `master` и `sha-<7>`, в `/opt/lalepro/.env` записан `TAG=sha-<7>`, `curl -fsS https://lalepro-mcp.re-dish.com/health` → `{"ok":true}`. Затем владелец выполняет шаги 4–9.
