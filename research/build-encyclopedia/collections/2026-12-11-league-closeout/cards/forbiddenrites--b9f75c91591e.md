# Lichwryt

**Forbidden Rites · SC trade.** Аккаунт из URL: `DNA1122333-2133`. Линия определяется лигой, аккаунтом и персонажем; восхождение на отдельных стадиях может меняться.

Отбор: `damage-extreme-candidate`. DPS-sorted Blood Mage row 4; source reports 2.1B with 4.4k EHP. Source-reported extreme only; no intent or real encounter performance inferred.

## Сохранённая хронология

Числа навыка и EHP приведены со страницы соответствующей стадии. Неподписанное число не получает автоматически единицу DPS; `AVG` и `DOT` сохраняются как показаны. Время стадии — отметка time machine относительно старта лиги, не /played персонажа.

| Стадия | Уровень | Восхождение | Первый навык на странице | Число навыка как показано | EHP страницы | Оригинал и источник |
|---|---:|---|---|---|---|---|
| hour-3 | 11 | None | Essence Drain | DOT 0.1k | 0.2k | [PoB](../captures/damage/bloodmage_lichwryt__hour-3.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/DNA1122333-2133/Lichwryt?timemachine=hour-3#i=3&search=class%3DBlood%2BMage%26sort%3Ddps) |
| hour-12 | 53 | Lich | Essence Drain | DOT 2.9k | 1.7k | [PoB](../captures/damage/bloodmage_lichwryt__hour-12.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/DNA1122333-2133/Lichwryt?timemachine=hour-12#i=3&search=class%3DBlood%2BMage%26sort%3Ddps) |
| day-1 | 76 | Lich | Essence Drain | DOT 7.9k | 4.1k | [PoB](../captures/damage/bloodmage_lichwryt__day-1.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/DNA1122333-2133/Lichwryt?timemachine=day-1#i=3&search=class%3DBlood%2BMage%26sort%3Ddps) |
| week-1 | 94 | Blood Mage | Plasma Blast | DOT 3.6M | 7.1k | [PoB](../captures/damage/bloodmage_lichwryt__week-1.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/DNA1122333-2133/Lichwryt?timemachine=week-1#i=3&search=class%3DBlood%2BMage%26sort%3Ddps) |
| latest | 97 | Blood Mage | Dark Consequences | 2.1B | 4.4k | [PoB](../captures/damage/bloodmage_lichwryt__latest.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/DNA1122333-2133/Lichwryt#i=3&search=class%3DBlood%2BMage%26sort%3Ddps) |

## Контекст экипировки

Уникальные предметы последнего сохранения, назначенные в выбранный оружейный комплект и явно отмеченные сокеты дерева: Alpha's Howl, Liminal Coil, Split Personality, Threaded Light, Uhtred's Chalice.

Это чтение назначений XML. Оно не доказывает, что каждый предмет определяет билд, все условные эффекты одновременно активны или предмет был получен именно на этой стадии.

## Доступность и ограничения

Последняя сохранённая стадия: `latest`; роль: `LATEST_AT_CAPTURE`. Это не утверждение о завершённом эндгейм-персонаже.

Запрошенные стадии: `hour-3` — `CAPTURED`; `hour-6` — `SOURCE_DISABLED`; `hour-12` — `CAPTURED`; `day-1` — `CAPTURED`; `week-1` — `CAPTURED`; `latest` — `CAPTURED`.

Пометки: `ASCENDANCY_CHANGES_BETWEEN_SNAPSHOTS`, `NON_FINITE_SOURCE_STATS_PRESENT`, `NON_FINITE_OFFENSIVE_STATS_DIAGNOSTIC_OUTLIER`.

Selection-цифры и URL отбора отдельно сохранены в [catalog.json](../catalog.json). Их нельзя переносить на другие стадии или смешивать с detail-page и XML-cached значениями. Полные наблюдения, конфигурация, группы навыков и раздельные PlayerStat/MinionStat доступны через каталог и оригиналы.

**Проверка:** код декодирован; SHA-256, XML PathOfBuilding2, персонаж, стадия, уровень и восхождение сопоставлены. Нативный расчёт и проверка в игре не выполнялись.
