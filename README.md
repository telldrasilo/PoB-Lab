# PoB Lab — лаборатория билдов Path of Exile 1

> **Status (2026-12-09):** Unified PoE1/PoE2 strategy: docs/PRODUCT_ROADMAP.md; current state: DEVELOPMENT_STATE.md; CI: docs/CI_INFRASTRUCTURE.md. Below is retained historical PoE1 reference, not current task queue or deployment authorization.

**Статус 29.11.2026:** [PR #30](https://github.com/telldrasilo/PoB-Lab/pull/30), режим стабилизации релиза 0.2.0, граница функциональности `208a2f2`. Последняя завершённая полная Linux-регрессия `a31fbb5`: [165/165 UNIT](https://github.com/telldrasilo/PoB-Lab/actions/runs/46269457570/job/141366852255), [реальный PoB и независимый реимпорт PASS](https://github.com/telldrasilo/PoB-Lab/actions/runs/46269457683/job/141366853020). Windows на текущем коде ещё не проверен; исторический Windows PASS `11566e3` не переносится на новую ревизию. GUI/LIVE остаются отдельными этапами. [Релизная приёмка](docs/RELEASE_STABILIZATION.md), [состояние](DEVELOPMENT_STATE.md). Не сливать и не развёртывать без отдельного разрешения.

Ранее, 12.11.2026, на прежней версии были проверены основные GUI/headless показатели Hierophant 97 и локальные эксперименты. Приведённые ниже исторические операторские инструкции не являются разрешением на обновление установленного сервера.

**Цель:** задания из ChatGPT → сохранённый Path of Building → эксперименты с временной копией → расчёты настоящим движком PoB → сравнение вариантов.

## Архитектура

ChatGPT private plugin → существующий аутентифицированный туннель → Node.js 22 gateway на 127.0.0.1:8765 → pinned `PoBLuaApiClient` (из ianderse/pob-mcp) → временный headless-процесс Path of Building Community Fork + совместимый Lua CLI.

**Контракт черновой ветки:** по умолчанию три read-only инструмента: `pob_status`, `pob_list_builds`, `pob_inspect_build`. Явный локальный флаг `-EnableExperiments` добавляет `pob_simulate` (1–8 разрешённых изменений только в изолированном процессе, без сохранения). Это не подтверждение доступности четвёртого инструмента в установленном плагине. Приватное сохранение/список/проверка вариантов существуют только как внутренние методы за отдельными флагами, не как MCP API; см. [SAFE_EXPORT_330](docs/SAFE_EXPORT_330.md). Исходные XML не перезаписываются.

**Импорт внешнего билда (#39, черновик):** отдельный локальный флаг `-EnableImports` включает `pob_import_build` (XML или native PoB export code). `-EnableExperiments` дополнительно разрешает те же ограниченные изменения в копии импортированного билда. Без сетевых URL, сохранения в Builds и изменения оригинала. Подготовка и приёмка: [IMPORT_ACCEPTANCE](docs/IMPORT_ACCEPTANCE.md).

## CI: отдельная Ubuntu VM и Windows

Linux UNIT для активного PR #30 выполняется на `pob-linux-ci` (Hyper-V, Ubuntu Server 26.04.1 LTS, 6 vCPU, 8 ГБ фиксированной RAM, динамический VHDX 50 ГБ). GitHub Runner работает как systemd-служба от `pobrunner`; открытые SSH/PowerShell/VMConnect не нужны. Windows UNIT и реальный headless остаются на `windows-latest`. Реальный Linux headless и независимый реимпорт подтверждены на предыдущих ревизиях; текущий кандидат требует собственных результатов. CI не заменяет локальный Windows MCP и его туннель, не использует пользовательские XML и не развёртывает код. [Эксплуатация, диагностика и стратегия CI](docs/CI_INFRASTRUCTURE.md).

## Windows: подготовка

1. Открой существующий репозиторий `D:\PoB-Lab-Git` (не создавай новый клон поверх данных).
2. Запусти npm run check в PowerShell с Node 22. Эти тесты синтетические и **не** проверяют реальный PoB.
3. Выполни powershell -ExecutionPolicy Bypass -File .\scripts\prepare-upstream.ps1 для загрузки двух публичных закреплённых GitHub-коммитов и сборки побочного MCP. **GitHub CLI и повторная авторизация не нужны.**
4. Настрой переменные окружения по .env.example, используя локальный секрет не короче 24 символов. Никогда не сохраняй заполненный файл в Git.
5. **Уже выполнено:** закреплённый LuaJIT собран и проверен локально; реальные вычисления на билде Hierophant 97 сверены с графическим PoB по основным характеристикам.
6. **Для первой интеграции не устанавливай `POBLAB_APPROVED_ENGINE`.** Вместо этого запускай `scripts/start-readonly-mcp.ps1` и существующий Graphite tunnel-client по инструкции ниже. Изменения PoB из ChatGPT пока запрещены.

Исторические команды установки и smoke-test на Windows выполнены владельцем. Актуальная ревизия установленного сервера и контракта плагина не проверена в этой сессии; GitHub-коммит сам не обновляет локальный процесс.

## Windows: диагностика Lua (после успешной сборки)

```powershell
cd D:\PoB-Lab-Git
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\diagnose-lua.ps1
```

Диагностика **только читает** закреплённый PoB и проверяет компиляцию `Modules/Main.lua` найденным CLI; не скачивает исполняемые файлы, не меняет исходники и не устанавливает `POBLAB_APPROVED_ENGINE`. Если CLI установлен вне `PATH`, можно явно передать `-LuaExe 'C:\полный\путь\к\luajit.exe'`.

Возможные результаты: `NO_LUA_CLI_FOUND` (отсутствует командный интерпретатор), `LUA_SYNTAX_INCOMPATIBLE` (например, обычный LuaJIT не понимает составные операторы), `LUA_SYNTAX_COMPATIBLE` (компиляция прошла; расчёты и совпадение с GUI **не доказаны**). Не подменяйте CLI библиотекой `lua51.dll` из Windows runtime.

## Windows: собираем совместимый LuaJIT CLI (официальный исходник)

После успешного `prepare-upstream.ps1`:

```powershell
cd D:\PoB-Lab-Git
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\prepare-luajit.ps1
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\diagnose-lua.ps1
```

`prepare-luajit.ps1` использует **только закреплённый официальный LuaJIT v2.1** из [LuaJIT/LuaJIT](https://github.com/LuaJIT/LuaJIT); собирает локальный Windows CLI через Visual Studio C++/MSVC, автоматически находит VSDevCmd при необходимости, проверяет `+=` и компиляцию `Modules/Main.lua`. Готовый `vendor\lua-cli\luajit.exe` остаётся рядом с проектом; `PATH`, установленные PoB/Graphite/WoW и туннели не меняются. Повторный запуск проверяет существующий результат; неизвестные файлы никогда не перезаписываются.

Сборка **не означает**, что расчёты GUI и headless совпадают. Только после отдельного `lua_start`/GUI parity smoke разрешается выставлять `POBLAB_APPROVED_ENGINE`; для PoE 3.30 проверку повторяем.

## Windows: проверяем живой headless-движок (без пользовательских билдов)

После успешных `LUAJIT_CLI_READY` и `LUA_SYNTAX_COMPATIBLE`:

```powershell
cd D:\PoB-Lab-Git
git pull --ff-only
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\smoke-headless.ps1
```

Скрипт сначала выполняет `RESULT: POB_HEADER_COMPAT_SMOKE_OK`: этот тест проверяет служебные заголовки `#@` через временный Lua-загрузчик, не редактируя исходники PoB. Затем он использует **закреплённые** PoB, `pob-mcp` и LuaJIT, запускает проектный ограниченный тест `scripts/verify-headless-core.mjs` через неизменённый API `pob-mcp`: headless-загрузку *тестового XML*, расчёт DPS на Arc, проверку Life и восстановление дерева. Полный upstream-тест пока не проходит отдельную негативную проверку добавления некорректного предмета — это зафиксировано в [матрице совместимости](docs/COMPATIBILITY.md) и не относится к разрешённым операциям шлюза PoB Lab. Тестовый XML берётся только из `vendor/pob-mcp`; каталог пользовательских билдов не читается и не изменяется. Торговые запросы отключены; сервер и туннель не запускаются.

Успех: `RESULT: HEADLESS_BRIDGE_SMOKE_PASSED`. Для второго теста полного MCP-контракта можно позднее указать `-Full`. **Даже успех обоих тестов не доказывает совпадение чисел с GUI**; необходимо сравнить конкретный билд при идентичной конфигурации. Значение `POBLAB_APPROVED_ENGINE` пока оставляем пустым.

## Windows: базовый отчёт по настоящему билду и сравнение с GUI

Уже подтверждён рабочий headless PoB на Windows, но требуется проверить **совпадение чисел** с десктопным Path of Building на одном сохранении, с одинаковыми настройками.

Сначала выведи список своих XML **без их открытия**:

```powershell
cd D:\PoB-Lab-Git
git pull --ff-only
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\capture-parity.ps1
```

Затем явно выбери **конкретный** XML из списка:

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\capture-parity.ps1 -BuildPath 'C:\Users\user\Documents\Path of Building\Builds\MyBuild.xml'
```

Имя файла в примере нужно заменить реальным. Если билды хранятся в другом каталоге: `-SearchRoot 'D:\...\Builds'` (только для поиска), либо `-BuildPath 'D:\...\build.xml'` (для снимка).

Скрипт читает выбранный XML, запускает **тот же закреплённый headless PoB**, запрашивает численные показатели, активную группу навыков, дерево, spec/item set и конфигурацию, проверяет неизменность исходного SHA-256 и сохраняет **только локальный** JSON-отчёт в `workspace/parity/`. Не выполняет import/save в каталог пользователя; XML, экипировка и полный путь к исходному билду в отчёте не записываются. `workspace/` исключён из Git.

После получения JSON открой **то же сохранение** в обычном GUI PoB и сверь Life, Mana, Total DPS/Combined DPS, EHP, сопротивления, блок и те показатели max-hit, которые есть в обеих версиях. Проверь вкладку Calcs, выбранный активный skill/part, активный spec, набор предметов, флаконы, тип противника и Configuration. **Отсутствующие поля в JSON имеют null, а не ноль.** `TotalEHP` не заменяет физический или элементальный maximum hit taken.

Снимок — только headless baseline; `POBLAB_APPROVED_ENGINE` не устанавливается автоматически. Если GUI и headless отличаются, исследуем конкретную конфигурацию вместо подгонки цифр.

## Windows: controlled experiments on a disposable copy (NOT ChatGPT/MCP yet)

After the real GUI/headless headline check, run two **operator-local**, strictly single-parameter tests on the selected saved XML, without editing the saved build:

```powershell
cd D:\PoB-Lab-Git
git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw 'Git update failed' }
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\capture-parity.ps1 -BuildPath 'C:\Users\user\Documents\Path of Building\Builds\1.xml' -Experiments
if ($LASTEXITCODE -ne 0) { throw 'Local experiments failed' }
```

The existing `capture-parity.ps1` entrypoint remains unchanged by default; only `-Experiments` enables this new workflow. The script checks the exact pinned PoB/LuaJIT/pob-mcp revisions, copies the selected XML to a private OS temporary directory, and runs every trial inside a **separate short-lived headless Lua process**:

- **Level minus one:** e.g. 97→96. This is a controlled technical perturbation, not a recommended respec.
- **Configured Shock effect minus 10 points:** e.g. 50→40, **only if** the selected saved configuration explicitly contains `conditionEnemyShocked=true` and a numeric `conditionShockEffect >= 10`. Otherwise this test reports `SKIPPED_SAVED_CONFIG_NOT_EXPLICIT`; it never guesses or switches on a buff.

Before variants, a second fresh session must reproduce the initial baseline. Every applied change is confirmed by querying PoB state. The result prints per-experiment DPS/EHP deltas and writes a **local-only** JSON file to `workspace/experiments/`, which is ignored by Git. Missing stats are **null**, not zero, and a zero numerical delta is reported honestly. The source file SHA-256 must match both the scratch copy and its end-of-test state, or no report is produced.

These experiments validate reproducible calculations, **not the desirability** of lowering character level or weakening shock. The GUI parity of each variant, 3.30 compatibility, item replacement (issue #13) and ChatGPT plugin interoperability remain unverified. No server/tunnel, GitHub upload of the XML, or `POBLAB_APPROVED_ENGINE` activation is involved.

## Windows: structured audit of your own build (read-only)

After the successful pinned headless and one-variable experiments, the next stage gathers the **actual** gem groups, equipped slots, passive node IDs/masteries, specs, item sets and combat configuration. Only the explicitly selected save is read:

```powershell
cd D:\PoB-Lab-Git
git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw 'Git update failed' }
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\capture-parity.ps1 -BuildPath 'C:\Users\user\Documents\Path of Building\Builds\1.xml' -Inventory
if ($LASTEXITCODE -ne 0) { throw 'Structured inventory failed' }
```

The **whole detailed JSON** is written under gitignored `workspace/inventory/inventory-*.json` and contains names, item *raw* mod lines, socket groups, tree nodes and configuration. **Do not upload the whole JSON to GitHub or share it indiscriminately.** The console prints only `BUILD_AUDIT_SUMMARY` with counts, headline stats, selected skill and up to six locally observed **gem measurement hypotheses**, plus `STRUCTURED_BUILD_AUDIT_PASSED` and `SOURCE_XML_UNCHANGED: true`.

Gem +1 level/quality candidates are generated only from currently enabled groups/gems with simple numeric bounds. These are **research candidates**, not recommendations, purchase availability, expected DPS gains or eligibility assertions. They are not automatically executed. For the tree, allocated IDs and mastery options are captured but neither connectivity nor node names are invented; proper pathing must be measured later. Item replacement remains disabled due to [upstream item-text problem](https://github.com/telldrasilo/PoB-Lab/issues/13).

Our future selection rule: review the real candidate list, test **one variable at a time on an independent private XML copy**, compare DPS, EHP and separate max-hit/survivability measures where available, and keep candidates that meet the user's chosen priorities. No MCP mutation approval, public tunnel, external account access or PoE 3.30 claim is introduced by this audit.

## Windows: измеряем настоящие кандидаты по камням без изменения оригинала

После успешной локальной `-Inventory` проверки доступно отдельное явное действие:

```powershell
cd D:\PoB-Lab-Git
git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw "Git update failed" }
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\capture-parity.ps1 -BuildPath 'C:\Users\user\Documents\Path of Building\Builds\1.xml' -GemTrials
if ($LASTEXITCODE -ne 0) { throw "Gem measurements failed" }
```

The tool **re-derives** a hard-capped list (at most 8) from the exact saved XML using frozen `getSkills`. It runs a deterministic, fresh-process control and then **one source-observed gem level/quality adjustment per new PoB LuaJIT process**. Each mutation must pass exact gem-index/name/level readback and verify no other gem or main socket-group selection was altered; failed candidates are reported as `REJECTED_OR_UNVERIFIED`. Remaining candidates can still be measured. The original and temporary copied XML hashes are checked unchanged.

The CLI prints `GEM_TRIAL_RESULT` per candidate and a final `GEM_TRIAL_SUMMARY`, with status `ISOLATED_GEM_TRIALS_COMPLETED` and `SOURCE_XML_UNCHANGED: true`. Full numerical results stay in ignored `workspace/gem-trials/`, not uploaded to GitHub. No gear changes are attempted. **A changed DPS is not proof that a gem is obtainable, that a support trigger still activates its linked skill, or that a different Skill Part behaves identically.** Cast when Damage Taken / Enfeeble / Punishment linked groups require separate level-requirement and trigger compatibility checks. Candidates in a disabled group are excluded.

The real Windows engine CI creates an entirely synthetic Arc fixture from the pinned public sample and verifies at least one genuine local gem mutation; no user saved XML is used by CI. ChatGPT gateway mutation approval, plugin/tunnel, and PoE 3.30 compatibility remain separate gates.

## Подключение через существующую инфраструктуру Graphite (read-only)

Не создаём новый tunnel-client или новый мост. Переиспользуются подтверждённые локальные файлы:
- `D:\Graphite\tunnel-client\tunnel-client.exe`
- `D:\Graphite\plot-architect\site\scripts\mcp-local-stdio.mjs`
- существующая схема `CONTROL_PLANE_API_KEY` с разрешениями Tunnels: Read, Use.

**Важно:** PoB требует отдельный tunnel ID, чтобы не переназначить работающие туннели Graphite/WoW. Его получают тем же штатным способом, что раньше; это не новый программный механизм. Не используйте Graphite/WoW ID в PoB.

### PowerShell №1: запустить локальный PoB MCP

```powershell
cd D:\PoB-Lab-Git
git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw 'Ошибка Git' }
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\start-readonly-mcp.ps1 -BuildsDir 'C:\Users\user\Documents\Path of Building\Builds'
```

Сервер на `127.0.0.1:8765/mcp`, секрет создаётся локально в игнорируемом Git каталоге `workspace/secrets` с ACL текущего пользователя. Он публикует только `pob_status`, `pob_list_builds`, `pob_inspect_build`; изменения и выгрузка сырого XML запрещены.

### PowerShell №2: проверить локальный MCP до запуска туннеля

```powershell
cd D:\PoB-Lab-Git
node.exe .\scripts\verify-readonly-mcp.mjs --live
if ($LASTEXITCODE -ne 0) { throw 'Локальный MCP не прошёл проверку' }
```

Проверяются Bearer-авторизация, запрещённые вызовы, входные данные и настоящий расчёт на копии сохранённого XML. Ничего не меняет в GUI PoB.

### PowerShell №2: запуск знакомого Graphite tunnel-client

Загрузите `CONTROL_PLANE_API_KEY` в **окружение этого терминала** ровно так, как это уже делается для Graphite; секрет никогда не выводить, не сохранять в GitHub и не передавать в чат.

```powershell
cd D:\PoB-Lab-Git
$env:POBLAB_TUNNEL_ID = 'tunnel_<отдельный ID для PoB>'
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\start-graphite-tunnel.ps1
```

Скрипт вызывает только уже установленный `tunnel-client.exe run --control-plane.tunnel-id ... --mcp.command ...` и запускает **неизменённый** Graphite `mcp-local-stdio.mjs`. Его дочерний процесс временно получает `GRAPHITE_LOCAL_MCP_URL=http://127.0.0.1:8765/mcp` и отдельный токен PoB. Работающий Graphite не затрагивается.

Настоящая доступность через ChatGPT и привязка приватного плагина будут проверены отдельно; локальный успех не означает, что туннель уже подключён.
## Основные документы

- [Оперативное состояние разработки](DEVELOPMENT_STATE.md)
- [CI: инфраструктура и операторский регламент](docs/CI_INFRASTRUCTURE.md)
- [Модель ветвления, issues и выпуск](docs/REPOSITORY_WORKFLOW.md)
- [Roadmap 3.30](docs/AUTONOMOUS_ROADMAP_330.md)
- [Приватные варианты и безопасный реимпорт](docs/SAFE_EXPORT_330.md)

- [Архитектура](docs/ARCHITECTURE.md)
- [Безопасность](docs/SECURITY.md)
- [Инструменты и схемы](docs/TOOL_CONTRACTS.md)
- [Совместимость 3.29→3.30](docs/COMPATIBILITY.md)
- [Закреплённые версии](docs/UPSTREAM_LOCK.json)
- [План реализации](docs/IMPLEMENTATION_PLAN.md)
- [Решения](docs/DECISIONS.md)
- [Правила AGENTS](AGENTS.md)

Third-party: [ianderse/pob-mcp](https://github.com/ianderse/pob-mcp) (GPL-3.0) и [Path of Building Community Fork](https://github.com/PathOfBuildingCommunity/PathOfBuilding) остаются отдельными зависимостями.

## Лицензия

Исходный код PoB-Lab — [GNU GPL v3 (GPL-3.0-only)](LICENSE). Лицензии и авторство зависимостей: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Открытая лицензия исходников не открывает локальный MCP, пользовательские билды, токены или туннель.

For an explicitly enabled gateway, pass the same `-EnableExperiments` / `-EnableImports` flags to `scripts/start-graphite-tunnel.ps1`. The launcher requires the exact ordered catalog and rejects extra, missing or unexpected tools. No Graphite/WoW service changes.
