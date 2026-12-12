## Проект: lalepro

LaLePro — личное изучение языков по карточкам с интервальным повторением, сейчас испанский A1 для русскоговорящего. Пользователь пока один (владелец). Занятия идут в веб-приложении (PWA на GitHub Pages) и через ИИ-агента ChatGPT/Dot. Стек: Python 3.9+ без зависимостей (эталонный движок `engine.py`), ванильный JS (docs/), Supabase как DEV-хранилище, Cloudflare-воркеры для пилотов в sites/.

- Читай: README.md, methodology.md (методика и контракт результатов), agent_integration.md, WEB.md, README в supabase/ по нужной версии; чек-листы docs/pipeline/checklists/.
- Образцы документов эпика: docs/specs/… (когда появятся).
- Данные пользователя: реальный progress.json в репозиторий не попадает и в задачах не используется; в тестах и примерах — только синтетические данные (progress.example.json, supabase/v041_fixture.json).
