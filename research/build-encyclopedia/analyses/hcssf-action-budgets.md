# HC SSF: бюджет действий и оси защиты

11 декабря 2026. Дополнительный фокусный разбор на исходной ревизии `bc41b402e73e96628c1d13c7618cb6733fe16f0e`. Не заменяет прежние четыре опубликованных прохода или отсутствующую на этой ревизии публикацию Lichwryt / Druid_seis. [Piio](../collections/2026-12-11-league-closeout/cards/forbiddenriteshcssf--aedc532a3346.md) · [gssv](../collections/2026-12-11-league-closeout/cards/runesofaldurhcssf--d2036c107e24.md) · [Компактный протокол запросов и наблюдений](evidence/hcssf-action-budgets-mcp.json).

## Основание

Подключённый MCP действительно принял публичные коды через pob_experiment_poe2_build: профиль PoB 2 0.24.0, engine SHA 473b801a0c64ab8d735f92077334e49134c4c8c5, дерево 0_5, patchCompatibility UNVERIFIED. Старый импорт Piio на 0.23.1 также успешен; Shield Wall и поздний tontoroi старым импортом отклонены. Версии не смешиваем. Выбранные группы/навыки/комплекты и состояние отключённых поддержек прочитаны из native readback. Восемь успешных различных экспериментальных запросов представлены компактными проекциями; полный повтор всей матрицы и независимое ревью не завершены (лимит вызовов при попытке пакетной записи). Это не аттестация установленного SHA, GUI, CI, текущего игрового патча или последовательности боя. Исходники не изменялись, экспорт не запрашивался.

## Piioonethreenine — альтернативные рабочие кнопки в кампании

Forbidden Rites HC SSF Chronomancer. Шесть сохранений, два XML: уровень 28 на Hour3; уровень 40 на Hour6/12, Day1, Week1/5. Latest недоступен. Причина остановки неизвестна. Оба состояния без назначенных уников.

Уже на 28 есть Spark 7/Q5 (Pierce I, Controlled Destruction, Rapid Casting I) и Arc 6/Q0 (Unleash, Considered Casting). На 40 остаются оба: Spark 10/Q20 с Pierce II; Arc 10/Q0 получает Controlled Destruction. Смена main не означает удаления предыдущего навыка. Основной wand+focus заменён Voltaic Staff, второй Chiming Staff с Sigil of Power сохраняется. Native readback относит Sigil к set 2, основную атаку к set 1. Контекст каждого внутрисрезового сравнения: Pinnacle, enemyLevel 82, weapon set 1, stat set 1; это не типичная кампания.

| Уровень | Действие | TotalDPS | Mana/cast | Mana/s | Mana regen/s |
|---|---|---:|---:|---:|---:|
| 28 | Spark | 715.04 | 21 | 41.40 | 11.2 |
| 28 | Arc | 637.47 | 48 | 45.82 | 11.2 |
| 40 | Spark | 1294.96 | 30 | 73.29 | 18 |
| 40 | Arc | 1655.69 | 75 | 90.68 | 18 |
| 40 | Arc, Unleash off | 1415.12 | 50 | 60.45 | 18 |

На 40 Arc опережает Spark по выбранному TotalDPS примерно на 28%, но дороже. При отключении только Unleash неизменны AverageHit 1170.4 и Speed 1.20909; TotalDPS снижается примерно на 14.5%, цена за каст — на треть. Против Spark того же снимка вариант без Unleash даёт +9.3% TotalDPS и −17.5% Mana/s. Не доказывает преимущество зачистки: множественные попадания, цепи, движение, накопление Unleash не проиграны.

### Первый запуск отдельно от поддержания

На 40 пул Mana 360, реген 18/s, ManaLeechRate 0, Spirit 60/60 занят. Native related: Orb of Storms 93 Mana, Frost Bomb 48, Elemental Weakness 198, Freezing Mark 39. Сумма первых трёх 339; без восстановления из полного пула остаётся 21. С последующим Spark нужно 369, Arc 414, Arc без Unleash 389. Это арифметический контроль стартового бюджета, не симуляция фактической ротации; между действиями проходит время, меняются условия, возможны фласка и Remnants. Нулевые статические поля Mana Tempest и Sigil of Power не означают, что их динамика бесплатна; стоимость ConvalescenceActive отсутствует. Temporal Rift, Convalescence, Mana Remnants присутствуют, но компенсация ими не доказана.

Life 546→788, ES 281→341, Lightning max hit 1094→1613; Fire resist 36→13 при Fire max hit 1763→1792. Увеличение пула маскирует ухудшение отдельного сопротивления. Возвращённые проверки атрибутов и уровня выполнены, но passiveLimit 123 на уровне 40 не доказывает доступность всех очков по квестам.

**Перенос:** не форсировать переход при первом появлении нового камня; сохранять дешёвый рабочий навык, искать порог преимущества на одинаковом состоянии, учитывать обмен урона на стоимость. См. [предусловия цепочки](../techniques/action-cycle-prerequisites.md), [роли комплектов](../techniques/weapon-set-roles.md), [ресурсы](../techniques/resource-generators-and-consumers.md). Мотив автора неизвестен.

## gssvdbbabbava — бюджет и слабая ось при высоком EHP

Runes of Aldur HC SSF Witchhunter 95→96. Shield Wall 20/Q20 (эффективный 25), set 1. Fire Attunement сменяется Rakiata's Flow, остальные четыре поддержки сохраняются. Также меняются перчатки, второе кольцо, дерево, сокеты, вспомогательные группы и фласка. Клуб и щит — set 1, Amor Mandragora — set 2. Native readback относит Pounce, Ferocious Roar/Infernal Cry и Cross Slash к set 2; Fortifying Cry и Shield Wall к set 1. Сохранение эффектов после свапа отдельно не проверено.

| Метрика PoB 0.24.0 | Week4 | Latest |
|---|---:|---:|
| TotalDPS Shield Wall | 29218 | 41311 |
| Life / ES | 2208 / 109 | 2185 / 109 |
| Armour / Evasion | 18430 / 13104 | 21387 / 16136 |
| Physical max hit | 13432 | 15463 |
| Elemental max hit (каждый) | 44425 | 51154 |
| Chaos max hit | 47395 | 54546 |
| EHP | 314377 | 456230 |
| Mana/cast / Mana/s | 185 / 162.8 | 222 / 186.48 |
| SpiritUnreserved | −50 | 10 |
| Int deficit | 8 | 7 |

EHP +45%, physical max hit +15%. Исходный week4 содержит Attrition и Herald of Ash, отсутствующие в latest; изменение резервирования связано с перестройкой групп, вклад каждой не изолирован. Week4 native Spirit 100, SpiritReserved 100, SpiritUnreserved −50: сохраняем несогласованность простого арифметического баланса. Int 62/70 и 63/70 — возвращённые дефициты, не квалифицируем исходники как полностью легальные.

### Отключение Rakiata's Flow на одном latest

Только эта поддержка отключена, прочие остаются APPLIED. TotalDPS 41310.94→31941.89, ManaCost 222→185, LifeCost 7→6, Speed 0.84 и все пять max hit/EHP неизменны. Присутствие поддержки даёт около +29.3% выбранного TotalDPS за +20% ManaCost относительно пустого слота. Не сравнение с Fire Attunement и не доказательство причины всей исторической прибавки.

Mana 567, реген 22.7/s, ManaLeechRate 47.628/s, ManaOnKill 30, computedLeeching false. Эти величины не складываются как гарантированный доход против одиночного босса. Fortifying Cry 61, Pounce 71, Ferocious Roar 54, Infernal Cry 109, Cross Slash 72 Mana в related readback. Цена эффекта мета/триггерной группы не обязательно означает отдельное ручное нажатие.

### Резист в капе и запас резиста

Один latest, отдельные синтетические штрафы, Rakiata включена. Native config readback подтверждает точный модификатор.

| Сценарий | Chaos resist | Lightning resist | Chaos max hit | Lightning max hit | EHP |
|---|---:|---:|---:|---:|---:|
| исходный | 75 | 75 | 54546 | 51154 | 456230 |
| −20 Chaos | 57 | 75 | 31888 | 51154 | 430889 |
| −20 Lightning | 75 | 75 | 54546 | 51154 | 456230 |

Uncapped Chaos 77, Lightning 156, Fire 84, Cold 102. Запас Chaos 2 против Lightning 81. Chaos max hit −41.5% при EHP −5.6%. Это не конкретный игровой дебафф. Четырёхсценарный запрос превысил лимит ответа; раздельные запросы двух штрафов и снятия саппорта успешны. Penetration не измерен в этом пакете. См. [сценарная защита](../techniques/scenario-dependent-defence.md), [резист-бюджет](../techniques/temporary-resistance-budget.md).

## Tontoroi — открытая третья линия

[Карточка](../collections/2026-12-11-league-closeout/cards/runesofaldurhcssf--8d680cbf7d08.md). Martial Artist HC SSF 93→98. Cached ES 4474→19804, Life 1874→1, EHP 42026→421198. Quarterstaff Strike→Devour; Hollow Form/Focus сохранены, поздний талисман set 1, quarterstaff set 2. Поздний снимок содержит CI, Ghost Dance, Wind Dancer, преобразованные перчатки и Mageblood. Не превращаем кешированный inf в числовую величину или гарантию. Старый импорт latest отказал POB2_NATIVE_STRUCTURE_UNSUPPORTED; статический эксперимент 0.24.0 (raw group 10, WyvernDevourPlayer, weapon 1) — POE2_EXPERIMENT_TREE_READBACK. Конкретная причина не установлена, узлы/самоцветы не удалялись ради прохождения. Следующий тест — сопоставить declared/granted/effective nodes и weapon modes. Затем проверять CI, ES, восстановление, Deflection и действия комплектов.

## Продолжение

Проверить фактическое восстановление и стартовый пул Piio, у gssv — Sorcery Ward и ресурсный цикл двух комплектов, дефициты; затем устранить неопределённость дерева tontoroi исследовательским readback. Независимое ревью и полный динамический цикл не выполнены. Счётчики четырёх прежних проходов не пересчитаны.
