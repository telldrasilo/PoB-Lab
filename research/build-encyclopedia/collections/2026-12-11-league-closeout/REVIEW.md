# Проверка корпуса и диагностические случаи

**GO для библиотеки исходных наблюдений. Нативная численная квалификация не выполнялась.** Проверены 87/87 новых экспортов и 17/17 ранее сохранённых файлов. У новых 87 совпадают выбранная стадия, metadata, query до#fragment, URL страницы, персонаж, уровень и восхождение XML. Проверены хеши файлов/кодов/XML и полнота пар observation.

**26 новых персонажей, 87 наблюдений, 75 различных XML.** Повторов содержимого 12; они отражают реальные выбранные стадии источника. Между разными линиями нового batch совпадающих XML нет. Вместе с исходной партией —32 персонажа,107 логических ссылок на стадии,104 физических PoB-файла и 92 различных XML.

## Существенные случаи

- [Lichwryt](cards/forbiddenrites--b9f75c91591e.md): UI показывает 2.1B, но latest XML содержит `inf` в TotalDPS/CombinedDPS и `nan` в некоторых производных полях. Сохранён как диагностический пример; не конечный эталон DPS. Числовое представление non-finite остаётсяnull, исходная строка сохранена.
- [RRYTVVP](cards/forbiddenrites--3fed6e359b55.md): Skyfall на странице подписан **AVG154M**. Это не автоматически 154M DPS.
- [ElliShouts](cards/runesofaldurhc--a1fbf255c45d.md): контекст отбора 4.3M EHP/70k Azmerian Wolf; actual Latest page —189k EHP/66k. Обе группы наблюдений сохранены отдельно, причина расхождения не установлена.
- [LeftCuppppppppppppppppp](cards/runesofaldurhc--e3081cdbadad.md): отбор 2.1M EHP/38k Zekoa; actual Latest page —127k EHP/20k Azmerian Wolf. Это не одна согласованная численная конфигурация.
- [LeBriser](cards/forbiddenrites--a5007534c52c.md): EHP2.4M при Max Hit12k/32k/32k/32k/∞. Значение EHP не заменяет предел одиночного удара.
- [OngGiaMercenary](cards/runesofaldur--ddedc507b09e.md): PlayerStat TotalDPS=0, MinionStat TotalDPS=3454373, UI Supporting Fire3.5M. [YugeMonke](cards/forbiddenrites--afb29a3fcf5c.md): PlayerStat TotalDPS=0, MinionStat TotalDPS=21184484, UI companion21M. Эти блоки нельзя складывать или подменять без понимания выбранного навыка и расчётного контекста.
- Во всех 87 XML PlayerStat FullDPS=0. Эта величина не используется как готовый общий урон персонажа.
- [Lichwryt](cards/forbiddenrites--b9f75c91591e.md), [FatbellyWWW](cards/forbiddenritesssf--2a3b1efdcf15.md) и [Xebbbbbbb](cards/runesofaldur--bb7b3c24cf47.md): восхождение реально отличается между стадиями; каталог хранит его на уровнеsnapshot.
- [Perfecta_EST](cards/forbiddenrites--f70a587ac309.md), [FR_DontBurnMePls](cards/forbiddenrites--809e855b580c.md), [Piioonethreenine](cards/forbiddenriteshcssf--aedc532a3346.md): Latest disabled, сохранён last available под фактической меткой. У [Angormus_Swords](cards/forbiddenriteshcssf--05ee397ed4d7.md) Latest —уровень 61, у Piioonethreenine последний доступный —40. Они не представлены как завершённый эндгейм.

## Границы вывода

Низкий отображаемый урон отдельного навыка не доказывает нулевой урон билда; высокий показатель не устанавливает намерение автора попасть в рейтинг. Защитные∞ сохранены как данные источника, а не как обещание неуязвимости. Общие условия конфигурации, выбранные группы, экипировка и источники урона подлежат отдельному разбору.

Исходные наблюдения не исправлялись догадками. Каталог явно маркирует NON_FINITE_OFFENSIVE_STATS_DIAGNOSTIC_OUTLIER, LIST_DETAIL_EHP_DISPLAY_DIFFERS, PAGE_DAMAGE_LABEL_AVG_NOT_DPS и остальные ограничения. Полный результат технической проверки —[validation.json](validation.json).

Независимая сверка выполнялась отдельно от сбора. Не запускались native PoB, VM CI, Windows GUI, развёртывание MCP или сетевой импорт скрытым API.
