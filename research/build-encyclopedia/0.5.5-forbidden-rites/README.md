# Энциклопедия билдостроения PoE 2: Forbidden Rites (0.5.5)

**Корпус 001.** Шесть реальных персонажей, шесть базовых классов, шесть способов организовать бой. Цель: понять, какие игровые циклы строят игроки и зачем им конкретные навыки, предметы и пассивки.

**Прокачка:** [временные срезы тех же персонажей](timeline/README.md), от 3 часов до первой недели.

**Практика:** [база игровых приёмов и правила отбора](../gameplay-techniques.md).

## Выборка

Срез от 8 декабря 2026 г.: [poe.ninja, Forbidden Rites, Softcore Trade, уровень 95+](https://poe.ninja/poe2/builds/forbiddenrites?min-level=95), 61 322 проиндексированных персонажа. Все примеры взяты из первых 100 видимых строк среза, а не отобраны по DPS. Доли ниже относятся к **восхождениям** в выборке, не к доле конкретной связки. Это подборка для сравнения разных архетипов, не рейтинг шести самых популярных билдов и не список стартеров.

| ID | Класс → восхождение (доля) | Навык / игровой цикл | Персонаж | Исходный PoB |
| --- | --- | --- | --- | --- |
| 1 | Mercenary → Gemling Legionnaire (39%) | **Twister**. Движение с подготовкой залпа. | [ResurrectForbidden](https://poe.ninja/poe2/builds/forbiddenrites/character/heygyus-0416/ResurrectForbidden) | [Код](pob/01-gemling-twister.pob.txt) |
| 2 | Monk → Martial Artist (11%) | **Flicker Strike**. Ближний бой с телепортацией и зарядами. | [하데스일주년](https://poe.ninja/poe2/builds/forbiddenrites/character/%EB%B0%95%ED%83%9C%EC%A4%80-2959/%ED%95%98%EB%8D%B0%EC%8A%A4%EC%9D%BC%EC%A3%BC%EB%85%84) | [Код](pob/02-martial-artist-flicker-strike.pob.txt) |
| 3 | Sorceress → Disciple of Varashta (7%) | **Navira's Fracturing**. Команды джиннам и прислужники. | [KingFud_Djinn_FR](https://poe.ninja/poe2/builds/forbiddenrites/character/KingFud-1121/KingFud_Djinn_FR) | [Код](pob/03-varashta-navira-fracturing.pob.txt) |
| 4 | Druid → Oracle (7%) | **Grim Pillars**. Тотемы и позиционирование. | [ArkkFR](https://poe.ninja/poe2/builds/forbiddenrites/character/brazwv-1435/ArkkFR) | [Код](pob/04-oracle-grim-pillars.pob.txt) |
| 5 | Witch → Infernalist (6%) | **Comet** / Cast on Elemental Ailment. Триггерные заклинания через стихийные состояния. | [人魚貳](https://poe.ninja/poe2/builds/forbiddenrites/character/LEVEY-3488/%E4%BA%BA%E9%AD%9A%E8%B2%B3) | [Код](pob/05-infernalist-ailment-comet.pob.txt) |
| 6 | Ranger → Deadeye (5%) | **Ice Shot**. Прямой холодный урон из лука. | [Asleeem](https://poe.ninja/poe2/builds/forbiddenrites/character/godlygoose101-4007/Asleeem) | [Код](pob/06-deadeye-ice-shot.pob.txt) |

У Infernalist в строке лестницы указан Skyfall, но выбранная в оригинальном PoB основная группа — Cast on Elemental Ailment с Comet; Skyfall присутствует отдельно. Это пример, почему строка лестницы сама по себе не определяет, чем билд наносит урон.

## Использование и границы

Откройте нужный `.pob.txt`, целиком скопируйте код из Raw и вставьте в **Path of Building 2 → Import/Export Build → Import from Code**. Это оригинальные коды из поля экспорта poe.ninja, а не реконструкция. Все шесть декодируются в XML `PathOfBuilding2`; в каждом проверены класс, восхождение, уровень 100, дерево `0_5` и наличие дерева, камней и вещей. [Машиночитаемый индекс](catalog.json) хранит происхождение и SHA-256 кода (без финального перевода строки) и декодированного XML. Перерасчёт в GUI не выполнялся. Код фиксирует эндгейм-персонажа, не порядок его прокачки и не баланс 1.0; выводы под другой патч перепроверяем.

## Вопросы для будущих разборов

1. **Twister:** Что переносится между комплектами оружия и сколько теряем без полной подготовки вихря?
2. **Flicker Strike:** Чем этот персонаж заполняет паузу без зарядов или когда цепочка Flicker прерывается?
3. **Navira's Fracturing:** Что делает Navira, что делает Kelari и что дают постоянные прислужники, пока команды недоступны?
4. **Grim Pillars:** Чем окупается установка Spell Totem с Grim Pillars и что меняет Entangle между установками?
5. **Comet:** Чем накладываются состояния, какая из двух групп запускает Comet и как это работает на одиночной цели?
6. **Ice Shot:** Что дают Ice Shot, Tornado Shot и Snipe в разных ситуациях и какую роль играют миражи?

Для разбора каждого экземпляра фиксируем отдельно: роль навыков на пачках и на боссе → запуск и расход ресурса → что ломает цикл → чем помогает экипировка → как билд защищается во время подготовки → что можно снять без смены игровой идеи. Прокачку и переходы восстанавливаем отдельно, по ранним снимкам или гайдам, если они доступны. Помечаем, что видно прямо в экспорте, что подтверждено версионированным описанием механик, а что остаётся гипотезой для PoB или игры.

Связано с [требованиями к слою проектирования билдов](https://github.com/telldrasilo/PoB-Lab/issues/44#issuecomment-7526653832).
