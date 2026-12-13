## Проект: lalepro

Карточки с интервальным повторением (испанский A1–A2). Python 3.9+ на stdlib (бэкапам — `cryptography` из supabase/requirements-v044e2.txt), ванильный JS без сборщиков и npm-пакетов, Supabase (SQL и Edge Functions в supabase/).

- Читай: README.md, methodology.md, итоги этапов в qa/ по теме задачи; чек-листы docs/pipeline/checklists/general.md.
- Устройство кода: `engine.py` — эталон правил занятия; его JS-копии — personal/web/engine.js, docs/engine.js, docs/dev-sync/engine.js (GEN-05). Личное приложение — personal/learning/ поверх personal/web/, каталог — content/accepted/f4-v2/. Отчёт учителя — `teacher_report.py`, история и бэкап — `learning_history_backup.py`, `learning_backup.py`. docs/ — старое веб-приложение на GitHub Pages, а не документация. Замороженные релизы — GEN-06.
- Тесты, которые ты не меняешь: tests/**, test_*.py и test_*.js в корне, supabase/test_*, supabase/personal/test_*, *_test.sql, *.test.mjs, qa/**/*.mjs|py|sql, supabase/v041_fixture.json.
- Документы: Markdown в корне, supabase/, sites/, qa/, content/ и README модулей.
- Приёмочные тесты задачи: `python -m unittest tests/<задача>/test_<тема>.py`, `node --test tests/<задача>/<тема>.test.mjs`.
- Полный набор проверок: `gate2()` в scripts/pipeline/project.mjs; в корне нужен progress.json — копия progress.example.json.
- Линтера и форматтера в проекте нет: держи стиль соседнего кода.
