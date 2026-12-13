<a name="pob-lab--лаборатория-билдов-path-of-exile"></a>

# PoB Lab — единая лаборатория Path of Exile

PoB-Lab помогает принимать игровые и технические решения по PoE 1 и PoE 2 через существующий приватный плагин ChatGPT, настоящий Path of Building и накопленные знания проекта. Расчётные эксперименты выполняются на изолированных копиях; исходные XML в Builds не изменяются.

<a name="быстрый-выбор"></a>

## С чего начать

Откройте проект PoB в ChatGPT и сформулируйте задачу. Для локального запуска и диагностики используйте [управляемый запуск MCP](docs/MCP_MANAGED_LIFECYCLE.md). Для анализа сохранённого билда укажите игру и билд либо передайте совместимый код/XML. Правила выбора игры и профиля описаны в контрактах: [PoE 1](docs/TOOL_CONTRACTS.md) · [PoE 2](docs/POE2_IMPORT_INTEGRATION.md). Конкретные доступные операции определяются установленным каталогом.

| Задача | Куда обратиться |
| --- | --- |
| Анализ, сравнение, оптимизация и сохранение билдов | [Контракты инструментов](docs/TOOL_CONTRACTS.md), [эксперименты PoE 2](docs/POE2_BUILD_EXPERIMENTS.md), [публикация черновиков](docs/BUILD_DRAFT_PUBLICATION.md) |
| Проектирование и Theorycrafting | [Методология PoE 2](docs/POE2_RESEARCH_ROADMAP.md#рабочее-руководство-как-собрать-билд-poe-2-с-нуля), [индекс техник и ссылки на энциклопедию](research/poe2/technique-corpus.md), [исследования #54](https://github.com/telldrasilo/PoB-Lab/issues/54) |
| Крафт и игровые данные | Применимые навыки и справочники плагина (для PoE 2 — `poe2-crafting`); [требования Craft Lab](docs/CRAFT_LAB_ROADMAP.md) |
| Предметы, ресурсы, рынок и прогрессия | [Продуктовая дорожная карта](docs/PRODUCT_ROADMAP.md), [Stash Lab](docs/STASH_IMPORT.md), связанные Issues; наличие полной функции проверяется отдельно |
| Обновление PoB 1/2 или лаборатории | [Короткое руководство](docs/POB_QUICK_UPDATE.md), [навык обновления](.agents/skills/pob-update/SKILL.md), [меню Windows](scripts/pob-update/PoB-Update.cmd) рядом с quick-update.mjs |
| Разработка, ревью и эксплуатация | [AGENTS](AGENTS.md), [инженерный манифест](docs/EXCESS_WORK_MANIFEST.md), [workflow](docs/REPOSITORY_WORKFLOW.md), [проверки](docs/CI_INFRASTRUCTURE.md), [навык разработки](.agents/skills/pob-lab-development/SKILL.md) и [ревью](.agents/skills/pob-lab-review/SKILL.md) |
| Настройка нового чата | [Инструкция проекта ChatGPT](docs/CHATGPT_PROJECT_INSTRUCTIONS.md) |

Таблица описывает направления проекта, а не утверждает, что все запланированные возможности уже доступны в MCP. Игровые исследования не ограничиваются инженерным манифестом.

<a name="разработка-и-эксплуатация"></a>

## Где узнать актуальное состояние

[Передача текущего контекста](DEVELOPMENT_STATE.md) ведёт к незавершённым задачам и доказательствам. Актуальные исходники, PR и проверки находятся в GitHub; реально установленная версия, профиль и каталог — в ответах MCP и локальной приёмке. Успешный расчёт подтверждается фактическим вызовом, а не только статусом готовности. Не смешивайте планы, исходники, установку и LIVE.

[Архитектура](docs/ARCHITECTURE.md), [закреплённые версии PoE 1](docs/UPSTREAM_LOCK.json), [основной профиль PoE 2](research/poe2/primary-profile.mjs), [безопасность](docs/SECURITY.md) и [проверка вариантов](docs/SAFE_EXPORT_330.md) описывают технические границы. Критерии сохраняются в [индексе PoE 1](docs/AUTONOMOUS_ROADMAP_330.md) и [индексе PoE 2](docs/POE2_RESEARCH_ROADMAP.md).

[Историческая инструкция](https://github.com/telldrasilo/PoB-Lab/blob/f8d8a9f4153956e603330dcc4c5efa21abe2c6d8/README.md) сохраняет первоначальную установку, ручной запуск туннеля, сравнение с GUI и эксперименты. Не используйте её как текущий операторский маршрут.

[ianderse/pob-mcp](https://github.com/ianderse/pob-mcp) (GPL-3.0) и [Path of Building Community Fork](https://github.com/PathOfBuildingCommunity/PathOfBuilding) остаются отдельными зависимостями.

## Лицензия

Исходный код PoB-Lab — [GNU GPL v3 (GPL-3.0-only)](LICENSE). Лицензии и авторство зависимостей: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Открытая лицензия исходников не открывает локальный MCP, пользовательские билды, токены или туннель.
