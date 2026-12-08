# Forbidden Rites: срезы прокачки

Дополнение к [каталогу шести эндгейм-билдов](../README.md). Источник: Time Machine на страницах **тех же** персонажей poe.ninja, лига Forbidden Rites, Softcore Trade, патч 0.5.5. Снимки не реконструировались. Время в таблице отсчитывается от старта лиги по меткам сайта, а не от личного старта игры.

В ячейке указан уровень персонажа, ссылка ведёт на исходный импортируемый код PoB. «—» означает, что poe.ninja сообщил об отсутствии персонажа в этом срезе. † означает побайтно совпадающий код: ссылка ведёт на уже сохранённый экземпляр.

| Эндгейм-архетип | 3 ч | 6 ч | 12 ч | День 1 | Неделя 1 |
| --- | --- | --- | --- | --- | --- |
| Gemling Legionnaire / Twister | [41](pob/01-gemling-twister/hour-3.pob.txt) | [71](pob/01-gemling-twister/hour-6.pob.txt) | [89](pob/01-gemling-twister/hour-12.pob.txt) | [97](pob/01-gemling-twister/day-1.pob.txt) | [100†](../pob/01-gemling-twister.pob.txt) |
| Martial Artist / Flicker Strike | — | — | — | — | — |
| Disciple of Varashta / Navira's Fracturing | — | — | — | — | — |
| Oracle / Grim Pillars | [25](pob/04-oracle-grim-pillars/hour-3.pob.txt) | [25†](pob/04-oracle-grim-pillars/hour-3.pob.txt) | [25†](pob/04-oracle-grim-pillars/hour-3.pob.txt) | [83](pob/04-oracle-grim-pillars/day-1.pob.txt) | [98](pob/04-oracle-grim-pillars/week-1.pob.txt) |
| Infernalist / Comet | — | — | [53](pob/05-infernalist-ailment-comet/hour-12.pob.txt) | [80](pob/05-infernalist-ailment-comet/day-1.pob.txt) | [98](pob/05-infernalist-ailment-comet/week-1.pob.txt) |
| Deadeye / Ice Shot | — | — | — | — | [98](pob/06-deadeye-ice-shot/week-1.pob.txt) |

**Итого:** 14 найденных срезов из 30 проверенных, 11 новых уникальных файлов. [Индекс](manifest.json) хранит оригинальный URL каждого среза и недоступной записи, класс и восхождение на момент снимка, выбранную группу камней и SHA-256 исходного кода (без финального перевода строки). Каждый найденный код декодирован и проверен как PoB 2 с деревом `0_5`; расчёт GUI не проверялся.

## Три перехода для отдельного разбора

- **Twister:** у Mercenary Twister уже стоит в выбранной группе на 41-м и 71-м уровнях. На снимках 3 и 6 часов в экспорте не указано восхождение; на 12-м часу на 89-м уровне уже указан Gemling Legionnaire. Не выводим из этого скорость обычной прокачки или точный момент смены комплекта.
- **Grim Pillars:** один и тот же Oracle на 25-м уровне с Bonestorm в группе навыка виден в 3, 6 и 12 часов. К дню 1, на 83-м уровне, экспорт показывает Spell Totem с Grim Pillars. Сравнение даёт диапазон перехода, а не точный уровень, на котором его сделали.
- **Comet:** Infernalist в 12 часов показывает Essence Drain, в день 1 — Thrashing Vines, в неделю 1 — Cast on Elemental Ailment с Living Bomb, в финальном PoB — Cast on Elemental Ailment с Comet. Это повод исследовать промежуточные игровые циклы, а не строить прокачку обратным ходом от финального навыка.

Ранние снимки других игроков, если добавим их позже, будут отдельными сравнительными маршрутами, не продолжением этих персонажей.
