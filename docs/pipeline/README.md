# Конвейер агентов: lalepro

Как устроен конвейер — роли, стадии, гейты, запуск ролей — описано в home:
`C:/Users/user/dev/home/docs/pipeline/README.md`. Здесь только то, что относится к этому проекту.
Движок ставится и обновляется из home (`node C:/Users/user/dev/home/pipeline/install.mjs .`),
настройки проекта — `scripts/pipeline/project.mjs`, `scripts/pipeline/models.json` и `docs/pipeline/roles/`.

Внимание: `docs/` — корень GitHub Pages, поэтому `docs/pipeline/` тоже публикуется вместе с сайтом.

## Профили задачи

**Полный**, если задача трогает хотя бы одно: правила занятия и интервалов (`engine.py`,
JS-копии движка), формат или запись progress, схему и доступы Supabase, авторизацию и
токены агентов, MCP-инструменты, удаление или восстановление данных. **Лёгкий** — всё
остальное. При сомнении — полный.

## Окружение для проверок

Нужны Python 3.9+ и Node 20+. В новом worktree до стадии 2:

```bash
cp progress.example.json progress.json   # test_engine читает его из корня; файл не коммитится
python -m pip install tzdata             # Windows: база часовых поясов для Europe/Madrid
python -m pip install -r supabase/requirements-v044e2.txt   # Linux: тестам бэкапов нужна cryptography
```

Общего изменяемого состояния у задач нет: тесты не ходят в сеть и в Supabase.

**Полный набор проверок** (его же гоняет `gate2.mjs`; из корня):

```bash
python -m unittest test_engine test_agent_bridge test_learning_backup test_teacher_report
python -m unittest supabase/test_v041_fixture.py supabase/test_v043_agent.py
# только Linux/macOS: os.O_NOFOLLOW и симлинки
python -m unittest supabase/test_v044d_backup.py supabase/test_v044e1_contract.py
python -m unittest discover -s supabase -p "test_backup*.py"
python -m unittest discover -s supabase/personal -p test_personal_backup_v2.py
# везде
node test_agent_voice.js
node supabase/test_v042_web.js
node supabase/test_v044c_recovery.js
node --test supabase/test_v044c1_shell.js supabase/test_v044c_app_mock.js sites/reader-v044b3/reader.test.mjs sites/pilot-v044b2/test.mjs sites/identity-probe-v044b31/test.mjs
node --test google-bridge/export-core.test.mjs google-bridge/google-transport.test.mjs oauth-consent-dev/guards.test.mjs supabase/functions/lalepro-al1-probe/probe.test.mjs supabase/functions/lalepro-al2-auth/auth.test.mjs qa/e46-fixture.test.mjs
node --test mcp/*.test.mjs mcp/widget/*.test.mjs personal/oauth/*.test.mjs   # когда появятся (эпик MCP)
python -m unittest tests/<задача>/test_*.py       # приёмочные тесты задач, если есть
node --test tests/<задача>/*.test.mjs
```

Не входят: worker-тесты в sites/ (сначала `build.sh`), SQL-тесты (нужна база),
браузерные сценарии qa/ (Playwright и сборка приложения), oauth-issuer-spike/ (`npm ci`)
и qa/v050-restore-test.py (нужны выгрузки браузерных тестов). Они гонялись в CI своих веток.

## Heldout после реализации

Пока нет.

## Уроки эпиков

Пока нет.
