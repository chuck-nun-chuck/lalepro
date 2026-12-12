## Проект: lalepro

- Чек-листы: docs/pipeline/checklists/general.md. В rule_ref допустимы AC-*, GEN-*.
- Соглашения проекта (шаг 4): GEN-03…GEN-08 — копии движка согласованы, замороженные релизы не тронуты, реальных данных и секретов нет, зависимости не появились без спецификации.
- Чекеры (шаг 5): нет.
- Команды проверки: `python -m unittest <test_модуль | tests/… | supabase/….py>`, `node test_agent_voice.js`, `node supabase/test_*.js`, `node --test <пути в tests/, supabase/, sites/>` — из корня.
