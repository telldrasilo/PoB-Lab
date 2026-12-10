# lullabyTurnBackTime

**Forbidden Rites · SC trade.** Аккаунт из URL: `fishoppa-1492`. Линия определяется лигой, аккаунтом и персонажем; восхождение на отдельных стадиях может меняться.

Отбор: `damage-extreme-candidate`. Second displayed DPS row within the Chronomancer filter, with far lower source-reported EHP than the first row; intent and real combat performance are not inferred.

## Сохранённая хронология

Числа навыка и EHP приведены со страницы соответствующей стадии. Неподписанное число не получает автоматически единицу DPS; `AVG` и `DOT` сохраняются как показаны. Время стадии — отметка time machine относительно старта лиги, не /played персонажа.

| Стадия | Уровень | Восхождение | Первый навык на странице | Число навыка как показано | EHP страницы | Оригинал и источник |
|---|---:|---|---|---|---|---|
| hour-6 | 37 | Chronomancer | Spark | 1.0k | 1.0k | [PoB](../captures/damage/chronomancer_lullaby__hour-6.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/fishoppa-1492/lullabyTurnBackTime?timemachine=hour-6#i=1&search=class%3DChronomancer%26sort%3Ddps) |
| hour-12 | 74 | Chronomancer | Arc | 17k | 7.3k | [PoB](../captures/damage/chronomancer_lullaby__hour-12.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/fishoppa-1492/lullabyTurnBackTime?timemachine=hour-12#i=1&search=class%3DChronomancer%26sort%3Ddps) |
| day-1 | 80 | Chronomancer | Arc | 26k | 8.2k | [PoB](../captures/damage/chronomancer_lullaby__day-1.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/fishoppa-1492/lullabyTurnBackTime?timemachine=day-1#i=1&search=class%3DChronomancer%26sort%3Ddps) |
| week-1 | 97 | Chronomancer | Spark | 1.1M | 8.8k | [PoB](../captures/damage/chronomancer_lullaby__week-1.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/fishoppa-1492/lullabyTurnBackTime?timemachine=week-1#i=1&search=class%3DChronomancer%26sort%3Ddps) |
| latest | 100 | Chronomancer | Comet | 41M | 1.5k | [PoB](../captures/damage/chronomancer_lullaby__latest.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/fishoppa-1492/lullabyTurnBackTime#i=1&search=class%3DChronomancer%26sort%3Ddps) |

## Контекст экипировки

Уникальные предметы последнего сохранения, назначенные в выбранный оружейный комплект и явно отмеченные сокеты дерева: Arakaali's Gift, From Nothing, Headhunter, Heart of the Well, Kalandra's Touch, Megalomaniac, Prism of Belief, Rite of Passage, Sanguis Heroum, Temporalis, Uhtred's Chalice, Voices.

Это чтение назначений XML. Оно не доказывает, что каждый предмет определяет билд, все условные эффекты одновременно активны или предмет был получен именно на этой стадии.

## Доступность и ограничения

Последняя сохранённая стадия: `latest`; роль: `LATEST_AT_CAPTURE`. Это не утверждение о завершённом эндгейм-персонаже.

Запрошенные стадии: `hour-3` — `SOURCE_DISABLED`; `hour-6` — `CAPTURED`; `hour-12` — `CAPTURED`; `day-1` — `CAPTURED`; `week-1` — `CAPTURED`; `latest` — `CAPTURED`.

Пометки: существенных расхождений идентичности/стадии не обнаружено.

Selection-цифры и URL отбора отдельно сохранены в [catalog.json](../catalog.json). Их нельзя переносить на другие стадии или смешивать с detail-page и XML-cached значениями. Полные наблюдения, конфигурация, группы навыков и раздельные PlayerStat/MinionStat доступны через каталог и оригиналы.

**Проверка:** код декодирован; SHA-256, XML PathOfBuilding2, персонаж, стадия, уровень и восхождение сопоставлены. Нативный расчёт и проверка в игре не выполнялись.
