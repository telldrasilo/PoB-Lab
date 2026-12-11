# Atlas_BaneofSSF: подготовить следующую роль, затем изменить цель улучшений

У Atlas меняются выбранный навык, способ восстановления и защитная конструкция, но часть обеспечивающих инструментов появляется значительно раньше перехода. Позднее в экипировке возникает Andvarius: предмет, который предлагает обменять сопротивления на увеличение rarity. Поэтому развитие этого персонажа полезно читать как последовательность задач: **освоить доступную атаку, собрать обеспечение другого боевого режима, перестроить защиту и выделить бюджет на добычу**. Последняя формулировка — объяснение наблюдаемой конструкции; прямого рассказа игрока о целях у нас нет.

Материал: **Atlas_BaneofSSF**, аккаунт `Atlas2346-3844`, Forbidden Rites **SSF**, Mercenary / Witchhunter. Четыре сохранения дают четыре различных XML. [Карточка коллекции][card] и [полное evidence][evidence] сохраняют исходные назначения, все группы, текст предметов, конфигурацию, хеши и определения механик. База исследования — `079e2c40b5bf3d9d1b616eaafd896d78af12e94c`; raw побайтно совпадает также с `9ed75b79767f4005a4f23b9d210de1ec4e269972`.

Все механические объяснения относятся к **PoB 2 v0.24.0**, tree `0_5`, upstream `473b801a0c64ab8d735f92077334e49134c4c8c5`. Точный игровой патч сохранений неизвестен. Time Machine задаёт отметки лиги, не время `/played`; SSF не устанавливает пустое хранилище, рецепт изготовления или обстоятельства получения вещи.

## Что действительно изменилось между четырьмя состояниями

| Снимок | Уровень | Выбранная группа XML | Комплект | Соседние инструменты |
|---|---:|---|---|---|
| [Hour12][h12] | 30 | Lightning Spear 7/10, группа 5 | 1: spear + sceptre | Уже есть второй talisman, Rend и Devour; Lightning Spear поддержан Minion Pact I. |
| [Day1][d1] | 39 | Glacial Lance 8/0, группа 8 | 1: spear + sceptre | Lightning Spear сохранён; прежний talisman и Devour остаются. |
| [Week1][w1] | 82 | Oil Barrage 18/20, группа 6 | 2: talisman | Rend, Devour, Lingering Illusion, Ferocious Roar / Infernal Cry и Berserk образуют новое окружение. |
| [Latest][latest] | 87 | Oil Barrage 19/20, группа 7 | 2: talisman | Меняются поддержки и восстановление; появляются Sorcery Ward, Voltaic Barrier, Andvarius. |

В таблице записаны raw-уровень/качество камня. Группы XML и выбор `mainSocketGroup` описывают сохранённый расчётный контекст. Они не восстанавливают частоту нажатий и не доказывают, что игрок полностью отказался от других кнопок. Все четыре снимка используют SkillSet / ItemSet / Spec / ConfigSet 1; с Week1 выбран второй оружейный комплект. [Проекции][evidence]

## Ранняя вспомогательная функция может подготовить поздний основной режим

На уровне 30 рядом с Lightning Spear стоит скипетр с выданным Skeletal Warrior. Поддержка **Minion Pact I** требует достаточно здоровья у миньона, отнимает объём, соответствующий 100% maximum Life пользователя, и обещает 30% more Damage поддержанному навыку. Это объясняет, зачем атакующему копьём персонажу может быть нужен миньон. В закреплённой реализации бонус проверяется через `MinionPresenceCount`; достаточность здоровья и восстановление до следующего использования не моделируются этим одним счётчиком. Наличие скелета ещё не устанавливает устойчивый цикл расходования его жизни. [Minion Pact][pact] · [Hour12][h12]

Ранний **Ghostwrithe** переводит 35% Maximum Life в ES. В сочетании с ценой Minion Pact это предлагает ещё один вопрос: уменьшает ли такой перенос Life требуемый запас здоровья скелета, сохраняя часть защиты игрока в ES? Это гипотеза о взаимодействии двух объявленных правил, а не проверенный ресурсный цикл или установленная причина выбора нагрудника. Одиночное значение MinionPresenceCount её не разрешает. [Предмет и состояние][h12] · [Точная база цены][pact-price]

Тот же снимок уже содержит **Rend + Prolonged Duration I** и **Devour + Charge Profusion I** во втором комплекте. Магический `Wicked Cinderbark Talisman of Ease` имеет одинаковый полный текст и Unique ID в Hour12 и Day1. Таким образом, будущая форма Wyvern присутствует ещё при выбранных spear-навыках. Поздний переход не начинается с появления абсолютно всех её частей одновременно.

У этого наблюдения несколько объяснений: ранняя подготовка будущего основного навыка, постоянное использование полезной вспомогательной формы, экспериментирование либо оставшиеся в экспорте группы. Сохранения подтверждают доступный набор, но не выбирают одно объяснение за автора. Особенно важно, что [Rend][rend] **потребляет** Power Charge ради временного Lightning-бафа, тогда как [Devour][devour] **производит** Power Charges и восстановление жизни при поглощении трупа или доступного для добивания врага. Продление Rend способно уменьшить частоту обновления бафа; фактическую передачу бафа между комплектами и его долю времени мы здесь не проверяли.

## Сохранённое копьё продолжает другую работу

Между Week1 и Latest `Dire Edge, Branched Spear` сохраняет полный текст, включая два Soul Core of Citaqualotl, +3 к Projectile Skills, добавленный elemental damage и +20 Dexterity. Главная замена оружия происходит во **втором** комплекте: `Wild Knell, Ashbark Talisman` уступает место `Wildwood Warden, Thunder Talisman`. У нового talisman сильнее Lightning-добавка, есть elemental attack scaling, Life on hit и Mana on kill. Это наблюдаемое распределение улучшений; стоимость и способ получения неизвестны. Новый **Prism of Belief** даёт +2 именно Herald of Thunder Skills: уникальный самоцвет усиливает отдельную часть набора, а не уровень выбранного Oil Barrage. [Предметы][evidence]

Дерево тоже разделяет функции. В WeaponSet1 находятся, например, Focused Thrust, Precise Point, Roll and Strike, Spray and Pray и Run and Gun. Для WeaponSet2 выделены другие узлы, включая Overwhelm, Catapult, Colossal Weapon и Alchemical Oil. Часть состава меняется между двумя поздними снимками. Сумма всех ID не равна одновременно работающему набору свойств: нельзя прибавлять spear-бонусы и бонусы второго комплекта к одной атаке. [Дерево][tree] · [Назначения специализаций][evidence]

Это существенно и для уникальных скипетров. Week1 содержит The Dark Defiler, Latest — **Guiding Palm of the Mind**, но они назначены в `Weapon 2` **первого** комплекта. Oil Barrage требует Talisman; выбранный второй комплект имеет talisman и пустой `Weapon 2 Swap`. Talisman является двуручным типом. Поэтому его расчёту нельзя автоматически приписать +25% damage as Lightning или Shrine-эффект Guiding Palm. Поддержанный Purity of Lightning всё же присутствует среди enabled-групп экспорта; одновременную доступность этого item-granted бафа и Wyvern-атаки нужно проверять отдельно. [Правила комплектов][sets] · [Тип оружия][weapons] · [Oil Barrage][oil]

## Заряд меняет функцию навыка, а не только его коэффициент

Oil Barrage в source имеет **Base, Oil Ground и Empowered** stat sets. Обычный режим создаёт Oil Ground; расход Power Charges открывает sustained channel электрифицированных снарядов, который Oil Ground уже не создаёт. Последовательный выпуск снарядов допускает несколько попаданий по одной цели. У empowered-режима описано расходование Power Charge через 1500 ms; качество обычной версии относится к Exposure. Поэтому нельзя бесшовно объединять все свойства двух режимов в одну постоянную атаку. [Oil Barrage][oil]

В обоих поздних XML отдельный `statSetIndex` у камня отсутствует. Загрузчик при отсутствии поля выбирает индекс 1. Нативный контроль Latest подтвердил **OilBarragePlayer, Base / stat set 1**, эффективный уровень 21 при raw-уровне 19. Выставленное `usePowerCharges=true` само по себе не является выбором Empowered stat set и не доказывает постоянное пополнение заряда. [Загрузчик выбора][selection] · [Конфигурация][evidence] · [Нативный протокол][native]

| Инструмент | Возможная функция по source | Условие и ограничение |
|---|---|---|
| Devour + Charge Profusion | Power Charge и восстановление при поглощении; II добавляет шанс дополнительного заряда и случайного типа. | Нужен труп или подходящая цель для добивания; отдельная цена маны и действие. |
| Lingering Illusion + Charge Profusion | Альтернативный источник Power Charge. | После dodge roll копию должен уничтожить враг, затем требуется подобрать Remnant. Одного переката недостаточно. |
| Rend + Prolonged Duration | Lightning-баф с более редким обновлением. | Потребляет тот же Power Charge, который нужен Oil Barrage. |
| Rage III на Rend / Devour; Raging Cry | Источники Rage для Berserk и прочего масштабирования. | Нужны попадания либо monster Power для warcry; сохранённое Rage=30 не задаёт временную модель. |
| Два Valako's Roar | Frenzy Charge при срабатывании charm. | Условие — получение Lightning damage от Hit и доступность зарядов charm; Frenzy не подменяет Power. |

Источники: [Devour][devour], [Lingering Illusion][illusion], [Rend][rend], [поддержки и их определения][evidence]. У Ferocious Roar внутри находится Infernal Cry: source прямо различает собственный roar и запуск вложенного human-form warcry. Суммировать все описанные эффекты обоих режимов без проверки нельзя. [Ferocious Roar][roar]

Есть полезный отрицательный результат: **Perpetual Charge записан на Spear Stab**. Поддержка требует `ConsumesCharges`, а закреплённое определение `MeleeSpearOffHandPlayer` такого типа не имеет. Эта строка экспорта не подтверждает экономию зарядов Oil Barrage. Причиной могут быть особенности экспортированных default-атак, расхождение с исторической реализацией или неработающая связь; намерение и ошибка игрока отсюда не следуют. [Требование Perpetual Charge][perpetual] · [Spear Stab][stab]

## Частота снарядов не описывает весь цикл использования

Week1 и Latest сохраняют **Nova Projectiles I + Hit and Run + Salvo**. Первый меняет направление выпуска на круговое. Hit and Run даёт 40% more Skill Speed, но доступность следующего использования требует перемещения на **10 метров**: source-константа 100 отображается с делением на десять. Это условие использования навыка, а не доказательство необходимости перемещаться после каждого снаряда поддерживаемого channel. Salvo накапливает до шести seals с объявленным интервалом 1000 ms, расходует их при использовании и добавляет снаряды в случайных направлениях. [Hit and Run][hitrun] · [Единицы расстояния][distance] · [Salvo][salvo]

В модели есть существенные границы. Hit and Run явно отображает Speed-множитель; литеральный поиск не обнаруживает преобразования ограничения перемещения в расчёт доступности. У Salvo отображены `HasSeals` и максимум, но его фиксированный interval и additional-projectiles-per-seal не имеют соответствующего преобразования в общей stat map. Расчёт SealCooldown использует другой параметр — `SealGainFrequency`. В сохранённых поздних кешах находятся `SealMax=6`, **`SealCooldown=0` и `TimeMaxSeals=0`**. Это согласуется с неполным представлением накопления в данной версии, а не с мгновенным восстановлением шести seals в игре. Результаты поиска с файлами и строками сохранены в evidence. [Stat map][seal-map] · [Расчёт seals][seal-calc] · [Поиск по source][evidence]

Между поздними снимками **Burgeon II** уступает месту **Ricochet II**, добавляется Rapid Attacks II. Burgeon по source усиливает channel со временем; Ricochet II даёт шанс chain от terrain. Это предлагает объяснение сменой приоритета с длительного channel на пространственное покрытие или поведение снарядов. Другая возможность — доступная поддержка или эксперимент. Столкновения с terrain, доля попаданий по одному врагу и реальная зачистка не рассчитаны. [Burgeon][burgeon] · [Ricochet][ricochet]

## Восстановление переезжает с доли урона на попадания

На Week1 два кольца дают **7.71% physical attack Life leech** и **6.21% physical attack Mana leech**. В Latest эти кольца заменены. Вместо этого talisman даёт 5 Life per enemy hit, а Rune of Accumulation на перчатках — ещё 3 Life и 1 Mana per enemy hit with attacks. Вторая схема опирается на частоту подтверждённых попаданий; первой нужен подходящий физический урон. Изменение состава elemental damage поэтому нельзя рассматривать отдельно от восстановления. [Тексты четырёх состояний][evidence]

Это обнаруживается даже через неоднозначно названные поля кеша. В Latest записаны Speed=10.1352, `LifeLeechGainRate=81.0816` и `ManaLeechGainRate=10.1352`. Получаются точные арифметические равенства **8 × 10.1352 = 81.0816** и **1 × 10.1352 = 10.1352**. В исходнике `LeechGainRate` действительно складывает `LeechRate` и `OnHitRate`. Следовательно, название поля не устанавливает наличие leech. Нативный readback Latest дополнительно подтвердил **LifeLeechRate=0, ManaLeechRate=0, LifeOnHit=8, ManaOnHit=1** для выбранного Oil Barrage. Числа не доказывают фактическую частоту попаданий, продолжительный sustain или условие «while Leeching» нового Voracious. Leech другого навыка остаётся отдельным вопросом. [Определение выходов][recovery] · [Нативный протокол][native]

Lavianga's Spirits в Latest назначена в **Flask 2** и помечена active. Её текст предлагает постоянный эффект ценой 71% reduced Amount Recovered; пояс содержит 26% increased Flask Mana Recovery rate. Это отдельный кандидат на обеспечение маны. Полный поток этого эффекта в данной сборке и история использования не измерены. Нельзя сравнить только `ManaRegenRecovery=34.7` с ценой channel=43 и забыть попадания, флакон, начальную цену 45 и остальные действия. Все эти числа здесь — кеш источника. [Latest][latest]

У Berserk есть цена жизни при поддерживаемом Rage. Поздние кеши показывают отрицательный `LifeRegenRecovery`: −47.21 на Week1 и −14.16 на Latest. В описанном цикле восстановление при попадании, поглощение цели, флакон и восстановление после убийства решают разные ситуации; безопасное ожидание между врагами не следует из сильного восстановления во время атаки. [Berserk][berserk]

## Новая защита позволяет по-другому оценить стоимость добычи

| Кеш выбранного контекста | Week1 | Latest |
|---|---:|---:|
| Life / ES | 1697 / 26 | 1412 / 26 |
| Evasion / Armour | 5250 / 2739 | 6411 / 305 |
| Fire / Cold / Lightning Resistance | 49 / 55 / 75 | 63 / 75 / 75 |
| Physical / Fire MaximumHitTaken | 2034 / 3320 | 3606 / 8940 |
| Spirit / свободный Spirit | 146 / 26 | 154 / 9 |

Это сравнение кешей разных сборок, а не изолированный опыт. Latest получает **Obsessive Rituals**: 50% less Armour/Evasion и Sorcery Ward. У самой Sorcery Ward база барьера составляет 30% Armour + Evasion. Новый **Ceremonial Ablution** разрешает этому барьеру принимать также Physical и Chaos damage от Hits. Амулет с прежним Unique ID получает anoint **Beastial Skin** — 100% increased Evasion от тела; само тело меняется на Swiftstalker Coat с 1779 displayed Evasion. Так защита распределяется между избеганием попаданий и восстанавливаемым барьером. Цена — снижение обычных Armour/Evasion и зависимость от состояния барьера. [Пассивы][tree] · [Sorcery Ward][sorcery]

Одновременно исчезают прежние обычные +Life-модификаторы шлема, нагрудника и перчаток. Строки `Bonded` на рунах требуют отдельного разрешающего свойства и не являются безусловной компенсацией: Item / CalcSetup обрабатывают их отдельно. Поэтому падение Life нельзя приписать одному Andvarius, а исчезновение большого Armour не означает само по себе ухудшение всех защитных задач. [Предметы][evidence] · [Обработка Bonded][bonded]

### Контроль конкретной цены Andvarius

Andvarius в Latest даёт **9% + 68% increased Rarity of Items found**, +10 Dexterity и **−20% ко всем elemental resistances**. Это 77 процентных пунктов указанной item-stat; число не является вероятностью уникального предмета, множителем всей добычи или прибавкой дохода в час. У персонажа уже есть rarity на других предметах, поэтому находка состоит в изменении допустимого обмена свойств, а не в доказанном первом интересе к добыче.

**Проверено нативно в закреплённой модели:** руководитель исследования выполнил четыре свежих запуска — исходный Latest и вариант с удалением только строки `-20% to all Elemental Resistances`, затем повтор каждого. Все остальные свойства Andvarius, конфигурация, оружейные специализации и 140 исходных узлов сохранены. Оба полных повторных readback идентичны первым запускам; все записанные числовые выходы конечны. [Протокол][native]

| Новый нативный расчёт | Исходная отрицательная строка | Только строка удалена |
|---|---:|---:|
| Fire: total / effective / overcap | 63 / 63 / 0 | 83 / 75 / 8 |
| Cold: total / effective / overcap | 82 / 75 / 7 | 102 / 75 / 27 |
| Lightning: total / effective / overcap | 128 / 75 / 53 | 148 / 75 / 73 |
| Fire MaximumHitTaken | 8870 | 12671 |
| Cold / Lightning MaximumHitTaken | 12671 / 12671 | 12671 / 12671 |
| Physical / Chaos MaximumHitTaken | 3578 / 3535 | 3578 / 3535 |

Life 1412, Armour 305, Evasion 6411, Runic Ward 95, общий барьер Sorcery Ward (`sharedAegis`) 2015, Spirit 154 / свободно 9 и выбранный CombinedDPS 86232.498989287 одинаковы. Расчётное поле rarity также неизменно. У Fire максимальное выдерживаемое попадание выросло примерно на **42.85%**; для Cold/Lightning в этом сценарии изменился запас сверх максимального сопротивления, а обычный максимум попадания сохранился. Таким образом, одинаковая отрицательная строка распределяет цену неравномерно между защитами.

Это цена одного недостатка в конкретном состоянии. Опыт не создаёт доступное кольцо, не сравнивает Andvarius с лучшим редким предметом и не проверяет возврат вложений в добычу. Поведение при истощённом барьере, иной вражеской угрозе или изменении сопротивлений требует другого контекста.

**Нормализация импорта раскрыта отдельно.** Source содержит 19 групп, а после объединения legacy/item-granted записей модель оставляет 16: выбранный Oil Barrage с теми же камнями переходит из raw-группы 7 в native-группу 6. Default / granted Spear Throw и Sorcery Ward / Purity проходят согласование источников; Purity of Lightning получает модельный уровень 14 вместо raw 18. CalcSetup сохраняет объект выбранной группы при удалении дубликатов, поэтому изменение индекса не является сменой исследуемого навыка. В обоих вариантах проверены OilBarragePlayer, Base stat set 1 и weapon set 2. [Объединение групп][normalization] · [Полные socketGroups и выходы][native]

Новый readback не воспроизводит весь старый кеш: например, Fire MaximumHitTaken исходного варианта равен 8870 вместо сохранённых 8940; Int=81 при **native ReqInt=80**, тогда как raw ReqInt=106. Dexterity 125 при ReqDex 147 остаётся зазором. Поэтому исторические числа и результаты опыта в таблицах не смешаны, а полная легальность сборки не заявлена.

Raw также показывает ограничения перехода: Fire Resistance 63 и зазоры требований в двух поздних состояниях. SSF не объясняет, были ли эти сохранения временными, служили ли они отдельной задаче либо часть расхождений связана с экспортом и его модельной интерпретацией. Вывод «игрок успешно окупил риск» потребовал бы маршрута, времени убийства, смертей и наблюдения добычи.

## Необычные поддержки могут выполнять побочную функцию

На Latest **Armour Demolisher I** стоит в Sorcery Ward и Berserk. У этих навыков не видно собственного Armour Break, который объяснил бы обычную пользу поддержки. При этом в дереве появляется **Crystallised Immunities**. Source связывает иммунитет к Ignite с красными поддержками: CalcSetup сравнивает число красных с зелёными и синими по отдельности. Статическая проекция даёт **19 красных, 13 зелёных, 7 синих и одну белую**. Это наибольший из трёх учитываемых цветов, а не требование более половины всех сокетов. [Правило цвета][colors] · [Узел][tree]

Так возникает объяснение вторичной функцией «цветового наполнителя». Оно выдерживает не все проверки: удаление обеих Armour Demolisher оставляет **17 > 13 и 17 > 7**, то есть они не необходимы для наблюдаемого преимущества красного цвета. Нативный readback подтвердил 19 / 13 / 7, `majorityRedSupports=true` и `igniteImmune=true` в проверенной модели. В коде также оставлено ограничение подсчёта: учитываются поддержки обоих weapon sets. Следовательно, можно сохранить подтверждённый модельный иммунитет, гипотезу о роли наполнителя и полезный контрпример, но нельзя приписать автору обязательную хитрость или объявить соответствие живой игре доказанным этим подсчётом. [Readback][native]

Ещё одна поздняя функция — **Voltaic Barrier + Fortress II + Efficiency II**. Source описывает проходящие через стену снаряды как получающие дополнительную Lightning-функцию; Fortress делает стену круговой ценой собственного hit damage и area, Efficiency снижает стоимость. Навык тратит **Runic Ward**; 31 Ward на перчатках и 64 на ботинках относятся к этому ресурсу, отдельно от Sorcery Ward. Сам Voltaic Barrier не допускает Talisman в списке оружия, поэтому связке нужны подготовка другим комплектом и проверка сохранения стены после смены. Она предлагает исследовать геометрию и подготовку, а не выбирать между навыками только по собственному DPS. Реальный цикл здесь не воспроизведён. [Voltaic Barrier][voltaic] · [Fortress II][fortress] · [Efficiency II][efficiency]

## Что переносится на другие сборки

Эта история показывает четыре полезных направления поиска: обеспечивающая кнопка может появиться раньше основного навыка; одна и та же запись ресурса может скрывать разные способы восстановления; сильная побочная функция может требовать другого комплекта; новые предметы могут обслуживать цель добычи при отдельном бюджете защит и требований. Все четыре направления полезны даже без утверждения о первоначальном замысле автора.

Самостоятельная карточка: [бюджет защиты при выборе экипировки для добычи](../techniques/loot-budget-tradeoff.md). Для продолжения именно этой истории прежде всего нужны законные одновременные состояния комплектов, временной цикл Power Charges / перемещения / seals и практическое сравнение добычи при сопоставимой выживаемости. Новое число общего DPS этих вопросов не закрывает.

[card]: ../collections/2026-12-11-league-closeout/cards/forbiddenritesssf--43c1055c6a7f.md
[evidence]: evidence/atlas-ssf-progression.json
[h12]: https://github.com/telldrasilo/PoB-Lab/blob/9ed75b79767f4005a4f23b9d210de1ec4e269972/research/build-encyclopedia/collections/2026-12-11-league-closeout/captures/damage/ssf_witchhunter_atlas__hour-12.pob.txt
[d1]: https://github.com/telldrasilo/PoB-Lab/blob/9ed75b79767f4005a4f23b9d210de1ec4e269972/research/build-encyclopedia/collections/2026-12-11-league-closeout/captures/damage/ssf_witchhunter_atlas__day-1.pob.txt
[w1]: https://github.com/telldrasilo/PoB-Lab/blob/9ed75b79767f4005a4f23b9d210de1ec4e269972/research/build-encyclopedia/collections/2026-12-11-league-closeout/captures/damage/ssf_witchhunter_atlas__week-1.pob.txt
[latest]: https://github.com/telldrasilo/PoB-Lab/blob/9ed75b79767f4005a4f23b9d210de1ec4e269972/research/build-encyclopedia/collections/2026-12-11-league-closeout/captures/damage/ssf_witchhunter_atlas__latest.pob.txt
[tree]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.json
[oil]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L14376
[pact]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L6993
[rend]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/other.lua#L13835
[devour]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L3685
[illusion]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L14475
[roar]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L5316
[sets]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcSetup.lua#L1253
[weapons]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/Data.lua#L624
[selection]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Classes/SkillsTab.lua#L349
[perpetual]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L7284
[stab]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/other.lua#L16915
[hitrun]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L2533
[distance]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/StatDescriptions/gem_stat_descriptions.lua#L18924
[salvo]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L5032
[seal-map]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/SkillStatMap.lua#L2326
[seal-calc]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcOffence.lua#L1291
[burgeon]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L1174
[ricochet]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L4952
[recovery]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcOffence.lua#L4941
[berserk]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L1438
[sorcery]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/other.lua#L16791
[bonded]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Classes/Item.lua#L2232
[colors]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcSetup.lua#L2549
[voltaic]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/other.lua#L20387
[fortress]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L5023
[efficiency]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L2751
[native]: evidence/atlas-andvarius-native.json
[normalization]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcSetup.lua#L1867
[pact-price]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/StatDescriptions/gem_stat_descriptions.lua#L26134
