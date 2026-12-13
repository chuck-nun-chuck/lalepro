## Проект: lalepro

- Чек-листы: docs/pipeline/checklists/general.md. В rule_ref допустимы AC-*, GEN-*.
- Соглашения проекта (шаг 4): GEN-03…GEN-08 — копии движка согласованы, замороженные релизы и принятый каталог не тронуты, реальных данных и секретов нет, зависимости не появились без спецификации, даты в Europe/Madrid.
- Чекеры (шаг 5): нет.
- Команды проверки (из корня): `python -m unittest <test_модуль | tests/….py | supabase/….py>`, `python -m unittest discover -s supabase[/personal] -p <шаблон>`, `node test_agent_voice.js`, `node supabase/test_*.js`, `node --test <пути в tests/, supabase/, sites/, google-bridge/, oauth-consent-dev/, qa/>`.
