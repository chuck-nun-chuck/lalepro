# t13 — mcp/T9: образ, Compose, выкладка и инструкция владельца

Issue: #13. Эпик: #4 (mcp).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Где лежит код и как разворачивается», «Проверка»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 9. Черновики задач: `docs/specs/2026-12-13-mcp-issues.md`.
Зависит от: #5 (не влита в базовую ветку), #10 (не влита в базовую ветку), #11 (не влита в базовую ветку), #12 (не влита в базовую ветку)
Профиль: полный (выкладка MCP, секреты, туннель)

## Текст задачи

## Задача

Эпик: #4. Профиль: полный (выкладка MCP, секреты, туннель).
Зависит от: #5, #10, #11, #12.
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Где лежит код и как разворачивается»,
«Проверка»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 9.

### Что сделать
- `mcp/Dockerfile`: `node:22-alpine`; копирует `mcp/`, `personal/web/engine.js`,
  `personal/learning/features.js` в те же относительные пути; `USER node`;
  `CMD ["node","mcp/main.mjs"]`; `HEALTHCHECK` на `/health`.
- `mcp/compose.yml` (проект `lalepro`, на VPS в `/opt/lalepro`): сервис `mcp` (образ `lalepro-mcp`
  в GHCR, как в плане, тег `${TAG:-master}`, без `ports`, `restart: unless-stopped`, `env_file: .env`)
  и `cloudflared` (`tunnel --no-autoupdate run`, `TUNNEL_TOKEN` из `.env` с ошибкой при пустом —
  как в `docker-compose.prod.yml` re-dish).
- `.github/workflows/mcp.yml`: на push в `master` при изменениях в `mcp/**`,
  `personal/web/engine.js`, `personal/learning/features.js` — `node --test mcp/*.test.mjs`, сборка
  и push образа в GHCR, выкладка по SSH (`docker compose pull && up -d` в `/opt/lalepro`) с секретами
  `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`; на PR — только тесты и сборка образа.
- `mcp/README.md` — шаги владельца по порядку: туннель `lalepro-mcp` в Cloudflare Zero Trust
  (hostname `lalepro-mcp.re-dish.com` → `http://mcp:8080`); `.env` на сервере; секреты GitHub;
  Supabase: включить OAuth 2.1-сервер, путь авторизации `/oauth-consent` (без `.html`: Pages отвечает 308 на `.html`) личного сайта,
  включить DCR; применить `v080_agent_access.sql`; подключить коннектор в ChatGPT и Claude;
  добавить их `client_id` в `agent_clients` (`enabled = true`); выключить DCR; чек-лист приёмки из
  дизайна («Проверка»).

### На что обратить внимание
- Отдельный Compose-проект со своей сетью и `.env`, не внутри стека re-dish; портов наружу нет.
- Образ собирается из того же коммита, что и `engine.js`/`features.js`: изменение движка
  перевыкладывает MCP.
- В README и workflow — только имена переменных и секретов, без значений; без `client_id`, UUID, e-mail.
- Ключа service_role нет ни в `.env`-примере, ни в README.

### Критерии приёмки
- [ ] `docker build -f mcp/Dockerfile .` собирается; контейнер с тестовым окружением отвечает
  `GET /health` → 200 (локально или в CI, если Docker недоступен).
- [ ] `docker compose -f mcp/compose.yml config` проходит без ошибок, в выводе нет `ports`.
- [ ] Workflow `mcp` на PR: тесты и сборка образа зелёные, push и выкладки нет.
- [ ] `mcp/README.md` содержит все шаги из списка выше в этом порядке и чек-лист приёмки.

### Проверка
- `docker build -f mcp/Dockerfile .` и `docker run` с `MCP_PUBLIC_URL`, `SUPABASE_URL`,
  `SUPABASE_PUBLISHABLE_KEY` тестовыми значениями; `curl -fsS localhost:8080/health`
- `docker compose -f mcp/compose.yml config`
- Прогон workflow `mcp` на PR

## Уточнения владельца после заведения issue

Пусто — значит «нет».
