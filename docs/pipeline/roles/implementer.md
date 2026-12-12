## Проект: lalepro

Карточки с интервальным повторением (испанский A1). Python 3.9+ только на stdlib, ванильный JS без сборки, Supabase (SQL в supabase/), Cloudflare-воркеры в sites/.

- Читай: README.md, methodology.md, agent_integration.md, WEB.md; чек-листы docs/pipeline/checklists/general.md.
- Устройство кода: `engine.py` — эталон правил занятия; docs/engine.js и docs/dev-sync/engine.js — его JS-копии для страниц (GEN-05). docs/ — веб-приложение на GitHub Pages, а не документация. docs/rc-e3/ и sites/*/ с файлами SHA256SUMS/source.sha256 — замороженные релизы (GEN-06).
- Тесты, которые ты не меняешь: tests/**, test_*.py, test_*.js, supabase/test_*, supabase/*_test.sql, supabase/v041_fixture.json, sites/**/*test.mjs.
- Документы: Markdown в корне (README.md, methodology.md, agent_integration.md, WEB.md…), supabase/*.md, sites/*/*.md.
- Приёмочные тесты задачи: `python -m unittest tests/<задача>/test_<тема>.py`, `node --test tests/<задача>/<тема>.test.mjs`.
- Полный набор проверок: `gate2()` в scripts/pipeline/project.mjs; перед ним в корне нужен progress.json — копия progress.example.json.
- Линтера и форматтера в проекте нет: держи стиль соседнего кода.
