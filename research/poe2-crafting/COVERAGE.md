# Карта покрытия крафта PoE 2

[Практический гайд](GUIDE.md) · [Указатель карточек](INDEX.md) · [Машиночитаемая карта](coverage.json)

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
| Состояние предмета, аффиксы и ограничения уровня | covered | 6 | [basic.item-state](chapters/01-basics-currency.md#basicitem-state) |
| Обычная валюта изменения предмета | partial | 10 | [currency.scroll-of-wisdom](chapters/01-basics-currency.md#currencyscroll-of-wisdom) |
| Greater и Perfect версии основной валюты | covered | 10 | [currency.greater-orb-of-transmutation](chapters/01-basics-currency.md#currencygreater-orb-of-transmutation) |
| Обычное качество и Vaal Infusers | partial | 6 | [basic.quality](chapters/01-basics-currency.md#basicquality) |
| Corrupted и базовый Vaal Orb | covered | 2 | [basic.corrupted-items](chapters/01-basics-currency.md#basiccorrupted-items) |
| Выбор ступени, повышение и замена Essence | covered | 3 | [essence.workflow](chapters/02-essence-omens-abyss.md#essenceworkflow) |
| 19 базовых семейств Essence | partial | 19 | [essence.family.body](chapters/02-essence-omens-abyss.md#essencefamilybody) |
| 19 Perfect Essence | partial | 19 | [essence.perfect.body](chapters/02-essence-omens-abyss.md#essenceperfectbody) |
| Шесть особых Essence | partial | 6 | [essence.special.hysteria](chapters/02-essence-omens-abyss.md#essencespecialhysteria) |
| Omens управления операциями и смежные действия | covered | 18 | [omen.activation](chapters/02-essence-omens-abyss.md#omenactivation) |
| Исторические Omens | legacy | 5 | [omen.legacy.alchemy](chapters/02-essence-omens-abyss.md#omenlegacyalchemy) |
| Sanctification: триггер и состояние предмета | covered | 2 | [omen.sanctification](chapters/02-essence-omens-abyss.md#omensanctification) |
| Putrefaction и конфликт пределов Desecrated | unresolved | 1 | [omen.putrefaction](chapters/02-essence-omens-abyss.md#omenputrefaction) |
| Desecration, кости, раскрытие и повторные попытки | covered | 11 | [abyss.desecration](chapters/02-essence-omens-abyss.md#abyssdesecration) |
| Историческая Desecration Waystone | legacy | 1 | [abyss.bones.vertebrae](chapters/02-essence-omens-abyss.md#abyssbonesvertebrae) |
| Forgemaster’s Bench и подтверждённые рецепты | partial | 4 | [bench.forgemaster](chapters/03-bench-league-systems.md#benchforgemaster) |
| Genesis Tree и Grasping Mail | partial | 2 | [system.genesis-tree](chapters/03-bench-league-systems.md#systemgenesis-tree) |
| Ancient Wombgift: граница PoE 1 / PoE 2 | unresolved | 1 | [system.ancient-wombgift-boundary](chapters/03-bench-league-systems.md#systemancient-wombgift-boundary) |
| Runic Remnants, Verisium и Runeforging | partial | 3 | [system.runic-remnants](chapters/03-bench-league-systems.md#systemrunic-remnants) |
| Recombinator и Omen of Recombination | legacy | 2 | [system.recombinator-status](chapters/03-bench-league-systems.md#systemrecombinator-status) |
| Rog / Expedition vendor crafting | unresolved | 1 | [system.rog-crafting](chapters/03-bench-league-systems.md#systemrog-crafting) |
| Fracturing Orb и закреплённые модификаторы | partial | 1 | [special.fracturing-orb](chapters/03-bench-league-systems.md#specialfracturing-orb) |
| Mirror of Kalandra и Hinekora’s Lock | covered | 2 | [special.mirror-of-kalandra](chapters/03-bench-league-systems.md#specialmirror-of-kalandra) |
| Splitting: неподтверждённый маршрут PoE 2 | unresolved | 1 | [special.splitting-boundary](chapters/03-bench-league-systems.md#specialsplitting-boundary) |
| Conquerors: Reforging, Forgemarks и Bloodmarks | partial | 4 | [system.conquerors-reforging](chapters/03-bench-league-systems.md#systemconquerors-reforging) |
| Храм Ваал и специальные преобразования | partial | 8 | [system.vaal-temple-map](chapters/03-bench-league-systems.md#systemvaal-temple-map) |
| Alloys: общая операция и 13 разновидностей | covered | 14 | [alloy.operation](chapters/04-alloys-flux.md#alloyoperation) |
| Flux и смена сопротивлений | partial | 1 | [flux.conversion](chapters/04-alloys-flux.md#fluxconversion) |
| Гнёзда, Augments, Socket-bound, Bonded и извлечение | partial | 6 | [socket.augments](chapters/05-augments-catalysts-liquids.md#socketaugments) |
| Качество Jewellery/Jewels и семейства Catalysts | covered | 3 | [catalyst.jewellery](chapters/05-augments-catalysts-liquids.md#catalystjewellery) |
| Instilling и Liquid Emotions для амулетов и Jewels | partial | 3 | [liquid.instill-amulet](chapters/05-augments-catalysts-liquids.md#liquidinstill-amulet) |
| Исторический Instilling Waystone | legacy | 1 | [liquid.waystone-legacy](chapters/05-augments-catalysts-liquids.md#liquidwaystone-legacy) |
| Создание, уровень, поддержки, качество и Reshaping камней | covered | 4 | [gem.cutting-level](chapters/06-gems-item-classes.md#gemcutting-level) |
| Маршрутизация семейств Jewels | partial | 1 | [class.jewels](chapters/06-gems-item-classes.md#classjewels) |
| Flasks и Charms | partial | 1 | [class.flasks-charms](chapters/06-gems-item-classes.md#classflasks-charms) |
| Подготовка Waystones | partial | 1 | [class.waystones](chapters/06-gems-item-classes.md#classwaystones) |
| Tablets и разрешения Атласа | partial | 1 | [class.tablets](chapters/06-gems-item-classes.md#classtablets) |
| Relics и границы крафта реликвий | unresolved | 1 | [class.relics](chapters/06-gems-item-classes.md#classrelics) |
| Salvage и возврат материалов | partial | 1 | [resource.salvage](chapters/06-gems-item-classes.md#resourcesalvage) |
| Disenchant и исторические правила обмена | partial | 1 | [resource.disenchant](chapters/06-gems-item-classes.md#resourcedisenchant) |
| Методика рецептов, источников и вероятностей | covered | 4 | [method.recipe](chapters/07-methodology.md#methodrecipe) |

## Существенные границы полноты

- **Остальная часть набора Conquerors.** По авторской проверке подробно разобраны 6 из 19 материалов. Нужны текущие описания остальных операций, расход, получение и ограничения; число карточек не означает полноту набора. Связанные карточки: [system.conquerors-material-gaps](chapters/03-bench-league-systems.md#systemconquerors-material-gaps), [system.conquerors-reforging](chapters/03-bench-league-systems.md#systemconquerors-reforging).
- **Матрица валютного крафта Relics.** Нужны актуальные условия, допустимые валюты, результаты и исключения по базам и редкости. Обзорная карточка не подтверждает эту матрицу. Связанные карточки: [class.relics](chapters/06-gems-item-classes.md#classrelics).
- **Полная таблица Salvage 1.0.** Не подтверждены все входные классы, выходы, округления, фрагменты и исключения. Частный возврат ресурсов не обобщается. Связанные карточки: [resource.salvage](chapters/06-gems-item-classes.md#resourcesalvage).
- **Действующий контракт Rog / Expedition vendor crafting.** Словарь операций опубликован; текущие доступность NPC, предложения, стоимость и полная матрица баз 1.0 не установлены. Это пробел проверки, а не утверждение об отсутствии механики; рецепты PoE 1 не переносятся. Связанные карточки: [system.rog-crafting](chapters/03-bench-league-systems.md#systemrog-crafting).
- **Действующая матрица Disenchant.** Историческое первичное подтверждение отдельного обмена имеется. Полные актуальные входы, выходы и исключения 1.0 не установлены; старая величина не назначается любому предмету. Связанные карточки: [resource.disenchant](chapters/06-gems-item-classes.md#resourcedisenchant).
- **Обмен экипировки 3:1.** Для 1.0 не подтверждён полный контракт допустимых входов и сохранения свойств общего рецепта экипировки. Отдельные описанные рецепты не заполняют этот пробел. Связанные карточки: [bench.forgemaster](chapters/03-bench-league-systems.md#benchforgemaster).
- **Доступ к Runic/Verisium и миграция рецептов.** Нужны актуальные условия получения ресурсов и доступности всех рецептов 1.0. Историческое описание 0.5 и упоминание системы в 1.0 не заменяют эти условия. Связанные карточки: [system.runic-remnants](chapters/03-bench-league-systems.md#systemrunic-remnants), [system.runeforging-armour](chapters/03-bench-league-systems.md#systemruneforging-armour), [system.runeforging-unique](chapters/03-bench-league-systems.md#systemruneforging-unique).
- **Полная матрица Temple 1.0.** Индивидуальные валюты описаны, но полные ограничения комнат, доступ, стоимости и сочетания специальных состояний не установлены. Связанные карточки: [system.vaal-temple-map](chapters/03-bench-league-systems.md#systemvaal-temple-map).

Дополнительные ограничения находятся в `unknowns` и `version_note` каждой карточки. [Recombinator](chapters/03-bench-league-systems.md#systemrecombinator-status) остаётся историческим отключённым маршрутом без подтверждения восстановления в 1.0; отсутствие новых доказательств не оформлено как рецепт.

## Использование карты

Сначала определить патч, лигу и исходный предмет, затем открыть карточки выбранного семейства вместе с условиями и источниками. Для `partial` и `unresolved` перед практическим шагом проверить те открытые условия, от которых он зависит. Для последовательности операций использовать [контракт рецепта](chapters/07-methodology.md#methodrecipe), для чисел — [требования к вероятностям](chapters/07-methodology.md#methodprobability).

Карта организует текущие карточки и фиксирует пробелы. Новых игровых правил или результатов расчёта она не добавляет.
