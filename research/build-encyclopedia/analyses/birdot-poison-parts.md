# BirDoT: скорость яда, число стаков и выбор части навыка

11 декабря 2026. Runes of Aldur, SC trade, Acolyte of Chayula, уровни 93 и 96. Источники: [карточка и оригиналы](../collections/2026-12-11-league-closeout/cards/runesofaldur--1d892c5a82c7.md), [нативный протокол](evidence/birdot-poison-parts-mcp.json). Исторический профиль PoB 2 0.24.0 / tree 0_5, engine 473b801a0c64ab8d735f92077334e49134c4c8c5; точный игровой патч не квалифицирован. Это исследование механики, не рекомендация готового билда для 1.0.

## 1. Наблюдаемое изменение

Poisonburst Arrow остаётся в группе 5. Fork, Bursting Plague, Deadly Poison II и Bleed III сохраняются; в позднем снимке Escalating Poison заменён на Tacati's Ire. В выбранном контексте раннего снимка присутствует Widowhail, позднего — нет; позднее присутствует Megalomaniac. Роллы и индивидуальный вклад вещей здесь не изолированы. Сохранённый публичный список навыков показывает Eternal Rage и Herald of Plague на обеих стадиях; Tacati's Ire виден и в другой группе раннего снимка, поэтому нельзя утверждать, что игрок впервые получил этот Lineage при переходе. Время между снимками и стоимость покупки неизвестны.

| Показатель (одинаковые skill ID, stat set 2, weapon set 1; собственные сохранённые конфигурации) | week-18 | latest |
|---|---:|---:|
| Уровень персонажа / эффективный уровень камня | 93 / 29 | 96 / 27 |
| TotalDPS | 142716 | 182048 |
| CombinedDPS | 751559 | 1527173 |
| Speed | 2.244 | 1.9712 |
| Mana / стоимость в секунду | 698 / 215.424 | 713 / 165.5808 |
| Mana Regen в секунду | 50.3 | 47.1 |
| EHP | 119260 | 108546 |
| Physical maximum hit | 4294 | 4222 |
| Evasion | 63623 | 53262 |
| SpiritUnreserved | -100 | -100 |
| Str / требование | 112 / 157 | 88 / 157 |

Рост CombinedDPS приблизительно вдвое при уменьшении эффективного уровня камня, скорости атаки и EHP — вопрос о перераспределении бюджета, а не доказательство эффекта одной поддержки. Конфигурации разных стадий имеют разные digest и effective Presence (8 / 0); межстадийная разница не является контролируемым экспериментом. Ранние срезы кампании отсутствуют. Вся сборка не принята по требованиям и Spirit.

## 2. Почему число стаков не равно устойчивому урону

Закреплённый исходник [Escalating Poison](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L2166-L2199) добавляет 1 к предельному числу Poison и сокращает их длительность на 20% (less). [Tacati's Ire](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L5512-L5542) добавляет 2% increased PoisonFaster за единицу текущего Rage. [Deadly Poison II](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L1762-L1797) даёт 30% less hit damage и 100% more poison magnitude. [Eternal Rage](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_str.lua#L4812) обеспечивает регенерацию Rage за базовый резерв 100 Spirit; его наличие в списке не доказывает активность или устойчивый Rage при отрицательном Spirit.

В [модели расчёта](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcOffence.lua#L5229-L5277) длительность делится на rateMod. Потенциал стаков учитывает шанс попадания и наложения, частоту и длительность; возможен override. [Урон](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Modules/CalcOffence.lua#L5399-L5406) использует минимум потенциальных и максимальных стаков, эффект и скорость DoT. Поэтому extra stack может быть не заполнен, а faster damage может уменьшать длительность и фактическое число стаков. Формулу следует применять к реальному циклу и условиям, не считать множитель faster безусловным множителем итогового DPS. Раздельные PoisonStacksMax, StackPotential, PoisonDuration, PoisonDPS и Rage не представлены в текущем протоколе; конкретная причина результата требует этих полей и отдельной матрицы.

## 3. Контроль частей навыка

[Poisonburst Arrow](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/act_dex.lua#L5774-L5869) имеет Arrow (stat set 1) и Poison Burst (stat set 2). Они не складываются произвольно. Сравнили одну поддержку включённую и выключенную в каждом сохранённом коде и каждой части; цель Pinnacle, enemy level 82, weapon set 1, группа 5. Проверены исходные XML SHA256, engine/profile, точная выбранная часть, смена статуса APPLIED → DISABLED, неизменность прочих камней, дерева и digest конфигурации внутри каждой пары. В восьми уникальных сравнениях получены следующие CombinedDPS (округление):

| Стадия | Часть | Отключаемая поддержка | Включена | Выключена |
|---|---|---|---:|---:|
| week-18 | Arrow | Escalating Poison | 182440 | 190736 |
| week-18 | Arrow | Deadly Poison II | 182440 | 237861 |
| week-18 | Poison Burst | Escalating Poison | 751559 | 799016 |
| week-18 | Poison Burst | Deadly Poison II | 751559 | 644359 |
| latest | Arrow | Tacati's Ire | 261384 | 261384 |
| latest | Arrow | Deadly Poison II | 261384 | 325176 |
| latest | Poison Burst | Tacati's Ire | 1527173 | 1314029 |
| latest | Poison Burst | Deadly Poison II | 1527173 | 1229297 |

На latest Deadly Poison II снижает TotalDPS выбранной стрелы примерно на 30% (260643 без неё против 182048 с ней), но повышает CombinedDPS Poison Burst на 24.2% относительно отключённой поддержки. Сравнение лишь по Arrow или TotalDPS привело бы к противоположной оценке. Tacati's Ire не изменяет Arrow CombinedDPS, зато даёт +16.2% Poison Burst CombinedDPS в сохранённом состоянии. Это условный эффект; Rage не варьировался и величина/устойчивость не измерена. Escalating Poison на week-18 при отключении даёт +6.3% Poison Burst CombinedDPS. Это отрицательный результат для данной модели, не доказательство бесполезности дополнительного стака в других условиях. Совместить или заменить две разные поддержки в одном состоянии не удалось этим опытом; историческая замена не изолирована.

Повторные вычисления всех четырёх Poison Burst пар совпали по CombinedDPS с предыдущими независимыми вызовами MCP; проекции baseline внутри каждой стадии/части совпали для двух разных кандидатов. Поля сохранены как возвращены, без подмены cached PoisonDPS. Это не независимое экспертное ревью.

## 4. Ресурсы и зачистка

Даже выросший поздний DPS не означает устойчивость. Разность ManaPerSecondCost и ManaRegen составляет 165.124 и 118.4808/с; при полном пуле и непрерывной атаке, только с указанным regen, это примерно 4.23 и 6.02 с до исчерпания (не симуляция боя). Возврат маны за убийство 14/15, модель ManaLeechRate 0. Фласка, фактические паузы, другие действия и условное восстановление не проверены; против босса без прислужников нельзя считать возврат за убийство постоянным источником. Bursting Plague накапливает Plague от Poison и создаёт вторичный взрыв при смерти цели ([исходник](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/473b801a0c64ab8d735f92077334e49134c4c8c5/src/Data/Skills/sup_dex.lua#L629-L665)); это основание различать зачистку и одиночную цель, не измеренная частота вторичных взрывов. До квалификации полноценного билда нужно устранить/объяснить Spirit -100 и дефицит Str, проверить источник Rage и его поведение, заполнение стаков на одиночной цели, боевой бюджет и альтернативные предметы.

## 5. Что переносим

[Карточка «Предельные стаки против реально заполненных»](../techniques/ailment-stack-rate-budget.md). Для optimizer обязательна привязка к нужной части навыка, а не единственное число hit DPS. При появлении подходящего профиля 1.0 сверить условия и заново измерить эффект, не переносить проценты исторической модели. Для следующего нового архетипа полезно сравнить Tactician OngGiaMercenary / Supporting Fire: отделить игрока от миньона и EHP от max hit. Открытые ранее вопросы HC SSF и поздних Druid_seis/Lichwryt остаются в очереди.
