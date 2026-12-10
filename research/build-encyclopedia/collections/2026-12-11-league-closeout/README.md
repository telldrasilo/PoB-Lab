# PoE 2: библиотека двух уходящих лиг

**Сбор 11 декабря 2026, Europe/Moscow: 26 новых линий персонажей, 87 наблюдений PoB, 75 различных содержимых XML.** Источники — публичные страницы poe.ninja для Forbidden Rites и Runes of Aldur. Все восемь сочетаний лиги и режима представлены.

Сохранены оригинальные коды из поля Import code for Path of Building, точные URL стадий, время захвата и фактические options Time machine. Экспорты дополнены карточками, машиночитаемым каталогом и указателями по классу, восхождению, навыкам, уникальным предметам и режиму.

## Навигация

- [Карточки персонажей](#персонажи-и-история) — таблица ниже; внутри каждой карточки ссылки на оригинальные коды и источники каждой стадии.
- [catalog.json](catalog.json) — 26 линий и 87 снимков с хешами, контекстом отбора и метриками конкретной стадии.
- [indexes.json](indexes.json) — поиск по лиге/режиму, классу, восхождению, навыку, уникальному предмету и цели отбора.
- [Уникальные предметы](UNIQUES.md) — навигация по предметам выбранного контекста экипировки.
- [inventory.json](inventory.json) — разобранные деревья, группы/уровни камней, назначения предметов, конфигурация, отдельно PlayerStat и MinionStat. Полный текст предметов остаётся в оригинальном коде.
- [Проверка и расхождения](REVIEW.md) · [машиночитаемая проверка](validation.json) · [полная перекрёстная сверка](crossvalidation-report.json).
- [Общий вход в энциклопедию](../../README.md) · [предыдущие шесть линий](../../0.5.5-forbidden-rites/README.md).

## Покрытие

В ячейке — **персонажи / сохранённые снимки**. SC trade означает обычную торговую лигу, HC trade — торговый хардкор, SSF — одиночный режим без торговли, HC SSF — его хардкорный вариант. Режим взят из видимого селектора и URL источника, а не из имени персонажа.

| Лига | SC trade | HC trade | SSF | HC SSF |
|---|---:|---:|---:|---:|
| Forbidden Rites | 11 / 33 | 2 / 12 | 2 / 9 | 2 / 12 |
| Runes of Aldur | 3 / 8 | 2 / 4 | 2 / 5 | 2 / 4 |

Новая партия охватывает **8 базовых классов, 21 восхождение в наблюдениях и 87 различных названий уникальных предметов в выбранных контекстах XML**. Вместе с предыдущей партией присутствует 22 восхождения. Это охват собранных данных, не обещание полного перечня игры или всех архетипов.

По задаче исследования отобраны 8 кандидатов с сильными отображаемыми показателями урона и защиты, 3 кандидата на крайность по урону, 7 — по защитному показателю и 8 дополнительных линий прогрессии в разных режимах. Это основания отбора, не доказанный баланс, реальная цель автора или оценка качества игры.

По сетке Hour3, Hour6, Hour12, Day1, Week1 и Latest проверены 156 точек:69 сохранены,87 недоступны в самом источнике. Доступных, но пропущенных точек этой сетки нет. Остальные 18 сохранений — дополнительные доступные стадии, например Day3, Hour18 или поздняя неделя.

## Персонажи и история

| Персонаж | Лига / режим | Последнее восхождение / уровень | Навык на последней странице | Снимков |
|---|---|---|---|---:|
| [Druid_seis](cards/forbiddenrites--ead20303cb0a.md) | Forbidden Rites / SC trade | Shaman / 98 | Spark | 3 |
| [FR_DontBurnMePls](cards/forbiddenrites--809e855b580c.md) | Forbidden Rites / SC trade | Lich / 99 | Profane Ritual | 3 |
| [LayLuongssf](cards/forbiddenrites--79734f7b2e31.md) | Forbidden Rites / SC trade | Amazon / 99 | Lightning Spear | 1 |
| [LeBriser](cards/forbiddenrites--a5007534c52c.md) | Forbidden Rites / SC trade | Titan / 96 | Earthshatter | 2 |
| [Lichwryt](cards/forbiddenrites--b9f75c91591e.md) | Forbidden Rites / SC trade | Blood Mage / 97 | Dark Consequences | 5 |
| [Perfecta_EST](cards/forbiddenrites--f70a587ac309.md) | Forbidden Rites / SC trade | Warbringer / 94 | Leap Slam | 3 |
| [RRYTVVP](cards/forbiddenrites--3fed6e359b55.md) | Forbidden Rites / SC trade | Stormweaver / 99 | Skyfall | 3 |
| [TimmortalTen](cards/forbiddenrites--c080ae6fbefe.md) | Forbidden Rites / SC trade | Gemling Legionnaire / 100 | Twister | 4 |
| [YugeMonke](cards/forbiddenrites--afb29a3fcf5c.md) | Forbidden Rites / SC trade | Spirit Walker / 99 | Companion: Zekoa, the Headcrusher | 2 |
| [lullabyTurnBackTime](cards/forbiddenrites--04f880318383.md) | Forbidden Rites / SC trade | Chronomancer / 100 | Comet | 5 |
| [期待那就对了](cards/forbiddenrites--206dba97f0f3.md) | Forbidden Rites / SC trade | Ritualist / 100 | Twister | 2 |
| [aLilGupee](cards/forbiddenriteshc--b91bb641e73c.md) | Forbidden Rites / HC trade | Witchhunter / 89 | Twister | 6 |
| [ctx_SpiritualOverflow](cards/forbiddenriteshc--1ee8f13b782b.md) | Forbidden Rites / HC trade | Disciple of Varashta / 77 | Ruzhan's Brand | 6 |
| [Angormus_Swords](cards/forbiddenriteshcssf--05ee397ed4d7.md) | Forbidden Rites / HC SSF | Smith of Kitava / 61 | Shield Wall | 6 |
| [Piioonethreenine](cards/forbiddenriteshcssf--aedc532a3346.md) | Forbidden Rites / HC SSF | Chronomancer / 40 | Arc | 6 |
| [Atlas_BaneofSSF](cards/forbiddenritesssf--43c1055c6a7f.md) | Forbidden Rites / SSF | Witchhunter / 87 | Oil Barrage | 4 |
| [FatbellyWWW](cards/forbiddenritesssf--2a3b1efdcf15.md) | Forbidden Rites / SSF | Invoker / 94 | Ice Strike | 5 |
| [BirDoT](cards/runesofaldur--1d892c5a82c7.md) | Runes of Aldur / SC trade | Acolyte of Chayula / 96 | Poisonburst Arrow | 2 |
| [OngGiaMercenary](cards/runesofaldur--ddedc507b09e.md) | Runes of Aldur / SC trade | Tactician / 99 | Supporting Fire | 3 |
| [Xebbbbbbb](cards/runesofaldur--bb7b3c24cf47.md) | Runes of Aldur / SC trade | Pathfinder / 99 | Ice Shot | 3 |
| [ElliShouts](cards/runesofaldurhc--a1fbf255c45d.md) | Runes of Aldur / HC trade | Gemling Legionnaire / 97 | Azmerian Wolf | 2 |
| [LeftCuppppppppppppppppp](cards/runesofaldurhc--e3081cdbadad.md) | Runes of Aldur / HC trade | Spirit Walker / 95 | Azmerian Wolf | 2 |
| [gssvdbbabbava](cards/runesofaldurhcssf--d2036c107e24.md) | Runes of Aldur / HC SSF | Witchhunter / 96 | Shield Wall | 2 |
| [tontoroi](cards/runesofaldurhcssf--8d680cbf7d08.md) | Runes of Aldur / HC SSF | Martial Artist / 98 | Devour | 2 |
| [Benkddbssf](cards/runesofaldurssf--b8f731202755.md) | Runes of Aldur / SSF | Infernalist / 100 | Arc | 2 |
| [Sheriff_Slams_Aldurably](cards/runesofaldurssf--9bbd3381b735.md) | Runes of Aldur / SSF | Titan / 97 | Sunder | 3 |

## С каких линий начинать анализ

| Линия | Что сопоставлять |
|---|---|
| [FatbellyWWW](cards/forbiddenritesssf--2a3b1efdcf15.md) | SSF: ранний Martial Artist/Twister → Invoker/Ice Strike; 5 разных состояний, уровни 43–94. |
| [aLilGupee](cards/forbiddenriteshc--b91bb641e73c.md) | HC: Twister сохраняется, меняются уровень 27–89, дерево и экипировка; 6 наблюдений / 5 разных XML. |
| [lullabyTurnBackTime](cards/forbiddenrites--04f880318383.md) | Переходы Spark → Arc → Spark → Comet, уровни 37–100; отдельно изучать цену разгона урона для защиты. |
| [TimmortalTen](cards/forbiddenrites--c080ae6fbefe.md) | Один основной Twister, развитие 74–100; Hour18 и Day1 содержат один XML. |
| [Atlas_BaneofSSF](cards/forbiddenritesssf--43c1055c6a7f.md) | SSF: Lightning Spear → Glacial Lance → Oil Barrage, уровни 30–87. |
| [Xebbbbbbb](cards/runesofaldur--bb7b3c24cf47.md) | Runes SC: Ice Shot при переходе Deadeye → Pathfinder, уровни 68–99. |
| [OngGiaMercenary](cards/runesofaldur--ddedc507b09e.md) | Supporting Fire, уровни 69–99; читать MinionStat отдельно от PlayerStat. |
| [Sheriff_Slams_Aldurably](cards/runesofaldurssf--9bbd3381b735.md) | Runes SSF: смена ведущего навыка; сравнить ранний Hammer of the Gods и поздний Sunder с подписью AVG. |

Это очередь для последующего исследования, а не готовые рекомендации по прокачке. Для каждого перехода нужно определить боевой цикл, условие включения механики, доступность камней/уников, расход ресурсов и защитные компромиссы. Наблюдение смены предмета не устанавливает, почему игрок её сделал.

## Как читать числа и стадии

1. **Отбор, страница и XML разделены.** Таблица-лидерборд могла дать другое число, чем detail page и сохранённый XML. Ни одна величина не подменяет другую.
2. **Каждая стадия самостоятельна.** Класс/восхождение, дерево, навыки, экипировка и конфигурация принадлежат конкретному снимку. Нельзя переносить поздние свойства в раннюю стадию.
3. **EHP и Max Hit различны.** Высокий EHP сам по себе не доказывает защиту от одиночного удара, восстановление или устойчивость в бою.
4. **AVG, DOT, DPS и общий цикл различны.** Нули FullDPS/PlayerStat не доказывают отсутствие урона; оригинальные MinionStat и контекст выбранного навыка сохранены.
5. **История неполная.** SOURCE_DISABLED означает недоступность в источнике; AVAILABLE_NOT_COLLECTED — доступную стадию, не вошедшую в эту выборку. У ряда линий история начинается лишь с поздних недель.
6. **Latest не равно готовому эндгейму.** У трёх линий Latest недоступен; их последняя доступная неделя сохранена под своим именем. У некоторых Latest остаётся низкого уровня. Причина остановки истории неизвестна.
7. **Версия патча не выдумана.** Экспорт сообщает PathOfBuilding2, targetVersion0_1 и дерево 0_5. Это не доказательство точного исторического патча и не гарантия работоспособности после обновления игры; exactGamePatch=null.
8. **Проверен материал, не эффективность билда.** Нативный PoB, валидация в игре, цены предметов, поддержание условий и полный боевой DPS здесь не проверялись.

## Происхождение и воспроизводимость

Исходная data-ветка: `research/build-encyclopedia`, базовая ревизия `457b2320a7602de1f64fcc63c67c0bb930e542bd`. Актуальные инженерные правила прочитаны на `b15c5f4a308d25ef04d4189ac593d054d3ee3464`. Новая работа — сбор публичных данных; engine, VM CI и установленный MCP не менялись.

Время захвата UTC: `2026-12-10T21:51:55.228Z` — `2026-12-10T22:03:51.795Z`. Окончание обеих лиг вместе с 1.0 описано в [официальном FAQ GGG](https://www.pathofexile.com/forum/view-thread/4000430). Дата отдельного historical snapshot задаётся его меткой относительно начала конкретной лиги, поэтому Hour3 разных лиг не означает одну календарную дату.

Из папки этой партии повторная проверка без сети и движка:

```bash
python tools/pob_inventory.py batch captures --output /tmp/poe2-capture-review.json
```

SHA-256 считается отдельно для файла, payload кода после удаления только внешних ASCII whitespace, декодированного XML и observation-файла. Полные payload не перегенерировались. Совпадающие содержимые помечены в sameXmlAs; наблюдения разных стадий сохранены.
