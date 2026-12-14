# t13 — реализация

## План

1. Упаковать MCP и два файла личного приложения в образ Node 22 с проверкой `/health`.
2. Описать Compose-проект с отдельным туннелем и пустой шаблон окружения.
3. Подготовить workflow для PR и выкладки из `master`, передать его диспетчеру в этом журнале.
4. Описать настройку и приёмку владельцем в `mcp/README.md`, зарегистрировать правку.
5. Запустить приёмочные тесты t13 и набор `gate2()` из `scripts/pipeline/project.mjs`.

## Файлы для диспетчера

Содержимое `mcp/.env.example`. `pipeline-guard` отклонил создание файла исполнителем.

```dotenv
MCP_PUBLIC_URL=
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
CLOUDFLARE_TUNNEL_TOKEN=
```

Содержимое `.github/workflows/mcp.yml`.

```yaml
name: mcp

on:
  push:
    branches:
      - master
    paths:
      - mcp/**
      - personal/web/engine.js
      - personal/learning/features.js
      - .github/workflows/mcp.yml
  pull_request:
    paths:
      - mcp/**
      - personal/web/engine.js
      - personal/learning/features.js
      - .github/workflows/mcp.yml

permissions:
  contents: read

defaults:
  run:
    shell: bash

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: node --test mcp/*.test.mjs mcp/widget/*.test.mjs

  smoke:
    if: github.event_name == 'pull_request'
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Build the PR image
        uses: docker/build-push-action@v6
        with:
          context: .
          file: mcp/Dockerfile
          load: true
          tags: lalepro-mcp:pr
      - name: Start the PR image
        id: start
        run: docker run -d --name lalepro-mcp-smoke -p 127.0.0.1:8080:8080 -e MCP_PUBLIC_URL=https://mcp.example.test -e SUPABASE_URL=https://example.supabase.co -e SUPABASE_PUBLISHABLE_KEY=test-publishable-key lalepro-mcp:pr
      - name: Check HTTP 200 on /health
        run: 'test "$(curl --fail --silent --show-error --retry 30 --retry-connrefused --retry-delay 2 --retry-max-time 58 --max-time 2 --output /dev/null --write-out "%{http_code}" http://127.0.0.1:8080/health)" = 200'
      - name: Read container logs on failure
        if: failure() && steps.start.outcome == 'success'
        run: docker logs --tail 100 lalepro-mcp-smoke
      - name: Remove the PR container
        if: always() && steps.start.outcome == 'success'
        run: docker rm -f lalepro-mcp-smoke

  publish:
    if: github.event_name == 'push'
    needs: test
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v4
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - name: Set image tags
        id: tags
        run: 'printf "tags=ghcr.io/chuck-nun-chuck/lalepro-mcp:master,ghcr.io/chuck-nun-chuck/lalepro-mcp:sha-%s\n" "${GITHUB_SHA:0:7}" >> "$GITHUB_OUTPUT"'
      - uses: docker/build-push-action@v6
        with:
          context: .
          file: mcp/Dockerfile
          push: true
          tags: ${{ steps.tags.outputs.tags }}

  deploy:
    if: github.event_name == 'push'
    needs: [test, publish]
    runs-on: ubuntu-latest
    concurrency:
      group: lalepro-mcp-production
      cancel-in-progress: false
    steps:
      - uses: actions/checkout@v4
      - name: Configure SSH
        env:
          DEPLOY_HOST: ${{ secrets.DEPLOY_HOST }}
          DEPLOY_USER: ${{ secrets.DEPLOY_USER }}
          DEPLOY_SSH_KEY: ${{ secrets.DEPLOY_SSH_KEY }}
          DEPLOY_SSH_HOST_KEY: ${{ secrets.DEPLOY_SSH_HOST_KEY }}
        run: ': "${DEPLOY_HOST:?DEPLOY_HOST is required}" "${DEPLOY_USER:?DEPLOY_USER is required}" "${DEPLOY_SSH_KEY:?DEPLOY_SSH_KEY is required}"; umask 077; mkdir -p ~/.ssh; printf "%s\n" "$DEPLOY_SSH_KEY" > ~/.ssh/lalepro; if [ -n "$DEPLOY_SSH_HOST_KEY" ]; then printf "%s\n" "$DEPLOY_SSH_HOST_KEY" > ~/.ssh/lalepro_known_hosts; else echo "::warning::DEPLOY_SSH_HOST_KEY is unset, obtaining the host key with ssh-keyscan"; ssh-keyscan -T 10 -H -- "$DEPLOY_HOST" > ~/.ssh/lalepro_known_hosts; fi; printf "Host lalepro-vps\n  HostName %s\n  User %s\n  IdentityFile ~/.ssh/lalepro\n  UserKnownHostsFile ~/.ssh/lalepro_known_hosts\n  IdentitiesOnly yes\n  StrictHostKeyChecking yes\n  BatchMode yes\n  ConnectTimeout 10\n" "$DEPLOY_HOST" "$DEPLOY_USER" > ~/.ssh/config'
      - name: Copy Compose from this commit
        run: 'ssh lalepro-vps ''set -eu; cd /opt/lalepro; test -f .env; tmp=$(mktemp compose.yml.XXXXXX); trap "rm -f -- \"$tmp\"" EXIT; cat > "$tmp"; mv -- "$tmp" compose.yml'' < mcp/compose.yml'
      - name: Save the commit tag
        run: 'ssh lalepro-vps "set -- sha-${GITHUB_SHA:0:7}; "''set -eu; cd /opt/lalepro; tmp=$(mktemp .env.XXXXXX); trap "rm -f -- \"$tmp\"" EXIT; awk "!/^[[:space:]]*(export[[:space:]]+)?TAG[[:space:]]*=/" .env > "$tmp"; printf "TAG=%s\n" "$1" >> "$tmp"; mv -- "$tmp" .env'''
      - name: Pull and start the services
        run: 'ssh lalepro-vps "cd /opt/lalepro && unset TAG && docker compose pull && docker compose up -d"'
      - name: Wait for the MCP container to become healthy
        run: 'ssh lalepro-vps ''set -eu; cd /opt/lalepro; unset TAG; container=$(docker compose ps -a -q mcp); if [ -z "$container" ]; then echo "MCP container is missing" >&2; exit 1; fi; for attempt in $(seq 30); do status=$(docker inspect -f "{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}" "$container"); case "$status" in "running healthy") exit 0 ;; "running starting") sleep 2 ;; *) break ;; esac; done; printf "MCP container status: %s\n" "$status" >&2; docker logs --tail 100 "$container" >&2; exit 1'''
```

## Реализация

- Dockerfile запускает MCP от пользователя `node` и проверяет `/health` через BusyBox `wget`. `.dockerignore` ограничивает контекст MCP и двумя файлами личного приложения и отсекает файлы окружения и тесты.
- Compose запускает `mcp` и `cloudflared` в сети проекта `lalepro`. Интерполяция `:?` требует непустой токен ещё на этапе `docker compose config`.
- Workflow проверяет HTTP 200 в PR, публикует два тега на push и последовательно выполняет выкладки. При выкладке `compose.yml` берётся из checkout, а серверный `.env` сохраняет свои значения за исключением обновляемого `TAG`. Ошибка старта и тайм-аут проверки здоровья завершают выкладку с ошибкой.
- Инструкция владельца и чек-лист добавлены в `mcp/README.md`. Правка зарегистрирована в `doc_changes.md`.

## Проверки

- `node --test tests/t13/*.test.mjs` — 34 прошло, 2 упали с `ENOENT`. Это `tests/t13/compose.test.mjs` («AC-10: mcp/.env.example — ровно четыре имени с пустыми значениями») и `tests/t13/readme.test.mjs` («AC-16: в mcp/.env.example нет реальных значений»).
- `node --test mcp/*.test.mjs mcp/widget/*.test.mjs` — 166 прошло, 0 упало.
- Команды из `gate2()` запущены по отдельности для Windows. Из 10 команд прошли 9, упала команда приёмочных тестов t13 с теми же двумя ошибками. `progress.json` совпадает с `progress.example.json` по SHA-256, база часовых поясов содержит `Europe/Madrid`.
- `bash -n` проверил команды `run` из блока workflow. Docker, `docker compose config`, PR-прогон и выкладка остаются за диспетчером и владельцем по spec.md.

## Блокер

`pipeline-guard` запрещает исполнителю писать `mcp/.env.example`. Диспетчеру нужно положить оба файла из раздела «Файлы для диспетчера» и повторить приёмочные и Docker-проверки. Содержимое `mcp/.env.example` готово в блоке `dotenv`.
