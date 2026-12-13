# PoB Lab — лаборатория билдов Path of Exile

PoB Lab помогает сравнивать билды через приватный плагин ChatGPT и настоящий движок Path of Building. Расчёты выполняются на изолированных копиях. Исходные XML в Builds остаются без изменений.

## Быстрый выбор

- **Обновить PoB 1 или 2** — [короткое руководство](docs/POB_QUICK_UPDATE.md) и [меню Windows](scripts/pob-update/PoB-Update.cmd) в локальной копии рядом с quick-update.mjs. Штатное обновление приложения и переключение расчётов в MCP выполняются отдельно.
- **Разрабатывать или технически сопровождать PoB-Lab** — откройте [обязательный инженерный манифест](docs/EXCESS_WORK_MANIFEST.md). Он не ограничивает исследование, проектирование и оптимизацию игровых билдов.
- **Настроить агента** — [правила](AGENTS.md), [текст для ChatGPT](docs/CHATGPT_PROJECT_INSTRUCTIONS.md) и навыки [обновления](.agents/skills/pob-update/SKILL.md), [разработки](.agents/skills/pob-lab-development/SKILL.md) и [ревью](.agents/skills/pob-lab-review/SKILL.md).

## С чего начать

1. Откройте [текущее состояние ветки](DEVELOPMENT_STATE.md). Сверьте установленную версию, доступные инструменты и незавершённые проверки с фактическим ответом MCP и журналом запуска.
2. Для сохранённого билда PoE 1 выберите файл из списка и выполните анализ. Импорт XML или кода экспорта и симуляция изменений включаются раздельно. [Контракты операций](docs/TOOL_CONTRACTS.md) описывают границы каждого режима.
3. Для PoE 2 используйте импорт с `game=poe2`. Для [Duelist и Knight](docs/POE2_MIGRATION_1_0.md#duelist-and-knight-on-76a451c) укажите отдельный профиль. Проверьте доступность выбранного действия в каталоге плагина. [Задача #44](https://github.com/telldrasilo/PoB-Lab/issues/44) и [технические критерии](docs/POE2_RESEARCH_ROADMAP.md) сохраняют границы подтверждённых возможностей.

## Разработка и эксплуатация

- [Правила разработки](AGENTS.md) и [рабочий процесс](docs/REPOSITORY_WORKFLOW.md) определяют полномочия и порядок интеграции.
- [Продуктовая дорожная карта](docs/PRODUCT_ROADMAP.md) определяет приоритеты. [Критерии PoE 1](docs/AUTONOMOUS_ROADMAP_330.md) ведут к требованиям по каждому этапу.
- [Архитектура](docs/ARCHITECTURE.md), [закреплённые версии](docs/UPSTREAM_LOCK.json), [безопасность](docs/SECURITY.md) и [проверка вариантов](docs/SAFE_EXPORT_330.md) описывают работу с данными.
- [Управляемый запуск](docs/MCP_MANAGED_LIFECYCLE.md) работает через привычный ярлык **PoB Lab → 1 Start MCP**. Для расчётов PoE 2 нужна существующая Ubuntu. Локальный CI для запуска не требуется. Для интеграции используйте [GitHub Actions](docs/CI_INFRASTRUCTURE.md).

[Историческая инструкция](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/README.md) сохраняет исходные шаги установки Windows, ручного запуска туннеля, сравнения с GUI и экспериментов. Для текущей работы используйте документы выше.

[ianderse/pob-mcp](https://github.com/ianderse/pob-mcp) (GPL-3.0) и [Path of Building Community Fork](https://github.com/PathOfBuildingCommunity/PathOfBuilding) остаются отдельными зависимостями.

## Лицензия

Исходный код PoB-Lab — [GNU GPL v3 (GPL-3.0-only)](LICENSE). Лицензии и авторство зависимостей: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Открытая лицензия исходников не открывает локальный MCP, пользовательские билды, токены или туннель.
