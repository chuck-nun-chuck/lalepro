# LaLePro — Language Learning MVP 1.0

Персональная система изучения иностранных языков на основе тематических карточек, самооценки и интервального повторения. Начальная база: испанский A1, Испания, кафе и рестораны (50 карточек).

## Быстрый старт

Требуется Python 3.9+ (стандартная библиотека; доступная база часовых поясов IANA).

```bash
python -c "import engine; engine.write_new('progress.json', engine.read('progress.example.json'), ['progress.example.json'])"
python engine.py plan
python -m unittest -v test_engine
```

Для применения результатов занятия создайте JSON с `session_id`, `date`, `base_revision`, `events` (каждое событие: `card_id`, `direction`, `rating`, `pass`). Допустимые оценки: `unknown`, `hard`, `known`. Направления: `es-ru`, `ru-es`. Затем:

```bash
python engine.py apply session.json --out progress_candidate.json
```

Проверьте кандидат и ревизию, сделайте резервную копию текущего журнала перед заменой. Движок создаёт только новый файл-кандидат; существующие файлы и ссылки отклоняются. Команда инициализации предназначена только для нового пустого локального профиля. Подробные правила — в `methodology.md`, инструкции преподавателя — в `dot_instructions.md`.

## Хранение

Репозиторий хранит код, документацию и стартовый учебный материал. Реальный `progress.json` и резервные копии остаются в Библиотеке ChatGPT; автоматической синхронизации с GitHub нет. Веб-приложение LaLePro Web 0.2 размещается на GitHub Pages; см. [WEB.md](WEB.md).

## Agent Integration 0.3

[Протокол для ChatGPT и Dot](agent_integration.md), `agent_bridge.py` (подготовка плана и проверка результатов через эталонный движок), `test_agent_bridge.py` (10 тестов на пустом шаблоне). Модуль не пишет в общий прогресс: проверка ревизии, резервное копирование и сохранение выполняются агентом отдельно. Интерфейс в чате адаптированный, не встроенная страница GitHub Pages.

```bash
python -m unittest -v test_agent_bridge
```

## Direct Voice 0.3.1

[Протокол прямого озвучивания](agent_voice_v031.md). `agent_voice.js` — локальный синтез речи для интерфейса агента без новых сообщений; `node test_agent_voice.js` — тесты с имитацией API. Воспроизведение в экспериментальной карточке подтверждено пользователем на iPhone; полный цикл многокарточного занятия и Dot требуют проверки.

## Shared Storage — DEV 0.4.4a

[Database v0.4.1](supabase/README-v041.md) · [Web Sync v0.4.2](supabase/README-v042.md) · [Consolidation and v0.4.3 acceptance](supabase/README-v044a.md) · [Secure Agent Access proposal](supabase/SECURE-AGENT-v044b.md).

The two-way browser / ChatGPT DEV test passed (3 sessions, 17 synthetic ratings, revision 3; Direct Voice confirmed by the user). `agent_supabase.py` is a DEV-only administrative simulation, not production user authentication. Real progress has not been migrated. Run `python -m unittest discover -s supabase -p test_v043_agent.py -v` to reproduce the adapter regression without network access.
