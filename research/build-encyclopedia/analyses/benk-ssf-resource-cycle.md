# Benkddbssf: миньон как запас Life и источник событий

У позднего Benk волки интересны прежде всего сочетанием функций: они могут отдавать Life для Minion Pact, принимать часть ударов по игроку, взрываться на Low Life и создавать событие для Cast on Minion Death. Это объясняет состав поддержек содержательнее, чем оценка собственного DPS стаи. Однако наличие всех компонентов ещё не доказывает работающую последовательность: расход Life, Low Life, смерть и убийство постоянного миньона — разные условия. Нативный опыт подтвердил условное усиление одного Lightning Warp и одновременно обнаружил ограничение модели: при рассчитанном запасе Life компаньона автоматический счётчик Presence остаётся нулевым.

**Материал:** Benkddbssf, аккаунт `watafak301-5413`, Runes of Aldur SSF, линия `runesofaldurssf--b8f731202755`. Два захвата дают два различных XML: `week-1` и `latest`. Исследование выполнено от `68c564e2f87bc8c8141577ef7d9bb02e05b1e9bc`; исходные файлы совпадают с корпусом `9ed75b79767f4005a4f23b9d210de1ec4e269972`. [Карточка персонажа](../collections/2026-12-11-league-closeout/cards/runesofaldurssf--b8f731202755.md), [полная проекция и источники](evidence/benk-ssf-resource-cycle.json).

Механические утверждения относятся к закреплённому PoB 2 v0.24.0, `473b801a0c64ab8d735f92077334e49134c4c8c5`, дерево `0_5`. Точный исторический патч этих экспортов неизвестен. Источник модели, кеш экспорта, новый расчёт и предположение о действиях игрока далее разделены. SSF описывает режим; доступный тайник, найденные предметы и порядок изготовления неизвестны. Метки снимков не являются временем `/played` и не устанавливают момент перехода.

## Что действительно сменилось

В обоих состояниях выбран Infernalist. Меняется не только основной навык, но и способ получения условий для дополнительных эффектов. Раннее состояние располагает трупами, Pin, Ignite и Cast on Elemental Ailment. Позднее добавляет постоянную стаю, два применения Minion Pact, отдельные Arc под Cast on Minion Death и Cast on Critical, а также Pyromantic Pact. Между этими снимками могли существовать промежуточные варианты; одновременное присутствие поздних вещей не доказывает, что все они требовались для самого переключения.

| Свидетельство XML | Week 1 | Latest |
|---|---|---|
| Уровень персонажа | 88 | 100 |
| Выбранная группа | 3: Detonate Dead, сырой уровень 7, качество 20 | 5: Lightning Warp, сырой уровень 20, качество 21, corruption `+1` |
| Основной набор оружия | Chiming Staff | Galvanic Wand + Shrine Sceptre |
| Характерные новые группы | Bone Cage, DD, Blasphemy, CoEA → Frost Wall | Wolf Pack, CoMD → Arc, CoC → другой Arc, Orb of Storms, Ball Lightning |
| Восхождение, важное для вопроса | Bringer of Flame, Demonic Possession | Demonic Possession, Pyromantic Pact, Grinning Immolation, Mastered Darkness |
| Life / ES, **кеш** | 1635 / 3754 | 1496 / 8296 |
| Mana / цена выбранного навыка, **кеш** | 839 / 84.48275862069 | 920 / 361 |
| Spirit / свободный Spirit, **кеш** | 100 / **−55** | 287 / 1 |

Назначения слотов, обе специализации оружия, все группы, уровни, качество, corruption и конфигурация сохранены в [JSON](evidence/benk-ssf-resource-cycle.json). Значения в таблице не являются новым сопоставимым расчётом прогрессии. В раннем XML сохранён `CombinedDPS=167108.56182363`, в позднем — `CombinedAvg=150507.05403513`; отличаются навык и смысл поля. Из этих чисел нельзя получить процент изменения урона. Отрицательный свободный Spirit раннего кеша оставлен как ограничение свидетельства, без молчаливого отключения групп.

Ранний набор уже позволяет поставить вопрос о событийном уроне. Bone Cage способен создавать Pin, а Bone Shrapnel на DD срабатывает при убийстве закреплённого врага и сам Pin накладывать не может. Это совместимые роли «создать условие» и «использовать условие», но порядок реальных действий не записан. Bringer of Flame расширяет вклад урона в Ignite; Fiery Death на DD зависит от Ignite и смерти. Bone Shrapnel не следует описывать как потребителя кристаллов Frost Wall или костяных конструкций. [Bone Cage][bone-cage], [Bone Shrapnel][bone-shrapnel], [Fiery Death][fiery-death]

Сырой DD 7-го уровня также не означает, что игрок намеренно остановил его прокачку. В закреплённом определении у DD есть физическая составляющая от Life трупа, но её коэффициент тоже меняется с уровнем; это не фиксированный независимый от уровня процент. Чтобы объяснить выбор уровня экономией стоимости, понадобилось бы сравнить доступные альтернативы и эффективный уровень в том же состоянии. Здесь установлен только низкий уровень исходного камня. [Detonate Dead][dd]

## За что может отвечать одна стая

В поздней группе 10 установлен Wolf Pack 17/23 с corruption `+1`, Minion Instability, Minion Mastery, Deathmarch и Romira's Requital. Явно выбраны `WolfMinion` и первая его часть; XML содержит `count=1`. Источник описывает **всю стаю как одного Companion для соответствующего лимита**, а не как одного волка. В нативной загрузке эффективный уровень Wolf Pack равен 19. В определении навыка базовый размер стаи при 17-м уровне — 5, при 19-м — 6, качество добавляет отдельное свойство. Эти данные не дают наблюдаемого числа живых волков или правила округления в исторической игре. [Wolf Pack][wolf-pack], [Wolf Companion][wolf]

| Компонент позднего набора | Способность по закреплённому источнику | Условие, которое нельзя пропустить |
|---|---|---|
| Minion Pact I у Warp и Orb of Storms | При использовании поддержанного навыка отнять у подходящего миньона Life в размере 100% **максимального Life игрока**, получив 30% more damage | Нужен ближайший подходящий миньон с Life, достаточным для полного расхода; это не LifeCost игрока |
| Romira's Requital у Wolf Pack | 30% less максимального Life миньонов; 10% Hit Damage, который иначе получил бы игрок, принимается компаньоном; описан Recoup игроку | Нужны существующий повреждаемый компаньон и удар; наличие поддержки не доказывает постоянную доступность буфера |
| Minion Instability | Взрыв при достижении Low Life; базовый Fire Damage зависит от максимального Life миньона | Low Life не равен любому уменьшению Life; частота взрывов отдельно не рассчитана |
| Deathmarch | После смерти поддержанного миньона восстановить Life ближайшим союзным миньонам и снять с них ailments | Не создаёт смерть. Восстановление составляет 25% Life поддержанного миньона по тексту источника, не 25% максимального Life получателя |
| Cast on Minion Death → Arc | Набирать Energy, когда **убит постоянный миньон**, и запускать помещённые заклинания при заполнении | Нужны подходящий тип смерти, Energy, уровень/Power миньона и достижение порога; сильно недокачанные миньоны штрафуют генерацию |

Основания таблицы: [Minion Pact][pact], [точная база расхода][pact-text], [Romira][romira], [Minion Instability][instability], [Deathmarch][deathmarch] и [описание её восстановления][deathmarch-text], [CoMD][comd]. Все четыре поддержки стаи совместимы с её заявленными типами в закреплённом источнике. Pact допускает самостоятельно используемые повреждающие навыки, исключая Triggered, UsedByProxy и Persistent; Lightning Warp и Orb of Storms в этих группах подходят. Это не проверка полной законности всех включённых групп.

**Гипотеза о функции:** стая может обслуживать урон игрока и его защиту, а её потеря — становиться полезным событием. Состав поддержек делает такую интерпретацию правдоподобной. Но остаются альтернативы: волки могли быть прежде всего защитным компаньоном, а смерть — дополнительной выгодой; отдельные компоненты могли быть экспериментом или переходным состоянием. Объяснения автора в корпусе нет.

У Romira обнаруживается содержательный конфликт, который стоит проверять вместо лозунга «меньше Life миньона всегда лучше». При фиксированном расходе Pact уменьшение максимального Life облегчает пересечение Low Life, но сокращает запас для следующего полного расхода и перенаправленных ударов. Оно также уменьшает базу взрыва Instability, равную 15% максимального Life, и меняет Life, от которого описано восстановление Deathmarch. Смерть одного юнита при этом может лечить остальных и отдалять их следующее достижение Low Life. Направление общей пользы зависит от фактического выбора цели, распределения повреждений и восстановления стаи. [Определение взрыва][minion-explosion]

## Малый опыт: работает ли Pact и какое условие он действительно читает

Вместо симуляции всей предполагаемой ротации выполнен контроль выбранного Lightning Warp: автоматическое число миньонов или явно заданное Presence=1, в каждом случае Minion Pact включён или выключен. Для двух существенных состояний с включённым Pact сделаны свежие полные повторы. **Всего шесть нативных запусков**. Менялись только `enabled` у `SupportMinionPactPlayer` группы 5 и, в двух сценариях, явный `multiplierMinionsInPresence=1`. Pact у Orb of Storms не трогали. [Полный протокол и readback](evidence/benk-minion-pact-native.json)

| Число миньонов для условия | Pact у Warp | Прочитанный Presence | Оценённый more Pact | `AverageHit` выбранного Warp |
|---|---|---:|---:|---:|
| Автоматически | Выключен | 0 | 1 | 91075.23125 |
| Автоматически | Включён | 0 | 1 | 91075.23125 |
| Явно 1 | Выключен | 1 | 1 | 91075.23125 |
| Явно 1 | Включён | 1 | 1.3 | 118397.800625 |

Поддержка добавляет ровно ×1.3 к проверенному `AverageHit` только вместе с подходящим счётчиком. Одного включённого камня недостаточно. Оба полных повторных readback совпали, включая данные за пределами этой таблицы. `CombinedAvg` при этом меняется с 150507.05403513 до 200143.81976728: это другое составное поле, и его отношение не следует подменять ×1.3. Ни одно из этих полей не объявляется DPS всей ротации с волками, Arc и восстановлением.

Контекст совпал во всех шести запусках: исходные 150 ID дерева, обе специализации оружия, выбранный набор 1, группа 5, `LightningWarpPlayer`, stat set 1, все назначенные вещи и исходная связка с единственным разрешённым переключением поддержки. Эффективный Warp — 33/21, Life игрока 1496, Mana 920, ManaCost 361, Spirit 287/1. Показанные требования атрибутов выполнены: Str 74/70, Dex 88/80, Int 165/157. Нефинитных значений нет. Это достаточная проверка контраста, но не приёмка всей сборки. Шесть candidate XML SHA восстановлены из сырого XML без повторного вызова движка; проверки и хеши инструментов записаны в [сопроводительном JSON](evidence/benk-ssf-resource-cycle.json).

Самое существенное ограничение обнаружилось рядом с успешным контрастом. **Во всех состояниях `WolfLimit=0`, хотя модель рассчитывает Life Wolf Companion=1759, `TotalCompanionLife=1759` и 10% companion mitigation.** Это не свидетельство отсутствия волков в реальном бою. В закреплённом коде счётчик Presence строится через limit соответствующего миньона, тогда как Life компаньона вычисляется другим путём. Модель `WolfMinion` ссылается на `WolfLimit`; локальный поиск не обнаружил преобразования свойства размера Wolf Pack в этот limit. Отдельное старое свойство `number_of_wolves_allowed` преобразуется в `ActiveWolfLimit`, что не является доказательством заполнения `WolfLimit` данной стаи. [Подсчёт Presence][presence-count], [расчёт Life компаньонов][companion-life], [другая карта числа волков][other-wolf-limit]

Явная единица — **диагностическая предпосылка**, не восстановленная численность и не исправленный реальный билд. Сам Pact в этой версии проверяет `MinionPresenceCount >= 1`; для заявленного расхода Life не найден соответствующий путь применения. Поэтому даже успешный ×1.3 не устанавливает наличие достаточного Life у цели после предыдущего применения. Нулевая `LifeCost` игрока также не доказывает бесплатность расходования миньона. [Условный модификатор Pact][pact]

## Может ли один расход довести волка до Low Life

Для постановки следующего вопроса полезна ограниченная арифметика. Пусть `L` — максимум Life игрока, `M` — максимум Life выбранного миньона, `H` — его Life непосредственно перед применением. Источник Pact требует полного расхода `L`; источник модели устанавливает Low Life на 35% максимума. Если расход разрешён и между событиями нет лечения или дополнительного повреждения, условие после него: `H − L ≤ 0.35 × M`. Для полной цели `H=M` это означает `L ≥ 0.65 × M`, при отдельном выполнении требования полного расхода. Семантика точного равенства и смерти здесь не установлена. [Порог модели][low-life]

Числа нового расчёта дают конкретный условный пример: при полном подходящем запасе 1759 и расходе 1496 осталось бы **263 Life**, ниже порога **615.65**. Это показывает, почему гипотеза о Low Life заслуживает проверки. Однако 1759 — единственный смоделированный пул Wolf Companion; код не умножает его на наблюдаемое число живых волков. Мы не измерили, какого волка выбирает Pact, как учитывается стая, восстанавливается ли Life перед следующим действием и какой тип события создаёт Instability. [Расчётный пул][companion-life]

После этого ещё нельзя автоматически перейти к Arc. CoMD требует убийства постоянного миньона, получает Energy с зависимостью от Minion Power и штрафом за слишком низкий уровень, а затем должен достичь ёмкости. По исходному описанию база — 50 Energy, изменяемая Minion Power; это не «50 гарантированных Energy за каждый расход Pact». Нельзя также получить частоту Arc умножением предполагаемой стаи на частоту применения Warp. В просмотренном пути CalcTriggers нет обработчика CoMD, который замыкал бы последовательность death → Energy → trigger; отсутствующий обработчик не заменён ручным подсчётом. [Energy CoMD][comd-energy], [выбор обработчика триггера][trigger-handler]

Wolf Pack отмечен как восстанавливающийся постоянный миньон, а у модели есть базовое время восстановления и его модификаторы. Это возможность возврата функции, но не журнал времени до готовности в этой сборке. Для устойчивого цикла важно проверить паузу без пригодной цели Pact, восстановление после массовой потери и действие игрока в этот промежуток. [Признак восстановления][reviving-map], [расчёт revival time][revival]

## Смена ресурса не устраняет остальные расходы

На позднем дереве выделен Pyromantic Pact. Его текст заменяет максимум Mana удвоенным максимумом Infernal Flame, предписывает набирать Flame вместо расхода Mana, при заполнении получать Fire Damage и сбрасывать Flame; после паузы предусмотрено снижение Flame. Это отдельная система от **Demonflame** формы демона. Mastered Darkness снимает максимум именно Demonflame, а не задаёт постоянно максимальный Infernal Flame. В XML нет явных `inDemonForm` и `demonFormStacks`; закреплённые настройки по умолчанию выбирают Demon Form и 10 стаков. Этот контекст не доказывает длительность формы в бою. [Пассивы и конфигурация в проекции](evidence/benk-ssf-resource-cycle.json), [настройки Demon Form][demon-config], [сама форма][demon-form]

Нативный опыт продолжает показывать Mana=920 и ManaCost=361. В этой версии строки ключевого превращения Pyromantic Pact остаются неразобранными в ModCache; в просмотренных Modules не найден расчёт Infernal Flame. Поэтому 361 нельзя назвать измеренным расходом Flame, а 920 — проверенным его максимумом. Отдельно не моделируется указанным найденным путём self-Ignite от Grinning Immolation; это не утверждение об отсутствии каждого его другого модификатора. [Неразобранное превращение ресурса][pyromantic-cache], [self-Ignite][grinning-cache]

Другие расходы также имеют собственную природу. Extraction у Galvanic Field описывает sacrifice Life при использовании; Atalui's Bloodletting у Arc в CoMD переводит его Mana cost в Life cost. Расход Life миньона от Pact находится ещё в третьем месте. Одно название «замена маны» не позволяет зачеркнуть эти расходы или вычислить их порядок в исторической игре без отдельной проверки. [Extraction][extraction], [Atalui][atalui]

Поздняя Sacrosanctum содержит две строки Recoup Life, 20% и 16%, и перенос Life Recoup на ES. Blood of the Warrior добавляет отдельное условие Recoup во время эффекта флакона. Это может объяснять поиск восстановления после повреждений. Но в коде Recoup использует подходящее **Hit Damage**; нельзя считать любое уменьшение Life, sacrifice, drain или DoT одинаковым источником возмещения. Модель копирует соответствующее Life Recoup в ES, но её конечные проценты не означают непрерывный поток восстановления. Кеш содержит отрицательный `LifeRegenRecovery` в обоих состояниях; новое условие даёт `LifeRecoup=107` и `EnergyShieldRecoup=110`, без измерения входящих ударов и устойчивости. [Тексты предметов](evidence/benk-ssf-resource-cycle.json), [копирование Recoup в ES][recoup-es], [условия обработки повреждения][recoup-hit]

Поддержка Romira описывает 200% Recoup игроку от перенаправленного повреждения, однако для этой специальной строки не найдено преобразование в модель. В JSON сохранены результаты поиска и точные строки, включая отдельно неразобранный временный Recoup флакона. Обещание «волки полностью оплачивают Demon Form и Infernal Flame» было бы сильнее имеющихся данных. Нужен баланс реальных событий, времени и потерь, а не сумма процентов из разных описаний.

## Какие вспомогательные действия сохраняют смысл

Lightning Warp может выбрать целью собственный Ball Lightning. Поэтому установленная группа Ball Lightning предоставляет способ подготовить цель без ожидания подходящего врага; его создание всё равно требует отдельного действия и ресурса. По описанию Warp дополнительный Shocked Ground связан с выбором **врага**, поэтому его нельзя автоматически приписать каждому перемещению к снаряду. Вторая пара оружия — Widowhail и редкий колчан с Projectile Speed и уровнем projectile skills — совместима с гипотезой подготовки снарядов, но XML не записывает, в каком наборе игрок нажимал Ball Lightning и что сохранялось после переключения. [Lightning Warp][warp], [оба назначения оружия](evidence/benk-ssf-resource-cycle.json)

Arc в CoMD и Arc в CoC — разные группы. У второго стоит Eonyr's Thunder: он допускает Electrocute и запрещает Shock. Поэтому нельзя автоматически назначить ему роль источника Shock для подготовки Galvanic Field. У самой Galvanic Field стоит Elemental Focus, а её описание требует Shock для потребления подготовленного бафа; требуется другой подходящий источник события. Sione's Temper у CoMD Arc совместим с заявленными типами: закреплённый Arc имеет Spell, Projectile и Chains, а исключённого поддержкой типа ProjectilesNumberModifiersNotApplied у него нет. Это устанавливает совместимость по типам; накопление Wildshard-стаков, дополнительные снаряды и результат при срабатывании Arc здесь не рассчитаны. [Galvanic Field][field], [Eonyr][eonyr], [Arc][arc], [Sione][sione]

Remnants of the Kalguur и Explosive Transmutation предлагают другой условный маршрут — получение и подбор Remnants. Он зависит от событий и движения. Cannibalism на постоянных навыках требует убийств и не гарантирует восстановление на одиночной цели без дополнительных врагов. Ни эти группы, ни Orb of Storms не следует превращать в непрерывный автоматический фон только по флагу `enabled`. Полные определения сохранены в [источниках JSON](evidence/benk-ssf-resource-cycle.json).

## Что переносится в энциклопедию

**Установлено по XML и источнику:** один миньон может одновременно быть запасом для расхода, защитным компаньоном и кандидатом на событие. Эти функции способны конфликтовать по требуемому Life и времени доступности. **Проверено новым расчётом:** модельный more Pact зависит от счётчика Presence, а не от самого факта рассчитанного пула Life; условные 30% применяются только в подходящем состоянии. **Остаётся гипотезой:** игрок строил именно повторяемую последовательность Pact → Instability → CoMD, а её восстановление выдерживает реальные столкновения.

Следующий содержательный шаг — проверить один полный цикл на фактическом юните: текущий и максимальный Life перед применением, выбранную цель drain, достижение Low Life, тип смерти, Energy CoMD и время возвращения пригодной цели. Отдельно нужен режим без убийств и после потери стаи. Дополнительная настройка количества миньонов в PoB этого свидетельства не заменяет. Приоритет у исследования границ цикла, а не у ещё одного показателя пикового урона.

Переносимый приём оформлен в [карточке расходуемого миньона](../techniques/expendable-minion-roles.md). Он расширяет [распределение ролей миньонов](../techniques/minion-role-allocation.md): иногда полезность юнита связана с расходом или потерей его ресурса. Связь с [предпосылками боевого цикла](../techniques/action-cycle-prerequisites.md) — проверять первый запуск, продолжение и восстановление отдельно.

### Воспроизводимость и границы

В evidence сохранены оба XML-представления, 37 различных исходных текстов предметов, хеши raw/кода/XML/наблюдений, 84 определения навыков и поддержек и 24 хеша файлов закреплённого источника. Нативный отчёт имеет SHA-256 `fa005099f978ab520a9b79896008469b2f56508ceff388235717ff1e2d26c592`. Расчёты исполнял root; автор этого разбора выполнял чтение и реконструкцию входов без запуска native. Это авторская проверка согласованности, не независимое перекрёстное ревью. Исходные PoB не изменены. Результат относится к исследованию исторического корпуса, не к установленному MCP и не к полной проверке жизнеспособности билда в текущей игре.

[bone-cage]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L1545
[bone-shrapnel]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L979
[fiery-death]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L4782
[dd]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L5334
[wolf-pack]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L21319
[wolf]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Minions.lua#L913
[pact]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L6993
[pact-text]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/StatDescriptions/gem_stat_descriptions.lua#L26128
[romira]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L7705
[instability]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L6927
[deathmarch]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L2804
[deathmarch-text]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/StatDescriptions/gem_stat_descriptions.lua#L15803
[comd]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L2754
[minion-explosion]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/minion.lua#L1099
[presence-count]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcPerform.lua#L1346
[companion-life]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcPerform.lua#L3390
[other-wolf-limit]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/SkillStatMap.lua#L2611
[low-life]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/Data.lua#L243
[comd-energy]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/StatDescriptions/skill_stat_descriptions.lua#L15114
[trigger-handler]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcTriggers.lua#L1442
[reviving-map]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/SkillStatMap.lua#L2693
[revival]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcOffence.lua#L1614
[demon-config]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/ConfigOptions.lua#L354
[demon-form]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/other.lua#L4386
[pyromantic-cache]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/ModCache.lua#L8575
[grinning-cache]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/ModCache.lua#L6720
[extraction]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L4674
[atalui]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_str.lua#L462
[recoup-es]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcDefence.lua#L1855
[recoup-hit]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcDefence.lua#L3442
[warp]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L14342
[field]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L10227
[eonyr]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L2006
[arc]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L9
[sione]: https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L7944
