# Карта покрытия крафта PoE 2

[Практический гайд](guide.md) · [Указатель карточек](catalog.md) · [Машиночитаемая карта](coverage.json)

**Срез: 11 декабря 2026 года. Целевой патч: 1.0.0; переходные и исторические правила 0.5 сохранены с оговорками.**

Карта учитывает **191 карточку семи канонических разделов**: каждая включена ровно в одно семейство. Источники представлены **230 записями, соответствующими 218 уникальным URL**. Это счёт материалов исследования, а не число независимых подтверждений.

Статусы самих карточек: **156 documented, 20 transition, 9 legacy, 6 unresolved**. `documented` означает найденное описание правила. Энциклопедия не подтверждает выполнение операций на сервере, совместимость с установленным PoB/MCP или статус **LIVE** и не обещает универсальные вероятности.

## Как читать статус семейства

| Статус | Значение |
|---|---|
| covered | Заявленная область представлена карточками; специальные ограничения и неизвестные величины сохраняются. |
| partial | Описана часть семейства; переход версии или неполная матрица явно ограничивает охват. |
| legacy | Семейство учитывается для распознавания исторических правил; доступность старого экземпляра проверяется по карточке. |
| unresolved | Существенный контракт или противоречие пока не разрешены. |

Статус семейства описывает **полноту исследования**, а не заменяет `applicability` отдельных карточек. Полные списки `card_ids` находятся в [coverage.json](coverage.json); таблица даёт точку входа в каждое семейство.

## Семейства и карточки

| Семейство | Покрытие | Карточек | Точка входа |
|---|---|---:|---|
| Состояние предмета, аффиксы и ограничения уровня | covered | 6 | [basic.item-state](cards/basic.item-state.json) |
| Обычная валюта изменения предмета | partial | 10 | [currency.scroll-of-wisdom](cards/currency.scroll-of-wisdom.json) |
| Greater и Perfect версии основной валюты | covered | 10 | [currency.greater-orb-of-transmutation](cards/currency.greater-orb-of-transmutation.json) |
| Обычное качество и Vaal Infusers | partial | 6 | [basic.quality](cards/basic.quality.json) |
| Corrupted и базовый Vaal Orb | covered | 2 | [basic.corrupted-items](cards/basic.corrupted-items.json) |
| Выбор ступени, повышение и замена Essence | covered | 3 | [essence.workflow](cards/essence.workflow.json) |
| 19 базовых семейств Essence | partial | 19 | [essence.family.body](cards/essence.family.body.json) |
| 19 Perfect Essence | partial | 19 | [essence.perfect.body](cards/essence.perfect.body.json) |
| Шесть особых Essence | partial | 6 | [essence.special.hysteria](cards/essence.special.hysteria.json) |
| Omens управления операциями и смежные действия | covered | 18 | [omen.activation](cards/omen.activation.json) |
| Исторические Omens | legacy | 5 | [omen.legacy.alchemy](cards/omen.legacy.alchemy.json) |
| Sanctification: триггер и состояние предмета | covered | 2 | [omen.sanctification](cards/omen.sanctification.json) |
| Putrefaction и конфликт пределов Desecrated | unresolved | 1 | [omen.putrefaction](cards/omen.putrefaction.json) |
| Desecration, кости, раскрытие и повторные попытки | covered | 11 | [abyss.desecration](cards/abyss.desecration.json) |
| Историческая Desecration Waystone | legacy | 1 | [abyss.bones.vertebrae](cards/abyss.bones.vertebrae.json) |
| Forgemaster’s Bench и подтверждённые рецепты | partial | 4 | [bench.forgemaster](cards/bench.forgemaster.json) |
| Genesis Tree и Grasping Mail | partial | 2 | [system.genesis-tree](cards/system.genesis-tree.json) |
| Ancient Wombgift: граница PoE 1 / PoE 2 | unresolved | 1 | [system.ancient-wombgift-boundary](cards/system.ancient-wombgift-boundary.json) |
| Runic Remnants, Verisium и Runeforging | partial | 3 | [system.runic-remnants](cards/system.runic-remnants.json) |
| Recombinator и Omen of Recombination | legacy | 2 | [system.recombinator-status](cards/system.recombinator-status.json) |
| Rog / Expedition vendor crafting | unresolved | 1 | [system.rog-crafting](cards/system.rog-crafting.json) |
| Fracturing Orb и закреплённые модификаторы | partial | 1 | [special.fracturing-orb](cards/special.fracturing-orb.json) |
| Mirror of Kalandra и Hinekora’s Lock | covered | 2 | [special.mirror-of-kalandra](cards/special.mirror-of-kalandra.json) |
| Splitting: неподтверждённый маршрут PoE 2 | unresolved | 1 | [special.splitting-boundary](cards/special.splitting-boundary.json) |
| Conquerors: Reforging, Forgemarks и Bloodmarks | partial | 4 | [system.conquerors-reforging](cards/system.conquerors-reforging.json) |
| Храм Ваал и специальные преобразования | partial | 8 | [system.vaal-temple-map](cards/system.vaal-temple-map.json) |
| Alloys: общая операция и 13 разновидностей | covered | 14 | [alloy.operation](cards/alloy.operation.json) |
| Flux и смена сопротивлений | partial | 1 | [flux.conversion](cards/flux.conversion.json) |
| Гнёзда, Augments, Socket-bound, Bonded и извлечение | partial | 6 | [socket.augments](cards/socket.augments.json) |
| Качество Jewellery/Jewels и семейства Catalysts | covered | 3 | [catalyst.jewellery](cards/catalyst.jewellery.json) |
| Instilling и Liquid Emotions для амулетов и Jewels | partial | 3 | [liquid.instill-amulet](cards/liquid.instill-amulet.json) |
| Исторический Instilling Waystone | legacy | 1 | [liquid.waystone-legacy](cards/liquid.waystone-legacy.json) |
| Создание, уровень, поддержки, качество и Reshaping камней | covered | 4 | [gem.cutting-level](cards/gem.cutting-level.json) |
| Маршрутизация семейств Jewels | partial | 1 | [class.jewels](cards/class.jewels.json) |
| Flasks и Charms | partial | 1 | [class.flasks-charms](cards/class.flasks-charms.json) |
| Подготовка Waystones | partial | 1 | [class.waystones](cards/class.waystones.json) |
| Tablets и разрешения Атласа | partial | 1 | [class.tablets](cards/class.tablets.json) |
| Relics и границы крафта реликвий | unresolved | 1 | [class.relics](cards/class.relics.json) |
| Salvage и возврат материалов | partial | 1 | [resource.salvage](cards/resource.salvage.json) |
| Disenchant и исторические правила обмена | partial | 1 | [resource.disenchant](cards/resource.disenchant.json) |
| Методика рецептов, источников и вероятностей | covered | 4 | [method.recipe](cards/method.recipe.json) |

## Существенные границы полноты

- **Остальная часть набора Conquerors.** По авторской проверке подробно разобраны 6 из 19 материалов. Нужны текущие описания остальных операций, расход, получение и ограничения; число карточек не означает полноту набора. Связанные карточки: [system.conquerors-material-gaps](cards/system.conquerors-material-gaps.json), [system.conquerors-reforging](cards/system.conquerors-reforging.json).
- **Матрица валютного крафта Relics.** Нужны актуальные условия, допустимые валюты, результаты и исключения по базам и редкости. Обзорная карточка не подтверждает эту матрицу. Связанные карточки: [class.relics](cards/class.relics.json).
- **Полная таблица Salvage 1.0.** Не подтверждены все входные классы, выходы, округления, фрагменты и исключения. Частный возврат ресурсов не обобщается. Связанные карточки: [resource.salvage](cards/resource.salvage.json).
- **Действующий контракт Rog / Expedition vendor crafting.** Словарь операций опубликован; текущие доступность NPC, предложения, стоимость и полная матрица баз 1.0 не установлены. Это пробел проверки, а не утверждение об отсутствии механики; рецепты PoE 1 не переносятся. Связанные карточки: [system.rog-crafting](cards/system.rog-crafting.json).
- **Действующая матрица Disenchant.** Историческое первичное подтверждение отдельного обмена имеется. Полные актуальные входы, выходы и исключения 1.0 не установлены; старая величина не назначается любому предмету. Связанные карточки: [resource.disenchant](cards/resource.disenchant.json).
- **Обмен экипировки 3:1.** Для 1.0 не подтверждён полный контракт допустимых входов и сохранения свойств общего рецепта экипировки. Отдельные описанные рецепты не заполняют этот пробел. Связанные карточки: [bench.forgemaster](cards/bench.forgemaster.json).
- **Доступ к Runic/Verisium и миграция рецептов.** Нужны актуальные условия получения ресурсов и доступности всех рецептов 1.0. Историческое описание 0.5 и упоминание системы в 1.0 не заменяют эти условия. Связанные карточки: [system.runic-remnants](cards/system.runic-remnants.json), [system.runeforging-armour](cards/system.runeforging-armour.json), [system.runeforging-unique](cards/system.runeforging-unique.json).
- **Полная матрица Temple 1.0.** Индивидуальные валюты описаны, но полные ограничения комнат, доступ, стоимости и сочетания специальных состояний не установлены. Связанные карточки: [system.vaal-temple-map](cards/system.vaal-temple-map.json).

Дополнительные ограничения находятся в `unknowns` и `version_note` каждой карточки. [Recombinator](cards/system.recombinator-status.json) остаётся историческим отключённым маршрутом без подтверждения восстановления в 1.0; отсутствие новых доказательств не оформлено как рецепт.

## Использование карты

Сначала определить патч, лигу и исходный предмет, затем открыть карточки выбранного семейства вместе с условиями и источниками. Для `partial` и `unresolved` перед практическим шагом проверить те открытые условия, от которых он зависит. Для последовательности операций использовать [контракт рецепта](cards/method.recipe.json), для чисел — [требования к вероятностям](cards/method.probability.json).

Карта организует текущие карточки и фиксирует пробелы. Новых игровых правил или результатов расчёта она не добавляет.
