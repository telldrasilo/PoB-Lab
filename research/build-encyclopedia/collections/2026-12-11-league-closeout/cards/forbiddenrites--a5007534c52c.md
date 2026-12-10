# LeBriser

**Forbidden Rites · SC trade.** Аккаунт из URL: `jayx33-1303`. Линия определяется лигой, аккаунтом и персонажем; восхождение на отдельных стадиях может меняться.

Отбор: `defence-extreme-candidate`. Highest EHP row shown after Titan filter and descending EHP sort; source-reported EHP distinct from maximum hit. No inference about player intent.

## Сохранённая хронология

Числа навыка и EHP приведены со страницы соответствующей стадии. Неподписанное число не получает автоматически единицу DPS; `AVG` и `DOT` сохраняются как показаны. Время стадии — отметка time machine относительно старта лиги, не /played персонажа.

| Стадия | Уровень | Восхождение | Первый навык на странице | Число навыка как показано | EHP страницы | Оригинал и источник |
|---|---:|---|---|---|---|---|
| week-7 | 96 | Titan | Earthshatter | 149k | 2.1M | [PoB](../captures/defence/01-titan-lebriser/week-7.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/jayx33-1303/LeBriser?timemachine=week-7#i=0&search=class%3DTitan%26sort%3Dehp) |
| latest | 96 | Titan | Earthshatter | 155k | 2.4M | [PoB](../captures/defence/01-titan-lebriser/latest.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/jayx33-1303/LeBriser#i=0&search=class%3DTitan%26sort%3Dehp) |

## Контекст экипировки

Уникальные предметы последнего сохранения, назначенные в выбранный оружейный комплект и явно отмеченные сокеты дерева: Chernobog's Pillar, Constricting Command, Flesh Crucible, For Utopia, From Nothing, Heart of the Well, Heroic Tragedy, Kalandra's Touch, Lavianga's Spirits, Mageblood, Megalomaniac, Morior Invictus, Nascent Hope, Sadist's Mercy.

Это чтение назначений XML. Оно не доказывает, что каждый предмет определяет билд, все условные эффекты одновременно активны или предмет был получен именно на этой стадии.

## Доступность и ограничения

Последняя сохранённая стадия: `latest`; роль: `LATEST_AT_CAPTURE`. Это не утверждение о завершённом эндгейм-персонаже.

Запрошенные стадии: `hour-3` — `SOURCE_DISABLED`; `hour-6` — `SOURCE_DISABLED`; `hour-12` — `SOURCE_DISABLED`; `day-1` — `SOURCE_DISABLED`; `week-1` — `SOURCE_DISABLED`; `latest` — `CAPTURED`.

Пометки: `NO_FIRST_DAY_CAPTURE`, `NON_FINITE_SOURCE_STATS_PRESENT`.

Selection-цифры и URL отбора отдельно сохранены в [catalog.json](../catalog.json). Их нельзя переносить на другие стадии или смешивать с detail-page и XML-cached значениями. Полные наблюдения, конфигурация, группы навыков и раздельные PlayerStat/MinionStat доступны через каталог и оригиналы.

**Проверка:** код декодирован; SHA-256, XML PathOfBuilding2, персонаж, стадия, уровень и восхождение сопоставлены. Нативный расчёт и проверка в игре не выполнялись.
