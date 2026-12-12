## Проект: lalepro

Карточки с интервальным повторением (испанский A1). Эталонный движок — `engine.py` (Python, только stdlib): `plan` строит занятие, `apply` применяет результаты и повышает ревизию progress.json. JS-копии движка живут в docs/ (engine.js), docs/dev-sync/ и docs/rc-e3/. Агентский мост — `agent_bridge.py`, голос — `agent_voice.js`, хранилище — supabase/.

- Читай: README.md, methodology.md (правила занятия, интервалы, контракт передачи результатов), agent_integration.md, WEB.md; для хранилища — README нужной версии в supabase/.
- Чек-листы docs/pipeline/checklists/: general, spec, tests.
- Наблюдаемые результаты, характерные для проекта: план занятия (`python engine.py plan`), кандидат progress (`apply --out`), ревизия и review_log, ответ агентского моста, запрос к Supabase Data API, поведение страницы PWA.
- Время и даты — в часовом поясе из settings.json (Europe/Madrid): в AC указывай конкретную дату, а не «сегодня».
