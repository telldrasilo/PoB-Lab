# Druid_seis: один пул маны для защиты, урона и запуска действий

11 декабря 2026. [Исходная история](../collections/2026-12-11-league-closeout/cards/forbiddenrites--ead20303cb0a.md), Forbidden Rites SC trade Shaman. Три сохранения, два различных XML: Day3/Day5 одинаковы, уровень 77; Latest — уровень 98. Исходная ревизия `a2f062beac745e2e944b2c2e0811a8de13de6bd8`. Не восстанавливаем отсутствующие стадии кампании и момент перехода.

**Доказательства:** [матрица EB/MoM](evidence/druid-seis-pool-mcp.json), [разные действия Cast on Critical и Zenith II](evidence/druid-seis-trigger-mcp.json), [структура и pinned источники](evidence/druid-seis-structure.json). Профиль подключённого MCP: PoB 2 v0.24.0, engine SHA 473b801a0c64ab8d735f92077334e49134c4c8c5, tree 0_5, patchCompatibility UNVERIFIED. Матрица состоит из трёх повторных запросов, проверены выбранные поля и точная разница всех native node IDs/modes. Четыре дополнительных ответа сохранены целиком, Comet baseline повторяет первое наблюдение, три контроля поддержек выполнены впервые. Равенство всех полей прежних ответов, независимое ревью, SHA установленного продукта, GUI и 1.0 не подтверждены.

## 1. Что сохранилось, а что перестроено

На 77 активны Spark 16/Q20, Cast on Critical с Comet 16/Q0, Mana Remnants с Clarity II, Arctic Armour, Thunderstorm, Frost Bomb, Elemental Weakness и другие вспомогательные действия. Gelid Staff, без назначенных уников. На 98 Spark 20/Q23 и Spell Totem 20/Q20 (оба с corruption +1) в одной группе; вместо Cast on Critical — тотемы, Archmage, Blasphemy с Temporal Chains, Blink. Frost Bomb, Arctic Armour и Mana Remnants остаются. Экипировка меняется на Runeseeker's Call, Rathpith Globe, Morior Invictus, Mageblood, Kalandra's Touch и специализированные самоцветы.

Сохранённые 110/131 узлов полностью сопоставились с ID pinned tree; это source mapping, не утверждение о равенстве нативных деревьев. В обоих явно выделены MoM 45918, EB 57513 и четыре Shaman notable: Sacred Flow 16204, Wisdom of the Maji 42253, Reactive Growth 58646, Avatar of Evolution 61983. На 98 дополнительно Ancestral Bond 45202 и Pain Attunement 55048. Weapon set 2 не используется в обоих исходниках.

| Cached показатель | Day3/5 | Latest |
|---|---:|---:|
| Выбранное действие | Comet | Spark (Spell Totem) |
| TotalDPS | 23484.65 | 7671774.69 |
| Life max / unreserved | 1479 / 1479 | 1763 / 247 |
| Mana | 3446 | 13736 |
| ES | 0 | 0 |
| Mana regen/s | 210.2 | 1217 |
| EHP | 11364.93 | 122592.97 |
| Physical max hit | 5565 | 15917 |
| Chaos max hit | 6937 | 49939 |
| Spirit / free | 190 / 19 | 315 / 77 |

Не считаем отношение DPS мерой прироста одного навыка. Смена выбранного эффекта и архитектуры велика; поздние поля только cached. При нативном раннем расчёте Life 1500 и Mana 3471 отличаются от cached 1479/3446; причина не изолирована. Все последующие ранние контроли используют только нативные числа.

## 2. EB и MoM: не обязательно брать оба сразу

[Eldritch Battery](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.lua#L125390) конвертирует maximum ES в maximum Mana, удваивает Mana Costs. [Mind Over Matter](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.lua#L104717) направляет урон сначала в Mana и уменьшает Mana Recovery Rate вдвое. Один ресурс одновременно обслуживает атакующие действия и защиту. Проверена полная матрица на одном Day3, Spark raw group 5, stat set 1, set 1, Pinnacle enemyLevel 82. Сняты только указанные keystone, очки не перераспределены. Все четыре состояния удовлетворяют возвращённым требованиям, прочие узлы/modes и выбранные камни сохранены.

| EB | MoM | Mana | ES | Spark TotalDPS | Mana/cast | Mana/s | Mana regen/s | Phys max hit | Chaos max hit | EHP |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| on | on | 3471 | 0 | 9819.62 | 139 | 345.51 | 211.7 | 5616 | 7001 | 11471.08 |
| on | off | 3471 | 0 | 9819.62 | 139 | 345.51 | 423.5 | 1710 | 2113 | 3461.40 |
| off | on | 2303 | 1045 | 9186.00 | 70 | 174 | 140.5 | 5478 | 6092 | 10549.59 |
| off | off | 2303 | 1045 | 9186.00 | 70 | 174 | 281 | 2885 | 2849 | 5235.19 |

Снятие MoM при сохранённом EB возвращает regen, но уничтожает большую часть защиты от одиночного удара: physical max hit −69.6%, EHP −69.8%. Урон Spark не меняется. Снятие только EB оставляет MoM и ES: физический max hit −2.46%, chaos max hit −13.0%, EHP −8.03%, selected DPS −6.45%, ManaCost −49.6%. При этом модельный дефицит непрерывного Spark до других источников и входящего урона снижается с 133.81 до 33.5 Mana/s. Это пример промежуточного варианта, где почти прежняя физическая защита может обходиться меньшим расходом. Не доказательство общей оптимальности: ES recharge, размер Mana до удара, специфические угрозы, фактическая частота действий и восстановление остаются важными. Удаление обоих даёт положительную простую разность regen−spam cost, но намного меньшие max hit. Не выбираем такой вариант только по sustain.

ManaOnKill 140 с EB и 94 без EB; в босс-сценарии без аддов этот источник не гарантирован. [Mana Remnants](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L15079) возвращает Mana с возможным overflow: условие смерти ailment-цели либо крит по такой цели (с интервалом), затем нужен pickup. Его вклад не измерялся во времени. В бою входящий урон конкурирует за тот же Mana, поэтому даже положительная разность стоимости и регена не доказывает сохранение защитного пула.

Отдельный контроль Zenith II на Spark: снятие не меняет TotalDPS 9819.62, но ManaCost 139→168, Mana/s 345.51→417.6. В pinned [Zenith II](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L8942) есть Mana cost Efficiency и условное усиление на Mana>90%. В данном контексте измерена полезность стоимости, не эффективность условного множителя. Не переносим вывод с Zenith I из Lichwryt (другие свойства поддержки).

## 3. Два действия в Cast on Critical и цена запуска

На Day3 Spark (raw group 5) — самостоятельный каст. Comet (group 6) — второй активный эффект группы Cast on Critical. Выбранный Comet имеет AverageHit 36981.57, TotalDPS 23484.65, Speed 0.63504, ManaCost 328, Mana/s 208.29. Это поле выбранного эффекта, не измеренная частота реального триггера. Группы Cost readback также содержат Frost Bomb 212, Thunderstorm 335, Elemental Weakness 745, Thrashing Vines 418, Firestorm 317. Например, одна установка Frost Bomb, Thunderstorm и curse плюс один Spark — 1431 Mana (из 3471 до восстановления), но такой порядок не доказан как ротация.

[Cast on Critical](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L2056) набирает Energy при crit, затем триггерит spell. [Boundless Energy II](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L1074) относится к генерации Energy (+45% increased); [Energy Retention](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L4263) даёт 35% шанс вернуть половину потраченной Energy. В выборе Comet эти поддержки помечены OTHER_EFFECT. Поочерёдное отключение каждой изменяет readback на DISABLED, но не меняет TotalDPS, AverageHit, Speed и ManaCost выбранного Comet. Отсутствие численного изменения этого эффекта не означает бесполезность поддержки — они адресованы мета-эффекту, а не самому hit. Не делаем вывода о реальной частоте или стоимости триггеров. Нужна модель источников критов, Energy threshold, возврата, частоты и ресурсов. Это дополнительный перенос уже описанного [разделения действий](../techniques/secondary-skill-as-carrier.md).

## 4. Поздняя архитектура: защитный пул становится атакующим ресурсом и порогом

В latest сохранены EB/MoM, а [Archmage](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L162) привязывает дополнительный Lightning damage и Mana Cost неканальных spells к maximum Mana. В [Rathpith Globe](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Uniques/focus.lua#L60) есть дополнительная Life Cost неканальных spells (6% maximum Life в pinned definition), скейлинг crit/damage от max Life с разными вариантами. Не устанавливаем точный вариант и роллы предмета, не выводим 138 LifeCost только из этого определения.

Atziri's Communion в Archmage-группе переводит резерв с Spirit на Life, Dialla's Desire изменяет level/quality/cost/reservation, рядом другие persistent supports. Pain Attunement (55048) изменяет Critical Damage Bonus в зависимости от Full/Low Life. Кеш LifeUnreserved 247/1763 = 14.01% показывает крайне малую доступную Life; точная декомпозиция Life reserve и состояние боевых эффектов не проверены. У исходника ReqDex 50 против Dex 42; успешный численный latest не получен, не называем легальным.

Shaman сохраняет [Sacred Flow](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.lua#L52920) — 40 Spirit за пустой доступный charm slot; в raw было два занятых charm slots, стало одно (наличие пустой XML-строки не доказывает разблокированный слот). [Wisdom of the Maji](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.lua#L97957) даёт benefits Bonded runes/idols. [Runeseeker's Call](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Uniques/wand.lua#L69) даёт The Stars Answer, 200% increased effect of socketed runes; фактические руны и их эффективные роллы не прочитаны. Это candidate архитектуры, в которой пустой слот полезен сам по себе, а оружие — носитель рун, а не только spell DPS. Не утверждаем аддитивность или мультипликативность всех бонусов. Пустой слот конкурирует с защитным/восстанавливающим charm, не бесплатная прибавка.

[Reactive Growth](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.lua#L127278) и [Avatar of Evolution](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.lua#L133251) дают условную адаптацию под входящие элементы, конверсию части physical damage taken и усиление Adaptations. Не считаем пять max hit доказательством постоянно накопленных адаптаций.

Отдельный порог: [The Stars Answer](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/other.lua#L18553) — item-granted buff с периодическими Starfall, базовый Mana cost 10000 и stat mana_required_to_activate_skill=10000. Maximum Mana в late cached 13736 превышает порог 10000, но актуальная Mana при нажатии, окончательная стоимость после EB/прочих модификаторов и длительность не установлены. Такой навык может конкурировать с защитным ресурсом и стартом тотемов; не обещаем его доступность из одного max Mana. В PoB источник Stars Answer также содержит собственный эффект без урона и отдельные триггеры. Не переносим его ноль на Starfall.

## 5. Почему 11568 Mana/s не означает, что этот билд невозможно поддерживать

В late raw group 8: Spell Totem + Spark, Rakiata's Flow, Execute III, Urgent Totems III, Vilenta's Propulsion. [Ancestral Bond](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/TreeData/0_5/tree.lua#L103326) снимает требование зарядов, удваивает лимит и назначает 75 Spirit на тотем. Cached ActiveTotemLimit 2, Spirit 315/free 77, 0 Power/Endurance Charges. Сам лимит не равен фактическому числу размещённых тотемов, и нельзя второй раз вычитать резерв уже учтённых объектов без установления модели.

| Cached поле | Значение |
|---|---:|
| Spark Speed | 3.1 |
| TotemPlacementTime | 0.22641509433962 s |
| ManaCost | 2619.1304347826 |
| LifeCost | 138 |
| ManaPerSecondCost | 11567.826086957 |
| LifePerSecondCost | 609.5 |
| ManaRegenRecovery | 1217 |
| LifeRegenRecovery | 17.6 |

Проверка арифметики: ManaPerSecondCost/ManaCost = LifePerSecondCost/LifeCost = 4.4166667 = 1/TotemPlacementTime, **не** 3.1. В pinned [CalcOffence](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcOffence.lua#L6203-L6223) per-second cost для skillFlags.totem вычисляется из placement speed (с учётом repeats), а не скорости урона тотема. Это согласованная реконструкция семантики кешированных полей, не новый нативный расчёт late. Значение 11568/s относится к непрерывному размещению в модельном контексте. Реальный расход зависит от фактической частоты размещения/замены, а не от количества Spark, которые выпускает уже созданный тотем. Источник не доказывает, что никаких дополнительных расходов нет.

При условии что cached single-placement cost применим к реальному нажатию игрока, две установки стоят 5238.26 Mana и 276 Life. Последнее превышает 247 unreserved Life до восстановления. При одном только cached regen возврат 2619 Mana занимает 2.15 s, возврат 138 Life — 7.84 s. Это исключительно арифметические оценки, без входящего урона, фласок, remnant, возможной смены контекста и cost semantics. Нельзя квалифицировать боевой цикл как sustain или невозможный только по этим величинам. Не выдаём модельную placement rate за требование непрерывного спама.

[Vilenta's Propulsion](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_int.lua#L8578) переносит inc/reduced cast speed на projectile speed, поэтому полезность cast speed может включать доставку снарядов помимо числа кастов. Данный source-only вывод требует отдельной численной проверки. У Frost Bomb стоит Brutality I; source [Frost Bomb](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_int.lua#L9025) накладывает Exposure пульсацией до детонации, поэтому снижение элементального hit может не уничтожить обеспечивающее действие. Это кандидат, не проверка применения саппорта и не установленный мотив игрока.

## 6. Граница и перенос

Late Spark group 8 в connected static experiment отказал POE2_EXPERIMENT_TREE_READBACK, item-granted TheStarsAnswerPlayer group 1 — POE2_EXPERIMENT_SKILL_IDENTITY, старый read-only импорт — POB2_NATIVE_STRUCTURE_UNSUPPORTED. Причина расхождения конкретных нативных узлов/identity не установлена. Voices/From Nothing и другие самоцветы присутствуют; по аналогии с прежними случаями нужны declared/granted/effective nodes и точные weapon modes, но не объявляем это доказанной причиной. Ничего не удаляли для прохождения проверок. Нет нативно принятых поздних DPS или sustain.

Две переносимые карточки: [общий защитный и атакующий пул](../techniques/shared-defence-action-pool.md) с нативной матрицей; [скорость размещения и расход во времени](../techniques/placement-cost-vs-uptime.md) с source-backed реконструкцией и cached evidence. Сначала определить действие/плательщика/частоту, затем сравнить доступную Life, Mana, Spirit, условия старта и запас после входящего удара. Следующая работа: независимый review новых материалов, полная identity сверка сложного late дерева, проверка ресурсного цикла двух тотемов, The Stars Answer, bonded runes/charms и адаптаций. Продолжение корпуса — другой HC SSF/SSF архетип; не переписываем исторический счётчик предыдущих проходов.
