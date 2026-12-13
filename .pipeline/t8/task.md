# t8 — mcp/T4: чтение снимка и запись занятия через PostgREST

Issue: #8. Эпик: #4 (mcp).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Как устроено сейчас», «Доступ к данным»; план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 4. Черновики задач: `docs/specs/2026-12-13-mcp-issues.md`.
Зависит от: —
Профиль: полный (запись progress, токен владельца)

## Текст задачи

## Задача

Эпик: #4. Профиль: полный (запись progress, токен владельца).
Решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Как устроено сейчас», «Доступ к данным»;
план `docs/specs/2026-12-13-lalepro-mcp-plan.md`, Task 4.

### Что сделать
`mcp/store.mjs`: `createStore({ origin, publishableKey, fetch }) → { loadSnapshot(token), commit(token, args) }`.
- `loadSnapshot` → `{ catalogVersion, settings, progress, revision, cards }`:
  `GET /rest/v1/lp_learning?collection_id=eq.ES-CAFE-A1&select=catalog_version,settings,progress,revision`,
  затем `GET /rest/v1/lp_collections?collection_id=eq.ES-CAFE-A1&version=eq.<v>&select=document`
  (как `personal/learning/app.js`, строки 35–37).
- `commit(token, { catalogVersion, settingsRevision, session, cap })` →
  `POST /rest/v1/rpc/lp_commit_session` с `p_collection, p_catalog_version, p_settings_revision,
  p_session, p_cap`; возвращает тело ответа RPC (`{ status: 'applied'|'already_applied', progress }`).
- Заголовки: `apikey`, `Authorization: Bearer <token>`; `cache: 'no-store'`, `redirect: 'error'`;
  таймаут 15 с.
- Ошибки — `StoreError` с `code`: `AUTH_REQUIRED` (401/403 без кода), `PILOT_ACCESS_DENIED`,
  `STALE_REVISION`, `SNAPSHOT_CONFLICT`, `SESSION_ID_CONFLICT`, `LOAD_EXCEEDED`, `INVALID_EVENT` и
  прочие коды `commit_session` — по `message` ответа PostgREST; `NO_PROFILE` (пустой `lp_learning`);
  `UPSTREAM_UNAVAILABLE` (сеть, 5xx, таймаут).

### На что обратить внимание
- Только публичный ключ; ключа service_role нет нигде (анти-цель эпика).
- Коллекция всегда `ES-CAFE-A1`, владелец — только из токена.
- Токен не попадает ни в одно сообщение ошибки.

### Критерии приёмки
Тест `mcp/store.test.mjs` с подделанным `fetch`:
- [ ] точные URL, заголовки (`apikey`, `Authorization`), `cache` и `redirect` обоих чтений;
- [ ] точный URL и тело RPC `lp_commit_session`;
- [ ] каждое отображение ошибок из списка выше даёт `StoreError` с этим `code`, включая таймаут 15 с → `UPSTREAM_UNAVAILABLE` и пустой `lp_learning` → `NO_PROFILE`;
- [ ] ни в одном `message` ошибки нет строки токена.

### Проверка
`node --test mcp/store.test.mjs`

## Уточнения владельца после заведения issue

Пусто — значит «нет».
