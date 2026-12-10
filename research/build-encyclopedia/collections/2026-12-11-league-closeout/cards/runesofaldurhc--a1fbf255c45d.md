# ElliShouts

**Runes of Aldur · HC trade.** Аккаунт из URL: `Spectralhorror-1903`. Линия определяется лигой, аккаунтом и персонажем; восхождение на отдельных стадиях может меняться.

Отбор: `defence-extreme-candidate`. First EHP-desc row in HC Runes of Aldur; displayed companion skill and Trusted Kinship add a distinct source-reported defensive outlier. EHP is not max hit; no inferred player intent.

## Сохранённая хронология

Числа навыка и EHP приведены со страницы соответствующей стадии. Неподписанное число не получает автоматически единицу DPS; `AVG` и `DOT` сохраняются как показаны. Время стадии — отметка time machine относительно старта лиги, не /played персонажа.

| Стадия | Уровень | Восхождение | Первый навык на странице | Число навыка как показано | EHP страницы | Оригинал и источник |
|---|---:|---|---|---|---|---|
| week-5 | 92 | Gemling Legionnaire | Azmerian Wolf | 34k | 137k | [PoB](../captures/defence/08-runes-hc-gemling-ellishouts/week-5.pob.txt) · [источник](https://poe.ninja/poe2/builds/runesofaldurhc/character/Spectralhorror-1903/ElliShouts?timemachine=week-5#i=0&search=sort%3Dehp) |
| latest | 97 | Gemling Legionnaire | Azmerian Wolf | 66k | 189k | [PoB](../captures/defence/08-runes-hc-gemling-ellishouts/latest.pob.txt) · [источник](https://poe.ninja/poe2/builds/runesofaldurhc/character/Spectralhorror-1903/ElliShouts#i=0&search=sort%3Dehp) |

## Контекст экипировки

Уникальные предметы последнего сохранения, назначенные в выбранный оружейный комплект и явно отмеченные сокеты дерева: Arakaali's Gift, Beira's Anguish, Forgotten Warden, Kalandra's Touch, Lavianga's Spirits, Prism of Belief, Sanguis Heroum, Sylvan's Effigy.

Это чтение назначений XML. Оно не доказывает, что каждый предмет определяет билд, все условные эффекты одновременно активны или предмет был получен именно на этой стадии.

## Доступность и ограничения

Последняя сохранённая стадия: `latest`; роль: `LATEST_AT_CAPTURE`. Это не утверждение о завершённом эндгейм-персонаже.

Запрошенные стадии: `hour-3` — `SOURCE_DISABLED`; `hour-6` — `SOURCE_DISABLED`; `hour-12` — `SOURCE_DISABLED`; `day-1` — `SOURCE_DISABLED`; `week-1` — `SOURCE_DISABLED`; `latest` — `CAPTURED`.

Пометки: `NO_FIRST_DAY_CAPTURE`, `LIST_DETAIL_EHP_DISPLAY_DIFFERS`.

Selection-цифры и URL отбора отдельно сохранены в [catalog.json](../catalog.json). Их нельзя переносить на другие стадии или смешивать с detail-page и XML-cached значениями. Полные наблюдения, конфигурация, группы навыков и раздельные PlayerStat/MinionStat доступны через каталог и оригиналы.

**Проверка:** код декодирован; SHA-256, XML PathOfBuilding2, персонаж, стадия, уровень и восхождение сопоставлены. Нативный расчёт и проверка в игре не выполнялись.
