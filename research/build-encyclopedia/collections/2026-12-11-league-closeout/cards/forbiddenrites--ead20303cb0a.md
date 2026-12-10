# Druid_seis

**Forbidden Rites · SC trade.** Аккаунт из URL: `soundigital-0919`. Линия определяется лигой, аккаунтом и персонажем; восхождение на отдельных стадиях может меняться.

Отбор: `balanced-candidate`. EHP>=100k then DPS-desc in Shaman; visible Ancestral Bond and Mind Over Matter, mechanics to be analysed

## Сохранённая хронология

Числа навыка и EHP приведены со страницы соответствующей стадии. Неподписанное число не получает автоматически единицу DPS; `AVG` и `DOT` сохраняются как показаны. Время стадии — отметка time machine относительно старта лиги, не /played персонажа.

| Стадия | Уровень | Восхождение | Первый навык на странице | Число навыка как показано | EHP страницы | Оригинал и источник |
|---|---:|---|---|---|---|---|
| day-3 | 77 | Shaman | Comet | 23k | 11k | [PoB](../captures/root/shaman-druid-seis-day-3.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/soundigital-0919/Druid_seis?timemachine=day-3#i=0&search=class%3DShaman%26min-ehp%3D100000%26sort%3Ddps) |
| day-5 | 77 | Shaman | Comet | 23k | 11k | [PoB](../captures/root/shaman-druid-seis-day-5.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/soundigital-0919/Druid_seis?timemachine=day-5#i=0&search=class%3DShaman%26min-ehp%3D100000%26sort%3Ddps) |
| latest | 98 | Shaman | Spark | 7.7M | 123k | [PoB](../captures/root/shaman-druid-seis-latest.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/soundigital-0919/Druid_seis#i=0&search=class%3DShaman%26min-ehp%3D100000%26sort%3Ddps) |

## Контекст экипировки

Уникальные предметы последнего сохранения, назначенные в выбранный оружейный комплект и явно отмеченные сокеты дерева: From Nothing, Kalandra's Touch, Mageblood, Morior Invictus, Prism of Belief, Rathpith Globe, Rite of Passage, Runeseeker's Call, The Adorned, Voices.

Это чтение назначений XML. Оно не доказывает, что каждый предмет определяет билд, все условные эффекты одновременно активны или предмет был получен именно на этой стадии.

## Доступность и ограничения

Последняя сохранённая стадия: `latest`; роль: `LATEST_AT_CAPTURE`. Это не утверждение о завершённом эндгейм-персонаже.

Запрошенные стадии: `hour-3` — `SOURCE_DISABLED`; `hour-6` — `SOURCE_DISABLED`; `hour-12` — `SOURCE_DISABLED`; `day-1` — `SOURCE_DISABLED`; `week-1` — `SOURCE_DISABLED`; `latest` — `CAPTURED`.

Пометки: `NO_FIRST_DAY_CAPTURE`.

Selection-цифры и URL отбора отдельно сохранены в [catalog.json](../catalog.json). Их нельзя переносить на другие стадии или смешивать с detail-page и XML-cached значениями. Полные наблюдения, конфигурация, группы навыков и раздельные PlayerStat/MinionStat доступны через каталог и оригиналы.

**Проверка:** код декодирован; SHA-256, XML PathOfBuilding2, персонаж, стадия, уровень и восхождение сопоставлены. Нативный расчёт и проверка в игре не выполнялись.
