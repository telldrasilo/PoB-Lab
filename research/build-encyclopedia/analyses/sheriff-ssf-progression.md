# Sheriff: вторичные действия навыков и меняющаяся цена атаки

**Runes of Aldur SSF, Titan; три снимка, три различных XML, уровни 70 → 93 → 97.** Разбор от 11 декабря 2026. Исходные данные закреплены за `9ed75b79767f4005a4f23b9d210de1ec4e269972`, база этого прохода — `079e2c40b5bf3d9d1b616eaafd896d78af12e94c`. Механические объяснения относятся к PoB 2 v0.24.0, дерево `0_5`, исходник `473b801a0c64ab8d735f92077334e49134c4c8c5`. Точный игровой патч сохранений неизвестен.

Эта история полезна тремя связанными решениями. Навык с названием защитного бафа может предоставлять отдельную атаку; возврат к оплате Life может обслуживать новые наступательные механики; второй комплект может выделять отдельное состояние для криков и щита. Нативный опыт подтвердил, что ответная атака Wind Dancer получает Bleeding, но её Poison блокируется сочетанием с Brutality в проверенной модели. Остальные переходы исследованы по исходным данным и определениям. Ни одно из этих объяснений не устанавливает первоначальный план игрока.

[Карточка исходной линии](../collections/2026-12-11-league-closeout/cards/runesofaldurssf--9bbd3381b735.md) · [проекции XML, хеши, назначения и определения](evidence/sheriff-ssf-progression.json) · [переносимый приём](../techniques/secondary-skill-as-carrier.md).

## Сначала отделяем три состояния и выбранные показатели

| Снимок | Выбранный в XML навык | Существенная структура |
|---|---|---|
| [Day 1, 70](../collections/2026-12-11-league-closeout/captures/damage/runes_ssf_titan_sheriff__day-1.pob.txt) | War Banner, группа 7 | Одна назначенная двуручная булава во втором комплекте; Blood Magic; Forge Hammer, Leap Slam, Rolling Slam, Hammer of the Gods и крики. Herald of Ash, War Banner, Overwhelming Presence присутствуют одновременно в списке групп. |
| [Week 1, 93](../collections/2026-12-11-league-closeout/captures/damage/runes_ssf_titan_sheriff__week-1.pob.txt) | Hammer of the Gods, группа 9 | Blood Magic снят. Новая булава содержит mana leech; появляются Wind Dancer с атакующими поддержками, Herald of Blood и Berserk. |
| [Latest, 97](../collections/2026-12-11-league-closeout/captures/damage/runes_ssf_titan_sheriff__latest.pob.txt) | Leap Slam, группа 12 | Blood Magic возвращается. Giant’s Blood позволяет назначить две двуручные булавы; в другом комплекте — The Hammer of Faith и The Surrender. Вместо прежней части набора появляются Sunder, Earthshatter, Ancestral Cry, Time of Need и Charge Regulation. |

Первый навык страницы — Hammer of the Gods, Hammer of the Gods и Sunder соответственно. Это не тот же контекст, что выбранная группа XML. Поэтому нулевой кешированный DPS War Banner нельзя трактовать как отсутствие урона персонажа, а поздний `AVG 144k` страницы — сравнивать напрямую с DPS другого навыка. Сохранения содержат меню действий, но не запись того, какие кнопки и как часто нажимались.

## Зачем Wind Dancer персонажу почти без Evasion?

В Week 1 кеш содержит **Armour 32 857 и Evasion 10**, а группа 6 — Wind Dancer 11/20 с **Brutality III, Bleed III, Poison III, Armour Break III**. Объяснение через усиление одного уклонения оставляет основную часть этой связки непонятной.

Исходник разделяет Wind Dancer на баф и дополнительное действие **Gale Force**. Баф набирает стадии; попадание противника при наличии бафа расходует стадии и вызывает удар вокруг персонажа с отбрасыванием. В `Gems.lua` отдельно указан `TriggeredWindDancerPlayer`; его типы включают Attack, Melee, Area, Triggered. Поэтому поддержки ударов могут обслуживать именно Gale Force, хотя основное название камня ассоциируется с защитой.[^wind]

| Компонент недельной связки | Возможная функция в закреплённой модели | Что ещё требуется различить |
|---|---|---|
| Gale Force | Ответный удар и отбрасывание, отдельное от обычного нажатия Slam | Частота входящих ударов и число стадий перед каждым срабатыванием неизвестны. |
| Bleed III | Задаёт 100% шанс Bleeding для совместимого удара | Шанс и наличие урона не равны наблюдаемому Blood Loss на цели. |
| Armour Break III | Описывает разрушение брони от физического урона попадания | Реальное накопление против конкретной цели не измерено. |
| Brutality III | Увеличивает физический урон, запрещает элементальный и хаосный урон этой части | Запрет может конфликтовать с дополнительной ролью Poison III. |
| Poison III | Задаёт шанс Poison и усиление против Bleeding-цели | Сам присутствующий шанс не гарантирует разрешённый тип урона Poison. |

Это позволяет поставить более точную гипотезу: часть зарезервированного Spirit оплачивает **дополнительный способ доставить попадание и состояния противнику**, а не только усиление Evasion. Замысел игрока не установлен; условия получения удара и зависимость от расположения врагов остаются ценой такого носителя.

### Что показал нативный опыт

У Brutality III характеристика `base_deal_no_chaos_damage` преобразуется в `DealNoChaos`. Расчёт повреждающих ailments проверяет разрешённый тип урона отдельно от шанса их наложения. Поэтому список из двух поддержек ещё не доказывает, что физическое усиление и Poison работают вместе.[^brutality]

Выполнен [узкий нативный опыт](evidence/sheriff-wind-native.json): недельный XML, одна общая выбранная часть **Gale Force**, одна явно заданная стадия Wind Dancer, матрица **Brutality III включена/выключена × Poison III включена/выключена**. Во всех вариантах выбранная группа меняется с исходной 9 на 6, active index — на 2; фактически рассчитаны `TriggeredWindDancerPlayer`, stat set 1, weapon set 2, уровень 93. Bleed III, Armour Break III, оружие, дерево и остальные условия сохраняются. В частности, исходное `conditionEnemyBleeding=true` остаётся условием расчёта, а не наблюдением появления Blood Loss.

| Brutality III | Poison III | Chance Poison on Hit, Main Hand | `DealNoChaos` | `PoisonDPS` | `BleedDPS` |
|---|---|---:|---|---:|---:|
| выключена | выключена | 0% | false | поле отсутствует | 734,93 |
| выключена | включена | 60% | false | 908,80 | 734,93 |
| включена | выключена | 0% | true | поле отсутствует | 955,37 |
| включена | включена | 60% | true | поле отсутствует | 955,37 |

В исходном сочетании обе поддержки присутствуют в применённых эффектах, `CannotPoison=false`, но рабочий `context.skillFlags.poison=false`. Шанс 60% не преодолевает запрет хаосного урона. Снятие Poison при сохранённой Brutality оставляет выбранный `CombinedDPS` одинаковым — **6406,2268031307**; снятие Brutality при сохранённом Poison открывает расчёт этого ailment. Отсутствующее поле не подменено записанным нулём: вывод опирается одновременно на исходник, флаги, контроль и состав результата.

У Gale Force во всех состояниях есть 100% Chance Bleed on Hit и рассчитанный BleedDPS. Поэтому функция ответной атаки как носителя Bleeding подтверждена **в этом контексте модели**. Сравнение не устанавливает частоту срабатывания, урон всего персонажа или лучшую замену поддержки. Поле `CombinedDPS` используется здесь только для равенства двух контролей, а не как измерение боя.

Также во всех вариантах есть источник `Condition:CanArmourBreak` от Armour Break III, но `ArmourBreakPerHit=0`. Источник отображает процентный break этой поддержки в логический признак; численное поле рассчитывает отдельную плоскую базу. Поэтому его ноль не измеряет процентный break и не опровергает описанное свойство.[^armourbreak]

Всего сохранены **шесть запусков**: четыре комбинации и два повтора в новых процессах. Оба полных readback совпали; `nonfinite` пуст. Spirit остаётся 100/0, Evasion с общей одной стадией — 11. Хеши входа, инструментария и зависимостей находятся в протоколе; автор этого текста прочитал результаты, сам native не запускал. Воспроизведение — через [общий исследовательский hub](README.md).

Есть и отдельная граница соседнего Herald of Blood. Его недельная группа содержит Bleed III, Poison III, Escalating Poison и Bursting Plague. Взрыв Herald в закреплённом исходнике имеет собственное `cannot_cause_bleeding`. Поэтому гипотеза «взрыв сам снова накладывает Bleeding благодаря Bleed III и так поддерживает цепь» не следует из установленного набора. Поддержка с шансом не отменяет прямой запрет. Описание Herald требует убийства врага с Blood Loss; происхождение этого состояния и дальнейшее отравление нужно проверять раздельно. Полная цепь убийств и Plague не симулировалась.[^herald]

## Почему Blood Magic возвращается после этапа с маной?

Здесь переход не выглядит линейным улучшением одного ресурса:

- **Day 1:** Blood Magic выделен; Cataclysm Brand содержит **7,42% physical damage leeched as Life** и Life on kill. Это источник восстановления при оплате Life, но достаточность цикла не измерена.
- **Week 1:** Blood Magic отсутствует; Soul Ruin содержит **6,61% physical damage leeched as Mana**. В кеше выбранного Hammer of the Gods Mana 796 и ManaCost 187. Life Leech III установлен на Mace Strike и Leap Slam: восстановление Life сохраняется отдельными средствами.
- **Latest:** Blood Magic снова выделен; на Leap Slam установлен **Atalui’s Bloodletting**, а на Ancestral Cry — **Zerphi’s Infamy**. Оплата Life теперь соседствует с правилами, использующими её как источник дополнительного эффекта.

Atalui’s Bloodletting в источнике добавляет `DamageGainAsPhysical` в зависимости от `LifeCost`, с пределом 40%. Поэтому при уже выбранном Blood Magic поддержку имеет смысл рассматривать не только как ещё один конвертер стоимости. Zerphi’s Infamy описывает накопление Glory от потраченной на навыки Life. Ancestral Cry уже имеет собственное требование Glory и её получение от Ignite; итоговое сочетание требований и динамический набор Glory здесь не вычислены. Это основания **возможной функции** затрат Life, а не проверенный цикл.[^life]

В позднем кеше Leap Slam стоит **508 Life** при максимуме **2923 Life**, а `LifeRegenRecovery` равен **130,7/s**. Эти числа не доказывают ни устойчивую непрерывную атаку, ни её невозможность: есть Time of Need, Vitality I, Cannibalism II, Holy Descent и другие условия восстановления. Но они показывают, почему нельзя заменить вопрос о потоке ресурса фразой «проблема маны решена». Holy Descent описывает создание Consecrated Ground после приземления; источник не даёт основания считать персонажа постоянно стоящим на этой земле.[^recovery]

Переносимый вопрос здесь — **какую функцию выполняет цена действия после перехода?** Она может одновременно ограничивать частоту атак и питать другую механику. Между тремя далёкими снимками остаются неизвестными порядок изменений, допустимая продолжительность серии и альтернативы, которые пробовал игрок.

## Два комплекта меняют набор доступных функций

В позднем исходнике основной комплект содержит **Storm Blunt и Behemoth Crack**, две Massive Greathammer. Отдельный комплект содержит **The Hammer of Faith и The Surrender**. В дереве явно записаны по **25 специализированных ID** для каждого комплекта: первый включает атакующие и ancestral-узлы; второй — Urgent Call, Roaring Cries, Guttural Roar, Admonisher, Deafening Cries и Inherited Strength. Это ID специализаций, а не число обычных дополнительных потраченных очков.

Распределение согласуется с отдельным состоянием подготовки через крики. У второго комплекта есть также Raise Shield и восстановление Life при блоке от The Surrender; The Hammer of Faith описывает периодический случайный Shrine buff. Однако raw-группы в основном разрешены в обоих комплектах. Сохранение не доказывает автоматическое переключение перед каждым криком, выбранный Shrine buff или перенос всех эффектов после переключения. **Щит второго комплекта нельзя приписывать основному состоянию с двумя булавами**; его кешированный EffectiveBlockChance равен нулю.[^weapons]

У такой перестройки есть входные требования. Giant’s Blood допускает двуручное оружие в одной руке, но утраивает требования Martial Weapons и в закреплённом дереве уменьшает вдвое врождённую Life от Strength. Astramentis позднего XML даёт суммарно **+125 ко всем атрибутам**; выбранный кеш содержит **Str 524 / ReqStr 489**, против **163 / 163** неделей раньше. Это наблюдаемое сочетание разрешающего правила, атрибутов и цены; оно не доказывает, что именно Astramentis был единственным или минимальным способом перейти.[^giant]

Меняется и восхождение: недельный **Ancestral Empowerment** заменён поздним **Mysterious Lineage**. Исчезает правило о каждом втором Ancestrally Boosted Slam; появляется 15% more Maximum Life. Одновременно в наборе появляется Ancestral Cry, описание которого включает Ancestrally Boosted Melee Strikes и Slams во время превращения. Это кандидат на перенос функции между восхождением и активным действием. Равенство частоты усиленных атак и мотив такой замены не установлены.

### Второй пример скрытого действия внутри камня

У позднего Ancestral Cry стоят Elemental Armament II, Immolate и Brambleslam. У базового крика нет типа Slam, зато дополнительный **Volcanic Steps / AncestralCryShockwavePlayer** является Slam/Attack/Triggered. Это объясняет, где внутри группы может находиться совместимый носитель Brambleslam. Исследовать надо конкретное действие, а не объявлять атакующие поддержки бессмысленными из-за слова «Cry». Для этой группы выполнено чтение исходника, отдельного native опыта не проводилось.[^ancestral]

## Spirit и Armour обслуживают разные стадии

| Снимок | Spirit / свободный Spirit в кеше | Состав постоянных функций |
|---|---:|---|
| Day 1 | 39 / −86 | Herald of Ash, War Banner, Overwhelming Presence и их поддержки. Отрицательный остаток требует проверки одновременной активности. |
| Week 1 | 100 / 0 | Wind Dancer 30 + Herald of Blood 30 + Berserk 30 + Precision I 10. |
| Latest | 141 / 1 | Herald of Ash 30 + Time of Need 30 + Vitality I 20 + Charge Regulation 30 + Cannibalism II 30. |

Суммы второй и третьей строк воспроизводят резерв по определениям навыков и поддержек. Поздний нагрудник имеет **+41 Spirit**. Так дополнительные 41 Spirit соседствуют с добавлением периодического лечения, регенерации и Life on kill, а не только с новым прямым множителем урона. Это не доказывает порядок приобретения нагрудника и смены навыков. Charge Regulation имеет собственное потребление зарядов; достаточность их поступления также не установлена.[^reservation]

Armour остаётся общей осью защиты, но существенна не только его величина. На поздних Helmet, Body, Gloves и Boots находятся четыре свойства, позволяющих Armour применяться к Elemental Damage; сохраняются Prism Guard и Tempered Defences. В источнике такие доли участвуют в вычислении применяемой брони. Их сумма не является процентом снижения элементального урона: результат зависит от величины попадания и других условий. Сборка расширяет функции одного защитного пула, а не просто поднимает четыре независимых числа сопротивления.[^armour]

Есть и пример цены нового места для модификаторов: поздние перчатки используют Cadigan’s Epiphany для Jewel Socket вместо augment-сокетов. В него назначен Pandemonium Creed, ранее находившийся в сокете дерева. У записей совпадает source `Unique ID`, но свойства существенно различаются: прежние Life leech/Rage on hit сменились Warcry cooldown recovery, elemental damage и другими значениями. Это не неизменный самоцвет и не доказанная физическая история одного предмета; сравнение сохранено по смыслу, без зависимости от локального Item.id.

## Что из этой истории можно применять дальше

Сильный общий приём — искать **действие внутри навыка**, которому действительно нужны установленные поддержки. У Wind Dancer таким кандидатом является Gale Force, у Ancestral Cry — Volcanic Steps. Следующий шаг — проверить не только совместимость, но и запреты, реальный источник события и цену постоянного резервирования. [Карточка приёма](../techniques/secondary-skill-as-carrier.md) сохраняет эту последовательность и отрицательный пример с Bleed на Herald.

Для дальнейшего проектирования также полезны два вопроса: может ли уже оплачиваемая стоимость снабжать вторую механику, и можно ли перенести подготовку в отдельное оружейное состояние, сохранив достаточную защиту во время перехода? Ни один ответ не должен автоматически предполагать доступность предмета в SSF.

**Открыто:** частота срабатываний Gale Force и реальная цепь Blood Loss/убийств; Life и Glory на длинной серии; одновременная активность Day 1; переключения и перенос временных бафов; минимальные требования перехода. В Day 1 XML также отсутствует назначенный Helmet. Мы не восстанавливаем эти неизвестные из более позднего сохранения и не объявляем всю линию проверенным игровым билдом.

[^wind]: Закреплённые [связь камня с Gale Force](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Gems.lua#L7132) и [определения Wind Dancer / Gale Force](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_dex.lua#L10966).
[^brutality]: [Brutality III](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L1294), [Poison III](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L3907), [отображение запрета](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/SkillStatMap.lua#L1593) и [проверка разрешённого типа ailment](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcOffence.lua#L5198).
[^armourbreak]: [Отображение процентного Armour Break](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/SkillStatMap.lua#L2974), [отдельная база ArmourBreakPerHit](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcOffence.lua#L557). Это граница конкретного поля, не проверка накопления break в бою.
[^herald]: [Herald of Blood, включая Explosion stat set](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L7457); состав группы 7 — исходный Week 1 и JSON этого разбора. Это source-проверка запрета, а не опыт всей цепи.
[^life]: [Atalui’s Bloodletting](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L462) и [Zerphi’s Infamy](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L8200). Сведения о Life/Mana и свойствах оружия — отдельные сохранения и их проекции, а не новый расчёт.
[^recovery]: [Holy Descent](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L4368); [Time of Need](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L19592). Создание земли и нахождение на ней — разные условия.
[^weapons]: Свойства конкретных назначенных предметов сохранены в JSON. Для модельного контекста: [The Hammer of Faith](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Uniques/mace.lua#L192), [The Surrender](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Uniques/shield.lua#L85).
[^giant]: Определения узлов 32349, 3762 и 12000 из [дерева `0_5`](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.json) сохранены в JSON; [разбор тройного требования](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/ModParser.lua#L5764).
[^ancestral]: [Ancestral Cry](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L9), [Volcanic Steps](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L157), [дополнительные действия камня](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Gems.lua#L17800), [Brambleslam](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L1021).
[^reservation]: Базовые значения `spiritReservationFlat` выбранных навыков и поддержек в закреплённых `act_str.lua`, `act_dex.lua`, `act_int.lua`, `sup_str.lua`, `sup_dex.lua`; точные слагаемые, исходные группы и хеши этих файлов сохранены в JSON. Значения кеша и арифметика определения разделены.
[^armour]: [Применение долей Armour к типу входящего урона](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcDefence.lua#L2551). Строки всех четырёх предметов и определения Prism Guard / Tempered Defences — в JSON этого исследования.
