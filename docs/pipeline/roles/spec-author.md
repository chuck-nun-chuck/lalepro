## Проект: lalepro

Карточки с интервальным повторением (испанский A1–A2). Эталонный движок — `engine.py` (Python, только stdlib): `plan` строит занятие, `apply` применяет результаты и повышает ревизию. Личное приложение — personal/learning/ (сборка `node personal/learning/build.mjs <папка> --personal`), его движок и ядро — personal/web/. Каталог — content/accepted/f4-v2/. Отчёт учителя — `teacher_report.py` поверх `learning_history_backup.py`. Хранилище и доступы — supabase/ (SQL, Edge Functions в supabase/functions/).

- Читай: README.md, methodology.md (правила занятия, интервалы, контракт передачи результатов), qa/ — итоги этапов по теме задачи; для хранилища — README нужной версии в supabase/.
- Чек-листы docs/pipeline/checklists/: general, spec, tests.
- Наблюдаемые результаты, характерные для проекта: план занятия (`python engine.py plan`), кандидат прогресса (`apply --out`), ревизия и журнал оценок, отчёт `teacher_report.py`, ответ Edge Function или MCP-инструмента, запрос к Supabase Data API, поведение страницы приложения.
- Время и даты — в Europe/Madrid: в AC указывай конкретную дату, а не «сегодня».
