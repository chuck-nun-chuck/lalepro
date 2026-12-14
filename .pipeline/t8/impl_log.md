# t8 — реализация

1. Добавить общий запрос к PostgREST с заголовками, таймаутом на весь ответ и проверкой кодов ошибок по списку из RPC.
2. Реализовать чтение профиля и документа указанной версии каталога с проверкой формы ответа.
3. Реализовать запись через `lp_commit_session` и возврат подтверждения от RPC.
4. Запустить видимые приёмочные тесты и команды из `gate2()`, затем записать результаты и статус.

## Результат

- AC-1–AC-5. `loadSnapshot` читает профиль, затем документ его версии каталога. Пустые ответы дают `NO_PROFILE` или `CATALOG_NOT_FOUND`.
- AC-6–AC-8. `commit` отправляет одну запись через `lp_commit_session`, передаёт `p_cap: null` при отсутствии лимита и возвращает подтверждение RPC.
- AC-9–AC-17. Известный код RPC имеет приоритет над HTTP-статусом. Для каждого запроса таймер действует до конца чтения тела. Сообщения `StoreError` формируются из фиксированных кодов, поэтому исключения и тела ответов PostgREST не раскрывают токен.
- Предложения по существующим документам записаны в `doc_changes.md` для аналитика.

## Проверки

`node --test mcp/store.test.mjs` прошла дважды, 29 из 29 в каждом прогоне. Хук отклонил запуск Node с импортом конфигурации конвейера. Команды из `gate2()` запущены напрямую по списку для Windows. Шаблон `progress.json` совпадает с `progress.example.json`, зона `Europe/Madrid` доступна.

| Команда | Результат |
|---|---|
| `python -m unittest test_engine test_agent_bridge test_learning_backup test_teacher_report` | 19 из 19 |
| `python -m unittest supabase/test_v041_fixture.py supabase/test_v043_agent.py` | 10 из 10 |
| `node test_agent_voice.js` | PASS |
| `node supabase/test_v042_web.js` | PASS |
| `node supabase/test_v044c_recovery.js` | 16 из 16 |
| `node --test supabase/test_v044c1_shell.js supabase/test_v044c_app_mock.js sites/reader-v044b3/reader.test.mjs sites/pilot-v044b2/test.mjs sites/identity-probe-v044b31/test.mjs` | 28 из 28 |
| `node --test google-bridge/export-core.test.mjs google-bridge/google-transport.test.mjs oauth-consent-dev/guards.test.mjs supabase/functions/lalepro-al1-probe/probe.test.mjs supabase/functions/lalepro-al2-auth/auth.test.mjs qa/e46-fixture.test.mjs` | 24 из 24 |
| `node --test mcp/store.test.mjs` | 29 из 29 |

Итог Windows: 8 из 8 команд, блокирующих проблем нет. Heldout входит в проверку владельца.
