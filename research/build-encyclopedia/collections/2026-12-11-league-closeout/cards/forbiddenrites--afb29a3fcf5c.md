# YugeMonke

**Forbidden Rites · SC trade.** Аккаунт из URL: `Explorer-0354`. Линия определяется лигой, аккаунтом и персонажем; восхождение на отдельных стадиях может меняться.

Отбор: `balanced-candidate`. Companion archetype with comparatively high EHP and damage in class-filtered sample; mechanics and metric validity unverified

## Сохранённая хронология

Числа навыка и EHP приведены со страницы соответствующей стадии. Неподписанное число не получает автоматически единицу DPS; `AVG` и `DOT` сохраняются как показаны. Время стадии — отметка time machine относительно старта лиги, не /played персонажа.

| Стадия | Уровень | Восхождение | Первый навык на странице | Число навыка как показано | EHP страницы | Оригинал и источник |
|---|---:|---|---|---|---|---|
| week-7 | 98 | Spirit Walker | Companion: Zekoa, the Headcrusher | 6.1M | 454k | [PoB](../captures/root/spiritwalker-yugemonke-week-7.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/Explorer-0354/YugeMonke?timemachine=week-7#i=2&search=class%3DSpirit%2BWalker%26min-ehp%3D100000%26sort%3Ddps) |
| latest | 99 | Spirit Walker | Companion: Zekoa, the Headcrusher | 21M | 443k | [PoB](../captures/root/spiritwalker-yugemonke-latest.pob.txt) · [источник](https://poe.ninja/poe2/builds/forbiddenrites/character/Explorer-0354/YugeMonke#i=2&search=class%3DSpirit%2BWalker%26min-ehp%3D100000%26sort%3Ddps) |

## Контекст экипировки

Уникальные предметы последнего сохранения, назначенные в выбранный оружейный комплект и явно отмеченные сокеты дерева: Arakaali's Gift, Chober Chaber, Eshtera's Path, Prism of Belief, Rite of Passage, Sanguis Heroum, Sylvan's Effigy, The Adorned, Uhtred's Chalice, Voices.

Это чтение назначений XML. Оно не доказывает, что каждый предмет определяет билд, все условные эффекты одновременно активны или предмет был получен именно на этой стадии.

## Доступность и ограничения

Последняя сохранённая стадия: `latest`; роль: `LATEST_AT_CAPTURE`. Это не утверждение о завершённом эндгейм-персонаже.

Запрошенные стадии: `hour-3` — `SOURCE_DISABLED`; `hour-6` — `SOURCE_DISABLED`; `hour-12` — `SOURCE_DISABLED`; `day-1` — `SOURCE_DISABLED`; `week-1` — `SOURCE_DISABLED`; `latest` — `CAPTURED`.

Пометки: `NO_FIRST_DAY_CAPTURE`.

Selection-цифры и URL отбора отдельно сохранены в [catalog.json](../catalog.json). Их нельзя переносить на другие стадии или смешивать с detail-page и XML-cached значениями. Полные наблюдения, конфигурация, группы навыков и раздельные PlayerStat/MinionStat доступны через каталог и оригиналы.

**Проверка:** код декодирован; SHA-256, XML PathOfBuilding2, персонаж, стадия, уровень и восхождение сопоставлены. Нативный расчёт и проверка в игре не выполнялись.
