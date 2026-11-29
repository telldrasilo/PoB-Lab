# PoB-Lab — инфраструктура CI и эксплуатация

**Переход на hosted CI:** текущая конфигурация ниже — историческая частная VM. Кандидат публичной инфраструктуры использует только GitHub-hosted Ubuntu/Windows. Не переключать видимость, пока проверка истории и удаление всех регистраций self-hosted runner не подтверждены. См. [PUBLICATION_READINESS.md](PUBLICATION_READINESS.md).

Состояние на 26.11.2026. Отдельная среда тестирования приватного репозитория `telldrasilo/PoB-Lab`, не развёртывание локального MCP. Активный черновик — [PR #30](https://github.com/telldrasilo/PoB-Lab/pull/30), ветка `feat/330-safe-export-foundation`.

## 1. Текущая конфигурация

| Компонент | Значение |
|---|---|
| Хост | Windows 10 Pro, Hyper-V |
| VM | `PoB-CI`, поколение 2, 6 vCPU, 8 GiB фиксированной RAM, Dynamic Memory выключена |
| Диск | Динамический VHDX 50 GiB; корневая ФС около 48 GiB |
| ОС | Ubuntu Server 26.04.1 LTS, amd64, hostname `pob-ci` |
| Сеть | Hyper-V Default Switch, DHCP, NAT; без публичного проброса портов |
| Администрирование | `pobadmin`, SSH с Windows или VMConnect |
| CI | `pobrunner` без sudo; `/home/pobrunner/actions-runner` (закрытый каталог) |
| Runner | `pob-linux-ci`, 2.338.2 на момент проверки; labels `self-hosted`, `Linux`, `X64`, `pob-lab-ci` |
| Служба | `actions.runner.telldrasilo-PoB-Lab.pob-linux-ci.service`, enabled, User=pobrunner |
| VM startup | Start, delay 30 s, stop ShutDown |
| Зависимости | git, curl, wget, jq, build-essential, ca-certificates, unzip; Node 22 через setup-node |

Диагностика владельца до перезагрузки: 6.6 GiB available из 7.2 GiB видимой памяти, swap 2.3 GiB не использовался, 38 GiB свободно (18% занято), `systemctl --failed` без ошибок, `dpkg --audit` без вывода. Это снимок, не постоянная гарантия ресурсов. Первоначальный OOM устранён в наблюдавшихся прогонах после перехода на фиксированную RAM; точная первопричина не доказана.

## 2. Как устроено выполнение

- `.github/workflows/ci.yml`: `npm run check` (синтаксис исходников и все Node-тесты) на Ubuntu runner только для PR из того же репозитория с текущей рабочей веткой. Остальные refs используют hosted Linux. Contents read, checkout persist-credentials false, timeout 15 min.
- Windows job в `ci.yml` остаётся `windows-latest` (Node 22, PowerShell 5.1/7, vendor recovery, MSVC LuaJIT и другие платформенные проверки).
- `.github/workflows/engine-smoke.yml` остаётся `windows-latest`, 30 min, реальные pinned PoB/LuaJIT/pob-mcp, тестовые XML, мастерства, Bloodline, экспорт и независимый реимпорт. Не заменять синтетическим Linux UNIT.
- GitHub передаёт задания через исходящее HTTPS. ChatGPT работает с GitHub API, не получает SSH/root-доступ. Локальный Windows MCP и его существующий туннель работают отдельно; CI не требует их запуска, секретов или доступа к Builds.

Отмена устаревших запусков: concurrency для каждого workflow и номера PR; новый коммит отменяет предыдущий незавершённый прогон в той же группе. Для push и workflow_dispatch используется уникальный run_id, поэтому они не вытесняют друг друга и PR-прогоны. Это не PASS и не исключает ни одного теста; на финальном кандидате обязательны полные проверки. Пути запуска и Windows jobs сохранены. См. [порядок выпуска](REPOSITORY_WORKFLOW.md).

## 3. Обычная эксплуатация

Не нужны автозапуск терминала Ubuntu, открытое окно Hyper-V или SSH. При загрузке VM systemd самостоятельно запускает runner. Автозапуск всей VM с Windows настроен, но полный перезапуск хоста ещё не проверен. Компьютер должен оставаться включённым и не уходить в сон на время CI. Не выключать/перезагружать VM во время задания; сначала убедиться, что runner Idle на [странице Runners](https://github.com/telldrasilo/PoB-Lab/settings/actions/runners).

Проверка на Windows в PowerShell администратора:

```powershell
Get-VM -Name 'PoB-CI' | Format-List State,Uptime,AutomaticStartAction,AutomaticStartDelay,AutomaticStopAction
Get-VMMemory -VMName 'PoB-CI' | Format-List DynamicMemoryEnabled,Startup
Get-VMNetworkAdapter -VMName 'PoB-CI' | Select-Object -ExpandProperty IPAddresses
```

Если IP не отображается или изменился, открыть `vmconnect.exe localhost PoB-CI` и выполнить `ip -4 addr` или `hostname -I` в Ubuntu. Подключаться по актуальному IPv4: `ssh pobadmin@<current-ip>`. Не отключать проверку SSH host key; при смене IP сверить отпечаток с ключом самой VM. Default Switch DHCP меняет адрес; статический IP не требуется для runner.

В SSH или VMConnect:

```bash
free -h
df -h /
systemctl --failed --no-pager
systemctl show actions.runner.telldrasilo-PoB-Lab.pob-linux-ci.service -p User -p ActiveState -p UnitFileState
sudo systemctl status actions.runner.telldrasilo-PoB-Lab.pob-linux-ci.service --no-pager -l
sudo journalctl -u actions.runner.telldrasilo-PoB-Lab.pob-linux-ci.service -n 40 --no-pager
sudo dpkg --audit
id pobrunner
```

Ожидается active/enabled/User=pobrunner; в журнале — Connected to GitHub и Listening for Jobs. Если нужно штатно перезапустить службу, только при Idle: `sudo systemctl restart actions.runner.telldrasilo-PoB-Lab.pob-linux-ci.service`. После рестарта проверять реальное выполнение задания. Не публиковать секреты или полный диагностический дамп без проверки.

## 4. VPN и диагностика сети

Amnezia VLESS: у владельца включено раздельное туннелирование сайтов в режиме «Через VPN», `ssh.exe` добавлен в исключения приложений «Напрямую». С этой конфигурацией SSH и полный Linux CI после reboot прошли. Это не доказывает совместимость любых VPN-настроек или что именно исключение устранило таймаут. Старый DHCP-адрес после перезагрузки стал недействительным; новый обслуживался Default Switch. Постоянные маршруты не добавлялись.

При таймауте сначала выяснить актуальный IPv4 гостя, затем проверить `Find-NetRoute -RemoteIPAddress <current-ip>` и `Test-NetConnection <current-ip> -Port 22` в Windows. Ожидается `vEthernet (Default Switch)`. Не менять маршрут, если он уже правильный. Сравнить VPN on/off при необходимости. В Ubuntu:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 15 https://github.com
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 15 https://api.github.com
```

HTTP 200 проверяет базовую доступность, не все Actions endpoints. Реальный CI — обязательное подтверждение. При проблеме apt проверить VPN и репозитории, не отключать проверку подписей. Не пробрасывать SSH наружу.

## 5. Регистрация и безопасность

Runner уже зарегистрирован. Повторная регистрация только при необходимости и по командам из GitHub Settings → Actions → Runners → New self-hosted runner (Linux x64). Проверить SHA-256 официального архива. Не запускать runner от root или `pobadmin`. Для установки службы использовать только доверенный дистрибутив; не исполнять от root изменённые CI-задания или файлы из workspace.

Первоначальные регистрации возвращали HTTP 404. Успех получен со свежим токеном, созданным владельцем через `gh api --method POST repos/telldrasilo/PoB-Lab/actions/runners/registration-token`; первопричина предыдущих 404 не доказана. Ввод токена скрыто, не в истории команд, чатах, Git или CI-логах. Токен, ранее попавший в журнал, не использовать. Не создавать токены без разрешения владельца.

Persistent self-hosted runner исполняет доверенный код репозитория и может сохранять состояние между заданиями. Условие в workflow ограничивает штатное назначение, но не является абсолютной границей безопасности для других изменяемых workflows. Не выполнять непроверенный PR-код, не подключать диски хоста, Docker socket, личные XML, ключи SSH/туннелей и другие секреты. Сетевая изоляция от Windows/LAN не доказана. Отдельная учётная запись и VM уменьшают риск, но не гарантируют sandbox. Следить за свободным диском; не удалять рабочие файлы при активном CI, не применять произвольные рекурсивные очистки. Обновления ОС/runner — штатным способом с последующей регрессией.

## 6. Доказательства и согласованная стратегия

| Проверка | Результат |
|---|---|
| Linux UNIT на `17c1685afef737be9a38d133c50e95b9a0184d21` (PR merge dd8bc03) | [87/87 PASS](https://github.com/telldrasilo/PoB-Lab/actions/runs/45828101022/job/139937411291) |
| Linux UNIT после reboot + Amnezia, PR head `d685a7dc314c947eb4cb76be9e814604ef2dca71` (merge 5484162) | [87/87 PASS](https://github.com/telldrasilo/PoB-Lab/actions/runs/45828262594/job/139946644013), Node 22.23.5, 0 fail, 0 skip |
| Windows UNIT на том же PR head | [FAIL без шагов](https://github.com/telldrasilo/PoB-Lab/actions/runs/45828262594/job/139946646337), облачная квота |
| Windows real headless | [FAIL без шагов](https://github.com/telldrasilo/PoB-Lab/actions/runs/45828262852/job/139937970158), облачная квота |
| Последний полностью принятый baseline WIN/REIMPORT | `11566e3`, [run 45628858699](https://github.com/telldrasilo/PoB-Lab/actions/runs/45628858699) |
| Реальный Linux headless / GUI / owner LIVE | UNVERIFIED |

1. Linux-first: выполнять UNIT и независимые P0/P1 задачи на готовой VM. Следующий крупный технический блок — воспроизводимый pinned LuaJIT/PoB/pob-mcp под Linux. Проверить платформенные предположения, настоящие расчёты, синтетические 3.30 fixtures, мастерства, Bloodline, независимый реимпорт и негативные сценарии. Не считать Linux UNIT доказательством работы движка.
2. Windows остаётся отдельным обязательным уровнем. По уведомлению аккаунта исчерпаны 2000/2000 включённых минут; сброс ожидается 01.12.2026. При восстановлении квоты выполнить свежие Windows UNIT/WIN/REIMPORT и исправить реальные ошибки. Настройки биллинга не менялись; не утверждать, что квота уже восстановилась, без проверки.
3. Рассмотреть сокращение избыточных hosted прогонов без ослабления критериев приёмки. Вторая Windows VM только если останется узким местом и владелец отдельно согласует ресурсы/лицензирование. Сейчас её не устанавливаем; runner на основной Windows с личными данными не используем.
4. Каждый новый результат привязан к конкретной ревизии и run/job ID. Сохранять отдельные статусы Linux UNIT, Windows UNIT, WIN, REIMPORT, GUI, LIVE и в будущем Linux real-engine. Не подменять обязательный WIN Linux-результатами. Не менять upstream pins, правила безопасности, публичный контракт или deployment в рамках настройки CI.

См. [roadmap](AUTONOMOUS_ROADMAP_330.md), [оперативное состояние](../DEVELOPMENT_STATE.md), [правила](../AGENTS.md).

## Real Linux engine (#33)
Separate workflow `engine-linux.yml` now runs the pinned engine on the dedicated integration-only runner. First and second complete Linux headless successes: 9cf161b/run 45834818225, beb2012/run 45835824542; positive current-tree mastery/Bloodline, independent reimport, baseline and item/flask measurements. See [LINUX_HEADLESS.md](LINUX_HEADLESS.md) and state for exact evidence. This does not waive Windows/GUI/LIVE. No extra VM or privilege required.

## Hosted CI migration — prepared, not accepted

The candidate switches both Linux jobs to standard ubuntu-24.04 and retains windows-latest. All four job names and test steps remain; engine workflows run on pull requests without path filters, main pushes and workflow_dispatch. All checkouts disable credential persistence; jobs have contents:read, no secrets or pull_request_target. The temporary private audit workflow is removed from this candidate, but historical workflows remain in earlier refs: unregister every self-hosted runner before any public switch. Complete the separate private audit first. The new hosted environment and Windows checks remain unverified until fresh runs; no acceptance or settings changes implied. See docs/PUBLICATION_READINESS.md.
