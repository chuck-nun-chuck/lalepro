# LaLePro — Language Learning MVP 1.0

Персональная система изучения иностранных языков на основе тематических карточек, самооценки и интервального повторения. Начальная база: испанский A1, Испания, кафе и рестораны (50 карточек).

## Быстрый старт

Требуется Python 3.9+ (стандартная библиотека; доступная база часовых поясов IANA).

```bash
cp progress.example.json progress.json
python engine.py plan
python -m unittest -v test_engine
```

Для применения результатов занятия создайте JSON с `session_id`, `date`, `base_revision`, `events` (каждое событие: `card_id`, `direction`, `rating`, `pass`). Допустимые оценки: `unknown`, `hard`, `known`. Направления: `es-ru`, `ru-es`. Затем:

```bash
python engine.py apply session.json --out progress_candidate.json
```

Проверьте кандидат и ревизию, сделайте резервную копию текущего журнала перед заменой. Движок не перезаписывает исходные файлы. Подробные правила — в `methodology.md`, инструкции преподавателя — в `dot_instructions.md`.

## Хранение

Репозиторий хранит код, документацию и стартовый учебный материал. Реальный `progress.json` и резервные копии остаются в Библиотеке ChatGPT; автоматической синхронизации с GitHub нет. Веб-приложение LaLePro Web 0.2 размещается на GitHub Pages; см. [WEB.md](WEB.md).

## Agent Integration 0.3

[Протокол для ChatGPT и Dot](agent_integration.md), `agent_bridge.py` (подготовка плана и проверка результатов через эталонный движок), `test_agent_bridge.py` (10 тестов на пустом шаблоне). Модуль не пишет в общий прогресс: проверка ревизии, резервное копирование и сохранение выполняются агентом отдельно. Интерфейс в чате адаптированный, не встроенная страница GitHub Pages.

```bash
python -m unittest -v test_agent_bridge
```
