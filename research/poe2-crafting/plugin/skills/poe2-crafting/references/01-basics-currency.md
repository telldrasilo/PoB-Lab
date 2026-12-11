# Основы предмета, обычная валюта, качество и базовая порча

[Каталог](catalog.md) · [Практический гайд](guide.md) · [Границы полноты](coverage.md)

Срез 2026-12-11; 34 карточек. Полные условия и источники находятся в JSON каждой карточки.

| ID | Русское название | English | Поисковые названия | Статус |
|---|---|---|---|---|
| [basic.item-state](cards/basic.item-state.json) | Предмет как исходное состояние крафта | Item state | base item · ilvl · item level · база · состояние предмета | documented |
| [basic.rarity-affixes](cards/basic.rarity-affixes.json) | Редкость, префиксы и суффиксы | Item rarity and affixes | Normal · Magic · Rare · Unique · prefix · suffix · аффикс · префикс · суффикс | documented |
| [basic.modified-affix-limits](cards/basic.modified-affix-limits.json) | Изменённые пределы аффиксов | Changes to Allowed Modifier Count | +1 Suffix Modifier allowed · +1 Prefix Modifier allowed · лимит аффиксов | documented |
| [basic.minimum-modifier-level](cards/basic.minimum-modifier-level.json) | Минимальный уровень нового модификатора | Minimum Modifier Level | minimum mod level · MML · Greater · Perfect · минимальный уровень мода | documented |
| [basic.maximum-item-level](cards/basic.maximum-item-level.json) | Максимальный уровень допустимой базы | Maximum Item Level | maximum ilvl · maximum item level · потолок уровня базы | documented |
| [basic.exceptional-items](cards/basic.exceptional-items.json) | Исключительная база для дальнейшего крафта | Exceptional Item | Exceptional · исключительный предмет · exceptional base | documented |
| [basic.quality](cards/basic.quality.json) | Качество: эффект, обычный предел и предел 1.0 | Quality | quality · качество · maximum quality | transition |
| [basic.corrupted-items](cards/basic.corrupted-items.json) | Порча как ограничение дальнейших операций | Corrupted Items | Corrupted · corruption · порча · осквернённый предмет | documented |
| [currency.scroll-of-wisdom](cards/currency.scroll-of-wisdom.json) | Опознание предмета | Scroll of Wisdom | wisdom · свиток мудрости · опознание | documented |
| [currency.orb-of-transmutation](cards/currency.orb-of-transmutation.json) | Начало магического предмета | Orb of Transmutation | transmute · transmutation · трансмут · сфера превращения | documented |
| [currency.orb-of-augmentation](cards/currency.orb-of-augmentation.json) | Добавление мода магическому предмету | Orb of Augmentation | augment · augmentation · аугмент · сфера усиления | documented |
| [currency.regal-orb](cards/currency.regal-orb.json) | Сохранить магические моды и перейти в Rare | Regal Orb | regal · регал · царственная сфера | documented |
| [currency.orb-of-alchemy](cards/currency.orb-of-alchemy.json) | Получить четыре новых мода через Alchemy | Orb of Alchemy | alchemy · alch · алхимка · сфера алхимии | transition |
| [currency.exalted-orb](cards/currency.exalted-orb.json) | Заполнить свободное место редкого предмета | Exalted Orb | exalt · ex · exalted · экзальт · возвышенная сфера | documented |
| [currency.chaos-orb](cards/currency.chaos-orb.json) | Случайная замена одного мода | Chaos Orb | chaos · c · хаос · сфера хаоса | documented |
| [currency.orb-of-annulment](cards/currency.orb-of-annulment.json) | Освободить позицию случайным удалением | Orb of Annulment | annul · annulment · аннул · сфера отмены | documented |
| [currency.divine-orb](cards/currency.divine-orb.json) | Переброс числовых значений | Divine Orb | divine · div · диван · божественная сфера | documented |
| [currency.orb-of-chance](cards/currency.orb-of-chance.json) | Попытка получить Unique с риском потери базы | Orb of Chance | chance · шанс · сфера удачи | documented |
| [currency.greater-orb-of-transmutation](cards/currency.greater-orb-of-transmutation.json) | Большая версия сферы превращения | Greater Orb of Transmutation | Greater Orb of Transmutation · greater orb of transmutation · greater orb-of-transmutation | documented |
| [currency.perfect-orb-of-transmutation](cards/currency.perfect-orb-of-transmutation.json) | Совершенная версия сферы превращения | Perfect Orb of Transmutation | Perfect Orb of Transmutation · perfect orb of transmutation · perfect orb-of-transmutation | documented |
| [currency.greater-orb-of-augmentation](cards/currency.greater-orb-of-augmentation.json) | Большая версия сферы усиления | Greater Orb of Augmentation | Greater Orb of Augmentation · greater orb of augmentation · greater orb-of-augmentation | documented |
| [currency.perfect-orb-of-augmentation](cards/currency.perfect-orb-of-augmentation.json) | Совершенная версия сферы усиления | Perfect Orb of Augmentation | Perfect Orb of Augmentation · perfect orb of augmentation · perfect orb-of-augmentation | documented |
| [currency.greater-regal-orb](cards/currency.greater-regal-orb.json) | Большая версия царственной сферы | Greater Regal Orb | Greater Regal Orb · greater regal orb · greater regal-orb | documented |
| [currency.perfect-regal-orb](cards/currency.perfect-regal-orb.json) | Совершенная версия царственной сферы | Perfect Regal Orb | Perfect Regal Orb · perfect regal orb · perfect regal-orb | documented |
| [currency.greater-exalted-orb](cards/currency.greater-exalted-orb.json) | Большая версия возвышенной сферы | Greater Exalted Orb | Greater Exalted Orb · greater exalted orb · greater exalted-orb | documented |
| [currency.perfect-exalted-orb](cards/currency.perfect-exalted-orb.json) | Совершенная версия возвышенной сферы | Perfect Exalted Orb | Perfect Exalted Orb · perfect exalted orb · perfect exalted-orb | documented |
| [currency.greater-chaos-orb](cards/currency.greater-chaos-orb.json) | Большая версия сферы хаоса | Greater Chaos Orb | Greater Chaos Orb · greater chaos orb · greater chaos-orb | documented |
| [currency.perfect-chaos-orb](cards/currency.perfect-chaos-orb.json) | Совершенная версия сферы хаоса | Perfect Chaos Orb | Perfect Chaos Orb · perfect chaos orb · perfect chaos-orb | documented |
| [currency.vaal-orb](cards/currency.vaal-orb.json) | Порча предмета через Vaal Orb | Vaal Orb | vaal · ваал · сфера ваал · corrupt | documented |
| [currency.blacksmiths-whetstone](cards/currency.blacksmiths-whetstone.json) | Качество боевого оружия | Blacksmith's Whetstone | Blacksmith's Whetstone · blacksmith's whetstone · Качество боевого оружия | documented |
| [currency.armourers-scrap](cards/currency.armourers-scrap.json) | Качество доспеха | Armourer's Scrap | Armourer's Scrap · armourer's scrap · Качество доспеха | documented |
| [currency.arcanists-etcher](cards/currency.arcanists-etcher.json) | Качество жезла, посоха или скипетра | Arcanist's Etcher | Arcanist's Etcher · arcanist's etcher · Качество жезла, посоха или скипетра | documented |
| [currency.glassblowers-bauble](cards/currency.glassblowers-bauble.json) | Качество флакона | Glassblower's Bauble | Glassblower's Bauble · glassblower's bauble · Качество флакона | documented |
| [currency.artificers-orb](cards/currency.artificers-orb.json) | Добавление гнезда усиления | Artificer’s Orb | Artificer's Orb · artificer · rune socket · augment socket · сфера ремесленника · гнездо усиления | transition |
