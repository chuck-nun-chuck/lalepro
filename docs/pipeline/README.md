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

Зависимостей нет: нужны Python 3.9+ и Node 20+. В новом worktree до стадии 2:

```bash
cp progress.example.json progress.json   # test_engine читает его из корня; файл не коммитится
```

Общего изменяемого состояния у задач нет: тесты не ходят в сеть и в Supabase.

**Полный набор проверок** (его же гоняет `gate2.mjs`; из корня):

```bash
python -m unittest test_engine test_agent_bridge
python -m unittest supabase/test_v041_fixture.py supabase/test_v043_agent.py
python -m unittest supabase/test_v044d_backup.py   # не на Windows: нужны права на симлинки
node test_agent_voice.js
node supabase/test_v042_web.js
node supabase/test_v044c_recovery.js
node --test supabase/test_v044c1_shell.js supabase/test_v044c_app_mock.js sites/reader-v044b3/reader.test.mjs sites/pilot-v044b2/test.mjs sites/identity-probe-v044b31/test.mjs
python -m unittest tests/<задача>/test_*.py       # приёмочные тесты задач, если есть
node --test tests/<задача>/*.test.mjs
```

Не входят: worker-тесты в sites/ (сначала `build.sh`) и SQL-тесты supabase/ (нужна база).

## Heldout после реализации

Пока нет.

## Уроки эпиков

Пока нет.
