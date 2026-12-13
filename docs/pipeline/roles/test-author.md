## Проект: lalepro

**Как пишут тесты в проекте:** test_engine.py, test_teacher_report.py (unittest, синтетический архив и реальный движок), test_agent_bridge.py; supabase/test_v044c_app_mock.js (node:test, код страницы в `vm` с подменёнными DOM, IndexedDB и Data API); supabase/functions/lalepro-al2-auth/auth.test.mjs (node:test, проверка токенов без сети); google-bridge/google-transport.test.mjs (подменённый транспорт).

**Куда писать:** tests/<задача>/:
- Python: `test_<тема>.py` на unittest. Модули корня (`engine`, `teacher_report`…) импортируй напрямую: команда запускается из корня. Файлы читай от корня: `Path(__file__).resolve().parents[2]`.
- JS: `<тема>.test.mjs` на node:test и node:assert/strict. Без сети: внешние API (Supabase, Google, OAuth) подменяй.
- Не читай progress.json из корня: в каждом worktree это копия шаблона. Прогресс строй в тесте или из progress.example.json.

**Команды** (через test-runner, из корня):
- `python -m unittest tests/<задача>/test_<тема>.py`
- `node --test tests/<задача>/<тема>.test.mjs`

**Частые ошибки проекта:**
- дата «сегодня» зависит от Europe/Madrid: передавай дату явно, как test_engine (`plan(c, s, p, '2026-12-08', …)`);
- имя Python-файла — только `test_` и буквы, цифры, подчёркивания: иначе unittest его не найдёт;
- принятый каталог проверяется по SHA-256: не копируй и не переформатируй его в фикстуры, читай файл как есть.
