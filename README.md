# PoB Lab — лаборатория билдов Path of Exile

PoB Lab помогает сравнивать билды через приватный плагин ChatGPT и настоящий движок Path of Building. Расчёты выполняются на изолированных копиях. Исходные XML в Builds остаются без изменений.

## С чего начать

1. Откройте [текущее состояние ветки](DEVELOPMENT_STATE.md). Сверьте установленную версию, доступные инструменты и незавершённые проверки с фактическим ответом MCP и журналом запуска.
2. Для сохранённого билда PoE 1 выберите файл из списка и выполните анализ. Импорт XML или кода экспорта и симуляция изменений включаются раздельно. [Контракты операций](docs/TOOL_CONTRACTS.md) описывают границы каждого режима.
3. Кандидат импорта PoE 2 разрабатывается в отдельной исследовательской ветке. [Задача PoE 2](https://github.com/telldrasilo/PoB-Lab/issues/44) связывает исследование с результатами проверок. При работе с этой задачей откройте [технические критерии](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/docs/POE2_RESEARCH_ROADMAP.md) и сверьте их с актуальной рабочей веткой.

## Разработка и эксплуатация

- [Правила разработки](AGENTS.md) и [рабочий процесс](docs/REPOSITORY_WORKFLOW.md) определяют полномочия и порядок интеграции.
- [Продуктовая дорожная карта](docs/PRODUCT_ROADMAP.md) определяет приоритеты. [Критерии PoE 1](docs/AUTONOMOUS_ROADMAP_330.md) ведут к требованиям по каждому этапу.
- [Архитектура](docs/ARCHITECTURE.md), [закреплённые версии](docs/UPSTREAM_LOCK.json), [безопасность](docs/SECURITY.md) и [проверка вариантов](docs/SAFE_EXPORT_330.md) описывают работу с данными.
- [Управляемый запуск](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/docs/MCP_MANAGED_LIFECYCLE.md) описывает жизненный цикл установленного MCP. [CI и выбор проверок](docs/CI_INFRASTRUCTURE.md) относятся к тестовой среде.

[Историческая инструкция](https://github.com/telldrasilo/PoB-Lab/blob/f738246a0b2fe454307f94a56d136403dac55e86/README.md) сохраняет исходные шаги установки Windows, ручного запуска туннеля, сравнения с GUI и экспериментов. Для текущей работы используйте документы выше.

[ianderse/pob-mcp](https://github.com/ianderse/pob-mcp) (GPL-3.0) и [Path of Building Community Fork](https://github.com/PathOfBuildingCommunity/PathOfBuilding) остаются отдельными зависимостями.

## Лицензия

Исходный код PoB-Lab — [GNU GPL v3 (GPL-3.0-only)](LICENSE). Лицензии и авторство зависимостей: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Открытая лицензия исходников не открывает локальный MCP, пользовательские билды, токены или туннель.
