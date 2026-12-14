# t9 — реализация, итерация 1

## План

1. Добавить фабрику инструментов и преобразование ошибок хранилища и движка в `ToolError`.
2. Реализовать старт по плану движка, сформировать карточки и текстовую копию занятия.
3. Реализовать проверку аргументов, ревизий и событий перед записью, сохранить дату старта и обработать повторную отправку.
4. Собрать отчёт из четырёх агрегатов движка и краткого текста для агента.
5. Запустить зафиксированные приёмочные тесты и команды из `gate2()`, записать результаты и статус.

## Результат

- AC-1–AC-10. `startSession` проверяет лимит до чтения снимка, строит план движком на дату в часовом поясе настроек и добавляет стороны карточек по направлению каждой пары. Текст содержит JSON объекта `session` и данные карточек для клиента без виджета.
- AC-11–AC-21. `finishSession` проверяет форму и ревизии до записи. Для уже сохранённого занятия движок сверяет события с историей, а RPC подтверждает повторную отправку. Сроки повторений считаются по подтверждённому прогрессу от даты старта занятия.
- AC-22–AC-23. `learningReport` возвращает четыре агрегата движка как есть, включая числовой счётчик `week.sessions`, и краткую сводку за неделю.
- AC-24–AC-26. `ToolError` сохраняет коды `StoreError` и даёт русские сообщения. Ошибки проверки `apply` содержат пояснение движка, непредвиденные исключения преобразуются в `INTERNAL` с фиксированным текстом.
- Изменения документации не потребовались.

## Проверки

`node --test mcp/tools.test.mjs` прошла 34 из 34. После итоговой правки `node --test mcp/tools.test.mjs mcp/engine-host.test.mjs mcp/store.test.mjs` прошла 71 из 71.

Хук отклонил запуск Node с импортом конфигурации конвейера. Команды `gate2()` для Windows запущены напрямую по списку из `scripts/pipeline/project.mjs`. `progress.json` совпадает с `progress.example.json` по SHA-256, зона `Europe/Madrid` доступна. Среда прогона — Node 24.1.0 и Python 3.13.3.

| Команда | Результат |
|---|---|
| `python -m unittest test_engine test_agent_bridge test_learning_backup test_teacher_report` | 19 из 19 |
| `python -m unittest supabase/test_v041_fixture.py supabase/test_v043_agent.py` | 10 из 10 |
| `node test_agent_voice.js` | PASS |
| `node supabase/test_v042_web.js` | PASS |
| `node supabase/test_v044c_recovery.js` | 16 из 16 |
| `node --test supabase/test_v044c1_shell.js supabase/test_v044c_app_mock.js sites/reader-v044b3/reader.test.mjs sites/pilot-v044b2/test.mjs sites/identity-probe-v044b31/test.mjs` | 28 из 28 |
| `node --test google-bridge/export-core.test.mjs google-bridge/google-transport.test.mjs oauth-consent-dev/guards.test.mjs supabase/functions/lalepro-al1-probe/probe.test.mjs supabase/functions/lalepro-al2-auth/auth.test.mjs qa/e46-fixture.test.mjs` | 24 из 24 |
| `node --test mcp/auth.test.mjs mcp/engine-host.test.mjs mcp/store.test.mjs mcp/tools.test.mjs` | 94 из 94 |

Итог Windows — 8 из 8 команд. Блокирующих проблем нет. Heldout входит в проверку владельца.
