## Проект: lalepro

**Как пишут тесты в проекте:** test_engine.py и test_agent_bridge.py (unittest, импорт модулей из корня, данные — cards.json, settings.json, progress.example.json); supabase/test_v044c_app_mock.js (node:test, код страницы в `vm` с подменёнными DOM, IndexedDB и Data API); sites/reader-v044b3/reader.test.mjs (node:test, ESM).

**Куда писать:** tests/<задача>/:
- Python: `test_<тема>.py` на unittest, только stdlib. Модули корня (`engine`, `agent_bridge`) импортируй напрямую: команда запускается из корня. Файлы читай от корня: `Path(__file__).resolve().parents[2]`.
- JS: `<тема>.test.mjs` на node:test и node:assert/strict.
- Не читай progress.json из корня: в каждом worktree это копия шаблона. Состояние прогресса строй в тесте или из progress.example.json.

**Команды** (через test-runner, из корня):
- `python -m unittest tests/<задача>/test_<тема>.py`
- `node --test tests/<задача>/<тема>.test.mjs`

**Частые ошибки проекта:**
- дата «сегодня» зависит от часового пояса settings.json: передавай дату явно, как test_engine (`plan(c, s, p, '2026-12-08', …)`);
- имя Python-файла — только `test_` и буквы, цифры, подчёркивания: иначе unittest его не найдёт.
