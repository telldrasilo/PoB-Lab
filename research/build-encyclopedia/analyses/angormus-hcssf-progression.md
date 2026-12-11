# Angormus: обычная броня, щит как оружие и перенос бюджета сопротивлений

**11 декабря 2026 · PoE 2 · Forbidden Rites HC SSF · Angormus_Swords / Smith of Kitava.** У этого персонажа обычная броня служит носителем свойств восхождения, щит даёт основу атак, а несколько редких слотов постепенно берут на себя сопротивления и атрибуты. Поэтому полезнее проследить, какую функцию кто оплачивает, чем сравнивать редкость вещей. Главная наблюдаемая смена — Tantalum Alloy с сопротивлением огню уступает место Kitavan Engraving с увеличением Life; позднее огненный бюджет сохраняется при одновременной замене щита, перчаток и рун.

Исходные данные закреплены на `079e2c40b5bf3d9d1b616eaafd896d78af12e94c`; raw-файлы совпадают с `9ed75b79767f4005a4f23b9d210de1ec4e269972`. Механики читаются по **PoB 2 v0.24.0 / tree `0_5`, upstream `473b801a0c64ab8d735f92077334e49134c4c8c5`**. Это историческая модель; точный игровой патч исходных экспортов и совместимость с текущей игрой не установлены. [Полные проекции, хеши и тексты предметов][evidence].

## Сначала восстановить персонажа, затем сравнивать числа

Шесть захватов содержат **три различных XML-состояния**. Hour12, Day1, Week1 и Latest декодируются в одинаковый XML. Из этого следует только отсутствие изменений в сохранённых экспортируемых данных; смерть персонажа, отказ от игры и завершённый эндгейм этим не установлены. Метки Time Machine относятся к лиге, а не к `/played`. [Исходная карточка][lineage].

| Состояние | Уровень | Выбранная группа XML | Сохранённый Shield Wall | Body Armour | Щит, записанный Armour |
|---|---:|---|---|---|---:|
| Hour3 | 36 | 3: Shield Wall | 10 / 20 quality | Normal Full Plate, 270 Armour | Rampart Tower Shield, 317 |
| Hour6 | 56 | 4: Shield Wall | 13 / 20 quality | Normal Full Plate, 270 Armour | Bulwark Tower Shield, 593 |
| Hour12 и три повтора | 61 | 3: Raise Shield | 14 / 20 quality, группа 4 | Normal Juggernaut Plate, 355 Armour | Noble Tower Shield, 887 |

Здесь уровни камней исходные, до предметных прибавок. Активные item set, skill set и spec во всех состояниях — первые; выбран первый комплект оружия. Страница продолжает показывать Shield Wall первым, но поздний XML выбирает **Raise Shield**. Поздний кеш содержит `CombinedAvg=3313.16`, `TotalDPS=9081.46`, не содержит `CombinedDPS` и показывает нулевую ManaCost именно в этом контексте. Эти поля нельзя приписать Shield Wall, его расходу или фактической частоте ответных ударов. [H3][h3] · [H6][h6] · [H12][h12].

По определениям навыков возможный цикл выглядит так: поставить Shield Wall, разрушить сегменты Slam, Warcry или Shield Charge, затем использовать другие атаки щитом и ответный удар Raise Shield после блока. Fortifying Cry добавляет Guard и подготавливает срабатывание Shield Wave от последующих атак щитом. Это функциональная связь сохранённых кнопок, **не запись действий игрока**. Время постановки и разрушения стены, число попавших сегментов и подготовка следующего применения остаются вопросами к реальному бою. [Shield Wall][shield-wall] · [Raise Shield][raise-shield] · [Fortifying Cry][fortifying].

Во втором комплекте во всех трёх состояниях сохраняется один и тот же **magic Frenzied Talisman уровня предмета 22**. Ferocious Roar по источнику требует Talisman; в его группе находится Infernal Cry. Так у простой неизменной вещи есть возможная роль доступа к отдельному действию. Нельзя одновременно приписывать этой группе все эффекты обычного медвежьего крика и альтернативного запуска вложенного человеческого Warcry. Перенос усилений обратно в первый комплект отдельно не проверен. В специализациях дерева также различаются роли: например, Bolstering Yell относится к первому набору, Admonisher — ко второму, а с Hour6 там появляется Escalation. [Ferocious Roar][roar] · [Дерево и группы][evidence].

## Почему Normal здесь является условием работы

Уже в Hour3 выделены Smith’s Masterwork `9988`, Molten Symbol `9997`, Tantalum Alloy `61039` и Coal Stoker `57959`. Masterwork ограничивает Body Armour обычной редкостью и задаёт +200 Armour за каждый выделенный подключённый notable. В этой истории таких листьев два: Molten Symbol и один из двух сменяющихся бонусов. У самого Masterwork в source стоит `isFreeAllocate=true`; число ID восхождения нельзя превращать в число потраченных очков. [Дерево][tree] · [Счётчик подключённых листьев][smith-count].

Molten Symbol задаёт 25% физического урона **от попаданий**, получаемого как огненный. Tantalum Alloy даёт +75% Fire Resistance. Позже Kitavan Engraving даёт 15% **increased** maximum Life: это прибавка к соответствующему суммарному модификатору, не обещание 15% к уже готовой Life. Префикс `Body Armour grants` разбирается с условием `ItemCondition`, слот Body Armour, редкость `NORMAL`. Обычная броня здесь включает функции дерева. Замена её на rare при сохранённом Masterwork не является предложенной законной альтернативой. [Разбор условия][normal-condition].

Обычная редкость при этом не означает неизменность вещи. В H3 Full Plate содержит две Lesser Desert Rune и +20% Fire Resistance; в H6 у такого же исходного текста с тем же `Unique ID` добавлены corruption и +14% Chaos Resistance. В H12 появляется Juggernaut Plate с двумя Greater Desert Rune, +36% Fire Resistance и отметкой Corrupted. Это наблюдаемая история свойств; совпадение идентификатора не доказывает физический путь крафта, а отсутствие редких аффиксов не позволяет угадать потраченную валюту. Строки **Bonded** в экспортах не считаются безусловными прибавками Life/Mana: им нужна отдельная разрешающая механика. [Исходные предметы][evidence].

### Когда сопротивление можно обменять на Life?

Между H3 и H6 Tantalum Alloy исчезает, Kitavan Engraving появляется, а Masterwork, Molten Symbol и Coal Stoker сохраняются. Coal Stoker распространяет модификаторы Fire Resistance на Cold и Lightning с коэффициентом 50%. Поэтому ранний лист способен закрывать сразу несколько сопротивлений, а его снятие затрагивает больше одного столбца. В реализации учитываются соответствующие модификаторы, а не половина уже ограниченного итогового Fire Resistance. [Coal Stoker в дереве][tree] · [Парсер][coal-parser] · [Расчёт сопротивлений][coal-calcs].

Наблюдаемый пакет экипировки объясняет, откуда могла появиться свобода выбора: Thief’s Torment уступает двум rare-кольцам, новые щит, перчатки и пояс несут сопротивления, другие вещи — Life и атрибуты. Однако гипотезы остаются конкурирующими. Игрок мог сознательно перевести переставший быть узким местом резист в Life; мог временно собирать доступные вещи; промежуточных состояний между H3 и H6 нет. Сам факт смены листа не устанавливает момент, мотив или оптимальность перехода. В кеше H6 Cold Resistance ещё **74%**, поэтому правило «сразу убрать поддержку резистов после капа одного элемента» здесь не подходит.

**Проверено нативно в закреплённой модели.** Руководитель исследования выполнил четыре свежих запуска: ровно H6 с выбранным Shield Wall group 4, level 56 и первым комплектом; исходный Kitavan Engraving и замена только `60913 → 61039`, затем повтор каждого состояния. Оба листа находятся вне списков WeaponSet1/2 и подключены к тому же Masterwork. Замена сохраняет два листа и их общий source-вклад +400 Armour; чистое удаление одного листа одновременно меняло бы и этот вклад. Экипировка, руны, конфигурация, группы и все остальные узлы удерживаются. Автор данного разбора нативные процессы не запускал. [Полный протокол][native].

| Новый расчёт одного H6 | Kitavan Engraving, исходный | Tantalum Alloy, контроль |
|---|---:|---:|
| Life | 1846 | 1615 |
| Armour | 1850 | 1850 |
| Fire Resistance: до ограничения / итог | 105 / 75 | 180 / 75 |
| Cold Resistance: до ограничения / итог | 74 / 74 | 112 / 75 |
| Lightning Resistance: до ограничения / итог | 117 / 75 | 155 / 75 |
| Physical Maximum Hit Taken | 2498 | 2213 |
| Fire Maximum Hit Taken | 6714 | 5889 |
| Cold Maximum Hit Taken | 6483 | 5889 |
| Lightning Maximum Hit Taken | 6714 | 5889 |
| Chaos Maximum Hit Taken | 2166 | 1898 |

Возврат Tantalum действительно даёт +75 к Fire и по +38 к показанным неограниченным Cold/Lightning: source использует 50%, затем итог округляется. Но в этом неизменном сценарии потеря **231 Life** перевешивает закрытие последнего процента Cold до капа. Все пять max hit выше у исходного Kitavan; выбранный Shield Wall имеет одинаковые `CombinedDPS=4504.7406531402`, effective level 16 и HitChance 88. Это проверенная цена конкретного перераспределения, **не общее правило оставлять сопротивления ниже капа**. Сценарии со снижением сопротивлений и польза дополнительного запаса сверх капа отдельно не варьировались.

Точные наборы узлов и их оружейные специализации подтверждены; счётчик Masterwork равен двум, нагрудник остаётся Normal. Оба повтора совпали по полному readback. Атрибутов достаточно для прочитанных требований, Spirit равен 100 / свободно 10, неконечных числовых выходов нет. Это не квалификация всего enabled-набора или боевого цикла. Новый базовый DPS 4504.74 отличается от исторического 4387.37; старый кеш оставлен без подмены.

Переносимая находка: [временный бюджет сопротивлений и условия его перераспределения](../techniques/temporary-resistance-budget.md).

## Щит выполняет две работы; свойства булавы имеют другой контекст

Shield Wall имеет флаги `RequiresShield`, `NonWeaponAttack`, `Melee` и `shieldAttack`. Его таблица задаёт дополнительный физический урон от **Armour именно щита**: в закреплённом источнике 5–7 за 15 Armour. StatMap читает `ArmourOnWeapon 2`, а CalcDefence получает это поле из предмета в соответствующем слоте. Глобальный Armour персонажа, +400 от Masterwork и Armour нагрудника не подставляются вместо Armour щита. Это объясняет, почему повышение 317 → 593 → 887 заслуживает внимания и как основа урона, и как защитное свойство. Это не вычисленный процент прироста всего боевого цикла. [Навык][shield-wall] · [Отображение shield Armour][shield-map] · [Поле предмета][item-armour].

При этом основная рука в H6 — Jade Club с небольшими 18% increased Physical Damage, но с **+2 к уровню всех Melee Skills**; ещё +1 даёт надетая пара перчаток. У Shield Wall есть соответствующий тег. Нативный readback H6 подтверждает effective level 16 при исходном уровне 13. Такая вещь может обслуживать уровень навыка, даже когда его основа берётся с щита. Другое свойство той же булавы, **Always Hits**, нельзя автоматически переносить на щит: парсер ограничивает его атакой соответствующей руки, а shieldAttack выбирает offhand. В кеше и новом readback H6 HitChance выбранного Shield Wall равен 88%; в H12 у Raise Shield — 100%, причём его собственный source содержит `global_always_hit`. Это разные пути к попаданию. [Нативный контекст][native] · [Контекст рук][shield-hand] · [Always Hits][always-hit] · [Raise Shield][raise-shield].

Поддержки тоже меняют задачу. В H3 Shield Wall использует Concentrated Area; в H6 появляется Magnified Area II вместе с Heavy Swing и более высоким Rapid Attacks. В H12 Fire Attunement заменяется Heft. Последняя увеличивает **максимальную границу** физического урона попаданий на 30% в этой модели, а не весь средний урон на 30%. Fire Attunement добавляет огненный компонент и уменьшает Cold/Lightning; это другая форма масштабирования и другая цена. Ни рост щита, ни смена поддержек по отдельности не объясняют все различия двух исторических состояний. Специфический бонус Shield Wall при разрушении slam объявлен в source, но путь его отображения в прочитанном statMap не установлен; умножать табличный DPS на этот бонус или число сегментов здесь нельзя. [Heavy Swing / Heft][physical-supports] · [Fire Attunement][fire-attunement] · [Magnified Area II][area-support].

## Как новые слоты сохраняют старый бюджет — и где платят за улучшение

От H6 к H12 явно заданные модификаторы Fire Resistance перераспределяются между четырьмя слотами:

| Источник | H6 | H12 | Изменение |
|---|---:|---:|---:|
| Руны нагрудника | 20 | 36 | +16 |
| Руна шлема | 0 | 18 | +18 |
| Аффикс перчаток | 23 | 0 | −23 |
| Аффикс щита | 11 | 0 | −11 |
| **Сумма этих четырёх источников** | **54** | **54** | **0** |

Это арифметика строк предметов, не новый расчёт итоговых сопротивлений. Явные Config Input между H6 и H12 одинаковы. В кеше также сохраняются Fire 75% и запас сверх капа 30. Сохранение огненного бюджета важно и для Coal Stoker; итоговый запас остальных сопротивлений всё равно нужно проверять отдельно. Новые перчатки добавляют +18% Cold из руны, новый щит — +12% Cold, но щит теряет прежние +20% Lightning и +73 Life. Новые перчатки, в свою очередь, дают +113 Life. Полезный объект сравнения — весь пакет замен. [Разницы и суммы][evidence].

| Сохранённая защитная метрика | H3 | H6 | H12 |
|---|---:|---:|---:|
| Life | 886 | 1846 | 2145 |
| Armour | 1799 | 1850 | 2331 |
| Fire / Cold / Lightning Resistance | 75 / 48 / 50 | 75 / 74 / 75 | 75 / 75 / 75 |
| Chaos Resistance | 0 | 14 | 0 |
| Physical Maximum Hit Taken | 1264 | 2507 | 3069 |
| Chaos Maximum Hit Taken | 886 | 2166 | 2160 |

Это значения кеша разных уровней, экипировки и позднего выбранного навыка. Они показывают цену перехода, но не изолированный эффект нагрудника. После утраты +14% Chaos Resistance увеличенная Life не превратилась в рост сохранённого Chaos Maximum Hit Taken. Более высокий общий EHP поэтому не означает улучшение каждого вида защиты.

Ранняя уникальная экипировка тоже имела конкретные функции. Thief’s Torment давал 25 Life и 15 Mana за врага, задетого атакой, занимая возможность носить второе кольцо; редкая пара добавляет в сумме +144 Life, сопротивления и атрибуты, но прежнее восстановление за попадание исчезает. Horns of Bynden давал Rage от melee hit и Armour за Rage; редкий шлем приносит собственные Armour/Life и иные свойства. Surefooted Sigil давал дистанцию dodge roll; новый амулет — набор атрибутов и Mana. Эти замены не доказывают превосходство редких вещей вообще: освобождаются одни ограничения, теряются другие функции. SSF не устанавливает пустое хранилище или порядок нахождения этих предметов. [Тексты и назначения][evidence].

## Откуда берутся Rage и восстановление после смены вещей?

С H6 **Ngamahu’s Chosen — Ruby Charm**, а не оружие. Его условие — получение Fire damage от hit; эффект использования даёт Rage до максимума. Molten Symbol переводит часть входящего физического попадания в огонь. По текстам источника это кандидат на дополнительное условие запуска charm даже против физического попадания. Для подтверждения нужны фактическое ненулевое Fire damage, доступные заряды и проверка взаимодействия в соответствующей игре; заблокированное или отсутствующее попадание не считается выполненным условием. [Ngamahu’s Chosen][ngamahu] · [Molten Symbol][tree].

В XML при этом **Rage 30 задан явно**, а слоты charms помечены active. Модель объединяет активные эффекты charms в combat-режиме; это не симуляция момента срабатывания, зарядов или возврата к максимуму после расхода. Путь расчётного моделирования именно строки пополнения Ngamahu в прочитанном парсере не установлен. Поэтому сохранённый максимум не доказывает устойчивый генератор. [Обработка charms][charms] · [Исходная конфигурация][evidence].

У Fortifying Cry остаётся Raging Cry, а с H6 добавляется Enraged Warcry I. Источник описывает получение Rage по monster Power и расход 20 Rage для обхода cooldown соответственно. Производитель и потребитель имеют разные условия; их наличие рядом не доказывает постоянное повторение. С удалением Thief’s Torment отдельным вопросом становится Mana: у выбранного H6 Shield Wall кеш показывает 88.48 Mana/s при 21.1 Mana regeneration/s. Есть mana flask, Freezing Mark с Mark of Siphoning и другие действия, однако leech требует отмеченной цели и попадания атакой. Это вопрос к полному циклу, не установленная неработоспособность и не доказанная устойчивость. Нулевая цена позднего Raise Shield его не разрешает. [Raging Cry][raging] · [Enraged Warcry I][enraged] · [Mark of Siphoning][siphoning].

Новая Herbalism II на Herald of Ash предлагает ещё одну отдельную функцию: усиление Life recovery от фляги при активном persistent buff за дополнительные 30 Spirit. В H6/H12 общий Spirit 100, свободно 10; это не бесконечная фляга и не проверка всех enabled-групп. [Herbalism II][herbalism].

## Что переносится в следующий билд

Проверять можно три связи: **свойство дерева временно закрывает дефицит экипировки; конкретный предметный запас одновременно питает защиту и атаку; замена сильной вещи требует нового носителя утраченной функции**. У Angormus первый вопрос проверяется контролем двух листьев Masterwork. Второй подтверждён связью Shield Wall с Armour щита в source. Третий остаётся задачей восстановления и Rage после удаления ранних уников.

Для практического переноса нужны доступные руны и базы, стоимость смены листа, нужные запасы сопротивлений сверх капа, восстановление против одиночной цели и допустимое число подготовительных действий. Отдельно остаются неизвестными мотив игрока, промежуточный маршрут, реальная ротация, все условия активных групп и текущая игровая совместимость. Поисковые слова: HC SSF, Smith of Kitava, normal body armour, сопротивления из восхождения, Kitavan Engraving, Tantalum Alloy, Coal Stoker, Shield Wall, Armour щита, Ngamahu’s Chosen, потеря восстановления, временный уникальный предмет.

[evidence]: evidence/angormus-hcssf-progression.json
[native]: evidence/angormus-resistance-native.json
[lineage]: ../collections/2026-12-11-league-closeout/cards/forbiddenriteshcssf--05ee397ed4d7.md
[h3]: https://github.com/telldrasilo/PoB-Lab/blob/9ed75b79767f4005a4f23b9d210de1ec4e269972/research/build-encyclopedia/collections/2026-12-11-league-closeout/captures/defence/06-hcssf-smith-angormus/hour-3.pob.txt
[h6]: https://github.com/telldrasilo/PoB-Lab/blob/9ed75b79767f4005a4f23b9d210de1ec4e269972/research/build-encyclopedia/collections/2026-12-11-league-closeout/captures/defence/06-hcssf-smith-angormus/hour-6.pob.txt
[h12]: https://github.com/telldrasilo/PoB-Lab/blob/9ed75b79767f4005a4f23b9d210de1ec4e269972/research/build-encyclopedia/collections/2026-12-11-league-closeout/captures/defence/06-hcssf-smith-angormus/hour-12.pob.txt
[tree]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.json
[normal-condition]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/ModParser.lua#L1446
[smith-count]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcSetup.lua#L1148
[coal-parser]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/ModParser.lua#L3729
[coal-calcs]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcDefence.lua#L884
[shield-wall]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L17263
[shield-map]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/SkillStatMap.lua#L2234
[item-armour]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcDefence.lua#L828
[shield-hand]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcActiveSkill.lua#L500
[always-hit]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/ModParser.lua#L3501
[raise-shield]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/other.lua#L13527
[fortifying]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L6045
[roar]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L5316
[physical-supports]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L4188
[fire-attunement]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L3614
[area-support]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L6723
[ngamahu]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Uniques/flask.lua#L134
[charms]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcPerform.lua#L1821
[raging]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L5930
[enraged]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L2984
[siphoning]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L6897
[herbalism]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L4333
