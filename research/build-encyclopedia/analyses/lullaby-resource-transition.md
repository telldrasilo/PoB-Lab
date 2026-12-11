# lullabyTurnBackTime: как меняются назначение ресурсов и роли навыков

**Находка:** сохранённая ES-экипировка может стать источником максимальной маны; перенос поддержек на другой постоянный навык может изменить цену резервирования жизни; основной источник урона и поставщик необходимых состояний могут быть разными навыками. У этого персонажа все три вопроса возникают из конкретных изменений между снимками. Они не устанавливают первоначальный план игрока или устойчивость реального боя.

Разбор охватывает пять разных XML персонажа **lullabyTurnBackTime**, `fishoppa-1492`, Forbidden Rites, SC trade, Sorceress / Chronomancer. Исходная [карточка коллекции][card] и [машинные свидетельства][evidence] сохраняют происхождение. База исследования — `c63858ad849ea243fdc53e2c5fbb4b573c55b7c7`; все пять `.pob.txt` побайтно совпадают с исходным корпусом `9ed75b79767f4005a4f23b9d210de1ec4e269972`. Механики прочитаны в PoB 2 v0.24.0, tree `0_5`, SHA `473b801a0c64ab8d735f92077334e49134c4c8c5`. Точный игровой патч исторических снимков и применимость к текущей игре не установлены.

Поисковые слова: Chronomancer, Eldritch Battery, ES в ману, Archmage, Comet, Spark, Arc, носитель поддержек, Atziri’s Communion, резервирование жизни, Low Life, Elemental Focus, условия триггера, вспомогательный источник состояний.

## Сначала отделяем выбранный навык от истории нажатий

| Источник | Уровень | Выбранная расчётная группа | Что находится рядом |
|---|---:|---|---|
| [Hour6][h6] | 37 | Spark 10/10 | Уже есть Arc, Flame Wall, Orb of Storms, Frost Bomb, Siphon Elements и Arctic Armour. |
| [Hour12][h12] | 74 | Arc 17/0 | Spark 17/20 сохранён; появляются Mana Remnants, специализации комплектов и развитая подготовка. |
| [Day1][d1] | 80 | Arc 17/5 | Основные поддержки Arc и Spark сохранены; появляются Temporal Rift и Clarity I на Siphon Elements. |
| [Week1][w1] | 97 | Spark 20/20 | Archmage, отдельный CoC-Comet, Spellslinger, Convalescence, Temporalis и резервирование Life. |
| [Latest][latest] | 100 | Comet 20/20 | Отдельные Spark и CoC-Comet остаются; появляется Eldritch Battery, меняется носитель Atziri’s Communion. |

Указаны записанные уровень/качество камня, без прибавок экипировки. Все снимки используют первый item set, первый spec и первый оружейный комплект. У позднего Comet выбран group 13 / active skill 1; CoC-Comet находится в другой группе. Нельзя читать эту таблицу как доказанную последовательность «перестал нажимать Spark, начал нажимать Arc»: несколько этих навыков сосуществуют. Отметки Hour/Day/Week относятся к Time Machine лиги, не к `/played`.

Ранняя система уже имеет обеспечивающие функции. В закреплённом источнике [Frost Bomb][frost] оставляет Cold Infusion, которую может потребить [Spark][spark]; [Orb of Storms][orb] оставляет Lightning Infusion для [Arc][arc] или [Flame Wall][flame]. Harmonic Remnants на этих навыках объясняется работой с остатками, а не только их собственным уроном. Flame Wall добавляет урон проходящим снарядам; Siphon Elements предоставляет ещё один условный путь получения инфузий. Это совместимая по определениям сеть; порядок применения, подбор остатков и фактический охват врагов не наблюдались.

## Почему Energy Shield стал нулём при сохранении ES-вещей?

Простое объяснение «персонаж снял ES-экипировку» противоречит предметам. Между Week1 и Latest сумма **записанных на пяти предметах** значений ES меняется лишь с 1654 до 1567:

| Слот | Week1 | Latest |
|---|---:|---:|
| Шлем | 438 | 433 |
| Броня | 346 | 301 |
| Перчатки | 66 | 25 |
| Обувь | 374 | 362 |
| Фокус в выбранном комплекте | 430 | 446 |

Это арифметическая сумма полей предметов, не расчёт глобального ES. В кеше источника глобальный ES при этом меняется **4763 → 0**, а максимальная Mana — **1980 → 4532**. У Latest в `Spec.nodes` появляется **Eldritch Battery, 57513**. Его определение преобразует 100% maximum ES в maximum Mana и удваивает затраты маны. [Дерево][tree] · [парсер этих двух свойств][eb-parser].

В [реализации преобразования][conversion] исходные базы защиты переводятся в ресурс назначения до последующего масштабирования. Поэтому неверно прибавлять прежние 4763 ES к прежним 1980 Mana. Между снимками изменились и предметы, и пассивы. В частности, исчезают выделенные Pure Energy, Dampening Shield и Enhanced Barrier; обычные прибавки ES не следует автоматически считать прибавками итоговой маны.

Остальная специализация тоже согласуется с новой ролью запаса: Archmage использует maximum Mana одновременно для добавочного Lightning-урона и дополнительной цены заклинаний. Arcane Intensity масштабирует Spell Damage от maximum Mana. Причём последний эффект **не просто появляется**: на Week1 он назначен амулетом, а на Latest присутствует в обычном дереве; освободившийся anoint амулета занимает Endless Blizzard. Отдельно появляется Prism of Belief с +3 к Comet. Это перенос функции между предметом и деревом, а не основание дважды посчитать один пассив. [Archmage][archmage] · [дерево][tree] · [предметы и назначения][evidence].

**Граница объяснения:** Mind Over Matter отсутствует в обычных выделенных узлах всех пяти снимков; прочитанного источника получения этой механики среди предметов не установлено. Увеличение маны само по себе не доказывает нового защитного барьера. Приписывать ей роль поглощения входящего урона здесь нельзя.

Краткая переносимая находка: [после преобразования ресурса предмет выполняет другую работу](../techniques/resource-pool-reassignment.md).

### Контролируемая проверка Eldritch Battery

Выполнены **четыре новых запуска** закреплённого PoB: Latest с Eldritch Battery и без единственного узла 57513, затем по одному повтору каждого варианта в свежем процессе. Очко не перераспределялось; level 100, первый комплект и выбранный Comet group 13 сохранялись. [Полный протокол][native].

| Новый расчёт модели | Mana | ES | ManaCost | Расход маны/с | Регенерация маны/с | CombinedDPS выбранного Comet |
|---|---:|---:|---:|---:|---:|---:|
| Без Eldritch Battery | 2500 | 2785 | 1365 | 947,57 | 378,0 | 30 700 115,05 |
| С Eldritch Battery | 4600 | 0 | 2942 | 2042,31 | 695,5 | 40 687 845,99 |

В этом контексте преобразование действительно увеличило запас маны и урон модели, удалив прямой ES-запас и повысив стоимость применения примерно в 2,16 раза. Цена изменилась сильнее простого удвоения: Archmage добавляет стоимость от maximum Mana до применения соответствующих множителей затрат. [Определение Archmage][archmage] · [порядок расчёта цены][cost]. Это сочетание усиления и цены, а не доказательство достаточного ресурса на непрерывную серию.

Проверен точный состав узлов с учётом трёх обоснованных предметных грантов: Zarokh’s Gift от надетого шлема и два Sinister sockets от назначенного Voices. Повторы совпадают по полному сохранённому readback. В обоих вариантах неизменны Life 1478 / свободно 453, Spirit 148 / свободно −264 и Dex 53 / ReqDex 157. Неизменность исходного файла проверена; варианты XML не сохранялись.

Это результат контролируемого удаления одного элемента внутри исторической конфигурации, а не квалификация всего билда или оптимальной альтернативы. Он также **не воспроизводит все числа старого кеша**: например, новая исходная Mana равна 4600, сохранённая — 4532. Ниже исторические значения оставлены отдельно.

## Большой запас оплачивает большой расход — но не гарантирует повторение

Следующие значения взяты из `PlayerStat` каждого исходного XML. Стоимость и частота относятся к **выбранной в соответствующем снимке группе**; это разные навыки и условия, поэтому таблица не измеряет прирост эффективности одного и того же действия.

| Снимок | Mana | ES | Стоимость выбранного применения | Записанный расход маны/с | Записанная регенерация маны/с |
|---|---:|---:|---:|---:|---:|
| Hour6, Spark | 506 | 350 | 31 | 60,67 | 27,9 |
| Hour12, Arc | 1131 | 1630 | 100 | 126,36 | 73,7 |
| Day1, Arc | 1222 | 1909 | 100 | 120,91 | 143,2 |
| Week1, Spark | 1980 | 4763 | 173,30 | 712,99 | 376,1 |
| Latest, Comet | 4532 | 0 | 2935,38 | 2037,71 | 685,2 |

Для выбранного Latest одна записанная стоимость составляет около 64,8% обычного максимума маны. Это полезный вопрос о повторном запуске, но не динамическая симуляция: полный реальный цикл может включать подготовку, паузы, переполнение маны и другие действия. Переход на более дорогой Comet, изменения уровней и поддержек, Archmage и Eldritch Battery не разделены сравнением этих двух исторических кешей.

Источники восстановления имеют разные условия. [Mana Remnants][mana-remnants] допускает остаток после критического попадания по цели с elemental ailment с ограничением частоты; убийство не является единственным путём. Остаток ещё надо получить и подобрать. В Latest назначен **Uhtred’s Chalice**: записаны усиление количества восстановления, снижение его скорости, уменьшенные заряды и возможность переполнения maximum Mana. Это объясняет интерес к запасу сверх обычного максимума, но наличие фляги не доказывает постоянного восстановления.

Здесь особенно легко ошибиться, читая весь inventory как экипировку. **Lavianga’s Spirits** тоже лежит в XML, но ни одному активному слоту или сокету не назначена. Первый слот фляги пуст; во втором стоит Uhtred’s Chalice. Постоянный эффект Lavianga нельзя включать в объяснение выбранного состояния. [Назначения и исходные тексты][evidence].

Сохранившийся Convalescence требует более тонкого чтения. [Его активная часть][convalescence] запускает ES recharge; она не описана как восстановление маны. При нулевом максимальном ES этот старый способ восстановления не получает положительного запаса для восстановления. Однако постоянная часть остаётся возможным носителем поддержек: в Latest к ней присоединён **Clarity II**, который повышает регенерацию маны при активном persistent buff. Наличие этой роли не доказывает полезность всех оставшихся поддержек или возможность нажать активную часть. [Clarity II][clarity].

У [Temporal Rift][rift] другая функция: возврат к предыдущим значениям Life/Mana/ES и удаление отложенного Phased Form урона. Но его доступность в позднем состоянии не подтверждена: группа сохранена, тогда как обычный выдающий узел Footprints in the Sand 26638 есть на Day1 и отсутствует на Week1/Latest. Поэтому возврат ресурсов нельзя использовать как уже доказанный ответ на вопрос sustain.

## Как смена носителя поддержек освобождает Life

На Week1 **Atziri’s Communion** стоит на Elemental Conflux вместе с Clarity II, Her Declaration, Mysticism II и Lightning Mastery. На Latest Elemental Conflux сохранён отдельно с Fire Mastery, а Atziri’s Communion, Her Declaration и Mysticism II находятся на **Siphon Elements**, дополненном Harmonic Remnants II и Warm Blooded. Clarity II переходит к Convalescence, заменяя там Clarity I.

[Atziri’s Communion][atziri] меняет ресурс резервирования с Spirit на процент Life. [Реализация][reservation] сначала включает плоский резерв поддержек в сумму группы, затем преобразует эту сумму. Поэтому цена носителя и размещение поддержек имеют значение:

| Конфигурация | Базовый Spirit группы до преобразования | Резерв Life | Проверка по кешу |
|---|---:|---:|---|
| Week1: Conflux 60 + Clarity II 20 + Her Declaration 30 + Mysticism II 30 | 140 | 92,4% | 1342 − ceil(1342 × 0,924) = **101** |
| Latest: Siphon 30 + Her Declaration 30 + Mysticism II 30 + Warm Blooded 15 | 105 | 69,3% | 1478 − ceil(1478 × 0,693) = **453** |

Коэффициент поддержки — [0,66% maximum Life на единицу базового Spirit][atziri-scale]; модель округляет итоговый резерв вверх. Оба результата **точно совпадают с сохранённым `LifeUnreserved`**. Это воспроизведение простой арифметики по исходным определениям и кешу, не новый запуск PoB. Источники составляющих: [Elemental Conflux][conflux], [Siphon Elements][siphon], [Clarity II][clarity], [Her Declaration][declaration], [Mysticism II][mysticism], [Warm Blooded][warm].

При этом обе доли оставшейся жизни — около 7,5% и 30,6% — ниже [порога Low Life 35% в закреплённой модели][low-pool]; Pain Attunement остаётся выделенным. Получается более содержательное объяснение, чем «освободил жизнь, выключив усиление»: сохраняются и Conflux, и условие Low Life, но изменяются место оплаты и состав группы. Это наблюдаемая совместимость изменений; именно такой замысел автора не установлен.

Краткая переносимая находка сохранена отдельно: [носитель поддержек меняет цену резервирования](../techniques/reservation-carrier.md).

Не все преимущества автоматически переживают перераспределение. Mysticism требует Full Energy Shield; Convalescence и свойства, привязанные к величине ES, требуют повторной проверки после Eldritch Battery. Нельзя из нуля ES самостоятельно вывести истинность Full Energy Shield. В явных конфигурациях соответствующая галочка не установлена. Перенос бюджета сохраняет одни функции и способен лишить основания другие.

## Один Comet, два способа использования; один удар, разные поставщики условий

У Latest находятся две отдельные связки Comet:

- Выбранная самостоятельная группа: Elemental Focus, Execute III, Considered Casting, Concentrated Area, Rakiata’s Flow.
- Группа Cast on Critical: Efficiency II, Ixchel’s Torment, Boundless Energy II, Spell Cascade.

[Considered Casting][considered] рассчитан на заклинания, которые персонаж использует сам; [Cast on Critical][coc] накапливает энергию от критических попаданий и запускает вложенные заклинания. Нельзя приписывать число выбранного Comet второй группе, складывать их `DPS` без модели частот или считать каждую одинаково названную группу дубликатом. На Week1 CoC-Comet уже существовал рядом с выбранным Spark. Снимки показывают расширение и перенастройку системы, но не доказывают её фактическую ротацию.

Изменение условий критов также содержательно. Ранние Spark и Arc имеют Controlled Destruction, запрещающий критические попадания поддержанного навыка. На Week1 основной Spark этой поддержки уже не имеет, а отдельный Arc её сохраняет. Поэтому способность одного навыка питать CoC не переносится на всю панель по общему названию «Lightning caster». [Controlled Destruction][controlled] · [группы][evidence].

Поздний самостоятельный Comet имеет **Elemental Focus**, запрещающий ему накладывать elemental ailments. Между тем Mana Remnants и Siphon Elements зависят от состояний врагов. Преждевременно объявлять такую систему несовместимой: сохранены Spark, Flame Wall и CoC-Comet с другими поддержками, способные выполнять обеспечивающие роли. Но считать состояния постоянно доступными по одной включённой группе тоже нельзя. Нужна проверка конкретного пути «источник состояния → критическое попадание/инфузия → следующее действие». [Elemental Focus][focus] · [Mana Remnants][mana-remnants] · [Siphon Elements][siphon].

## Что можно переносить и что остаётся открытым

Здесь переносимы три способа рассуждения. **Прежде чем оценивать предмет, выяснить, в какой ресурс преобразуется его свойство. Прежде чем считать цену постоянного эффекта, проверить носитель и полный состав поддержек. Прежде чем отвергать условную связку, найти отдельного поставщика её условий.** Каждый переход проверяется вместе с потерянными функциями: прямым ES-барьером, recharge, требованиями Full ES, расходом маны и остатком Life.

Авторского объяснения, истории покупок и наблюдения боя нет. Latest не объявляется исходной целью персонажа. В поздних кешах остаются диагностические вопросы: Spirit свободен на **−278 / −264**, а у Latest Dex **53** при `ReqDex=157`. Эти поля не квалифицируют одновременную работу всех групп, однако сами по себе не устанавливают ошибку игрока или неработоспособность живого персонажа.

Полезные следующие проверки определяются этими конкретными зависимостями: какие persistent/meta группы реально активны вместе; откуда доступен Temporal Rift; кто обеспечивает ailment и критическое попадание на одиночной цели; сколько повторений выбранного Comet оплачивается в реальном цикле. Исходные файлы сохранены; сохранённые числа, арифметические проверки и отдельный контролируемый опыт не смешиваются.

## Источники и воспроизведение

В [JSON-свидетельствах][evidence] находятся полные SHA256 исходных экспортов и наблюдений, все группы и поддержки, назначения предметов, исходные тексты 82 различных предметных состояний, конфигурации, дерево, кеш и смысловые различия. Декодирование выполнено существующими `decode` / `extract_xml` из [pob_inventory.py][parser]; ни исходные XML, ни предметы не изменялись.

Для повторного чтения выбранного экспорта из корня репозитория:

```sh
python research/build-encyclopedia/collections/2026-12-11-league-closeout/tools/pob_inventory.py file research/build-encyclopedia/collections/2026-12-11-league-closeout/captures/damage/chronomancer_lullaby__latest.pob.txt --output /tmp/lullaby-latest-inventory.json
```

[card]: ../collections/2026-12-11-league-closeout/cards/forbiddenrites--04f880318383.md
[evidence]: evidence/lullaby-resource-transition.json
[parser]: ../collections/2026-12-11-league-closeout/tools/pob_inventory.py
[h6]: ../collections/2026-12-11-league-closeout/captures/damage/chronomancer_lullaby__hour-6.pob.txt
[h12]: ../collections/2026-12-11-league-closeout/captures/damage/chronomancer_lullaby__hour-12.pob.txt
[d1]: ../collections/2026-12-11-league-closeout/captures/damage/chronomancer_lullaby__day-1.pob.txt
[w1]: ../collections/2026-12-11-league-closeout/captures/damage/chronomancer_lullaby__week-1.pob.txt
[latest]: ../collections/2026-12-11-league-closeout/captures/damage/chronomancer_lullaby__latest.pob.txt
[tree]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.json
[eb-parser]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/ModParser.lua#L2445
[conversion]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcDefence.lua#L1356
[reservation]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcDefence.lua#L250
[frost]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L9025
[spark]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L19901
[orb]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L15581
[arc]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L9
[flame]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L8228
[archmage]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L162
[mana-remnants]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L15079
[convalescence]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L4071
[clarity]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L1870
[rift]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/other.lua#L18435
[atziri]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L701
[conflux]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L5589
[siphon]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L17735
[declaration]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/other.lua#L8548
[mysticism]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L7183
[warm]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L5719
[considered]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L2138
[coc]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L2056
[controlled]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L2178
[focus]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L3778
[low-pool]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/Data.lua#L243
[native]: evidence/lullaby-eb-native.json
[cost]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcOffence.lua#L2227
[atziri-scale]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/SkillStatMap.lua#L181
