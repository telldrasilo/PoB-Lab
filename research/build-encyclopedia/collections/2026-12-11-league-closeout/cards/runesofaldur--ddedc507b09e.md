# OngGiaMercenary

**Runes of Aldur · SC trade.** Аккаунт из URL: `OngGiaChanTrau-2868`. Линия определяется лигой, аккаунтом и персонажем; восхождение на отдельных стадиях может меняться.

Отбор: `balanced-candidate`. EHP>=100k then DPS-desc within Tactician; distinct Supporting Fire archetype for later analysis

## Сохранённая хронология

Числа навыка и EHP приведены со страницы соответствующей стадии. Неподписанное число не получает автоматически единицу DPS; `AVG` и `DOT` сохраняются как показаны. Время стадии — отметка time machine относительно старта лиги, не /played персонажа.

| Стадия | Уровень | Восхождение | Первый навык на странице | Число навыка как показано | EHP страницы | Оригинал и источник |
|---|---:|---|---|---|---|---|
| week-1 | 69 | Tactician | Supporting Fire | 56k | 4.2k | [PoB](../captures/root/runes-tactician-onggia-week-1.pob.txt) · [источник](https://poe.ninja/poe2/builds/runesofaldur/character/OngGiaChanTrau-2868/OngGiaMercenary?timemachine=week-1#i=0&search=class%3DTactician%26min-ehp%3D100000%26sort%3Ddps) |
| week-3 | 94 | Tactician | Supporting Fire | 198k | 39k | [PoB](../captures/root/runes-tactician-onggia-week-3.pob.txt) · [источник](https://poe.ninja/poe2/builds/runesofaldur/character/OngGiaChanTrau-2868/OngGiaMercenary?timemachine=week-3#i=0&search=class%3DTactician%26min-ehp%3D100000%26sort%3Ddps) |
| latest | 99 | Tactician | Supporting Fire | 3.5M | 465k | [PoB](../captures/root/runes-tactician-onggia-latest.pob.txt) · [источник](https://poe.ninja/poe2/builds/runesofaldur/character/OngGiaChanTrau-2868/OngGiaMercenary#i=0&search=class%3DTactician%26min-ehp%3D100000%26sort%3Ddps) |

## Контекст экипировки

Уникальные предметы последнего сохранения, назначенные в выбранный оружейный комплект и явно отмеченные сокеты дерева: Kalandra's Touch, Lavianga's Spirits, Mageblood, Megalomaniac, Morior Invictus, Rite of Passage, Voices.

Это чтение назначений XML. Оно не доказывает, что каждый предмет определяет билд, все условные эффекты одновременно активны или предмет был получен именно на этой стадии.

## Доступность и ограничения

Последняя сохранённая стадия: `latest`; роль: `LATEST_AT_CAPTURE`. Это не утверждение о завершённом эндгейм-персонаже.

Запрошенные стадии: `hour-3` — `SOURCE_DISABLED`; `hour-6` — `SOURCE_DISABLED`; `hour-12` — `SOURCE_DISABLED`; `day-1` — `SOURCE_DISABLED`; `week-1` — `CAPTURED`; `latest` — `CAPTURED`.

Пометки: `NO_FIRST_DAY_CAPTURE`.

Selection-цифры и URL отбора отдельно сохранены в [catalog.json](../catalog.json). Их нельзя переносить на другие стадии или смешивать с detail-page и XML-cached значениями. Полные наблюдения, конфигурация, группы навыков и раздельные PlayerStat/MinionStat доступны через каталог и оригиналы.

**Проверка:** код декодирован; SHA-256, XML PathOfBuilding2, персонаж, стадия, уровень и восхождение сопоставлены. Нативный расчёт и проверка в игре не выполнялись.
