# BirDoT

**Runes of Aldur · SC trade.** Аккаунт из URL: `notarealpigeon-6571`. Линия определяется лигой, аккаунтом и персонажем; восхождение на отдельных стадиях может меняться.

Отбор: `balanced-candidate`. Diverse poison/bow setup on Acolyte, EHP>=100k and high displayed damage within class; actual poison uptime unverified

## Сохранённая хронология

Числа навыка и EHP приведены со страницы соответствующей стадии. Неподписанное число не получает автоматически единицу DPS; `AVG` и `DOT` сохраняются как показаны. Время стадии — отметка time machine относительно старта лиги, не /played персонажа.

| Стадия | Уровень | Восхождение | Первый навык на странице | Число навыка как показано | EHP страницы | Оригинал и источник |
|---|---:|---|---|---|---|---|
| week-18 | 93 | Acolyte of Chayula | Poisonburst Arrow | DOT 609k | 121k | [PoB](../captures/root/runes-acolyte-birdot-week-18.pob.txt) · [источник](https://poe.ninja/poe2/builds/runesofaldur/character/notarealpigeon-6571/BirDoT?timemachine=week-18#i=1&search=class%3DAcolyte%2Bof%2BChayula%26min-ehp%3D100000%26sort%3Ddps) |
| latest | 96 | Acolyte of Chayula | Poisonburst Arrow | DOT 1.3M | 109k | [PoB](../captures/root/runes-acolyte-birdot-latest.pob.txt) · [источник](https://poe.ninja/poe2/builds/runesofaldur/character/notarealpigeon-6571/BirDoT#i=1&search=class%3DAcolyte%2Bof%2BChayula%26min-ehp%3D100000%26sort%3Ddps) |

## Контекст экипировки

Уникальные предметы последнего сохранения, назначенные в выбранный оружейный комплект и явно отмеченные сокеты дерева: Beira's Anguish, Heart of the Well, Kalandra's Touch, Lavianga's Spirits, Mageblood, Megalomaniac, Morior Invictus, Nascent Hope, Rite of Passage.

Это чтение назначений XML. Оно не доказывает, что каждый предмет определяет билд, все условные эффекты одновременно активны или предмет был получен именно на этой стадии.

## Доступность и ограничения

Последняя сохранённая стадия: `latest`; роль: `LATEST_AT_CAPTURE`. Это не утверждение о завершённом эндгейм-персонаже.

Запрошенные стадии: `hour-3` — `SOURCE_DISABLED`; `hour-6` — `SOURCE_DISABLED`; `hour-12` — `SOURCE_DISABLED`; `day-1` — `SOURCE_DISABLED`; `week-1` — `SOURCE_DISABLED`; `latest` — `CAPTURED`.

Пометки: `NO_FIRST_DAY_CAPTURE`.

Selection-цифры и URL отбора отдельно сохранены в [catalog.json](../catalog.json). Их нельзя переносить на другие стадии или смешивать с detail-page и XML-cached значениями. Полные наблюдения, конфигурация, группы навыков и раздельные PlayerStat/MinionStat доступны через каталог и оригиналы.

**Проверка:** код декодирован; SHA-256, XML PathOfBuilding2, персонаж, стадия, уровень и восхождение сопоставлены. Нативный расчёт и проверка в игре не выполнялись.
