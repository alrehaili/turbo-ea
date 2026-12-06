# Сервер Linux (без Docker)

Turbo EA не требует Docker. Бэкенд — это приложение на Python, фронтенд — набор статических файлов, и оба работают непосредственно на сервере Linux рядом с PostgreSQL и nginx. На этой странице пошагово устанавливается такой стек на одном сервере; за непрерывной работой бэкенда следит systemd.

Выберите этот путь, если контейнеры на сервере запрещены или нежелательны. Там, где Docker доступен, [Docker Compose](../getting-started/setup.md) быстрее устанавливать и обновлять, потому что образы поставляются уже собранными и проверенными.

Три файла конфигурации, которые использует эта страница, находятся в каталоге [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) репозитория и готовы к копированию:

| Файл | Устанавливается как | Назначение |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | Настройки бэкенда |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | Запускает бэкенд как службу |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS, заголовки безопасности, приложение и редактор диаграмм |

## Как всё устроено

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

Из сети доступен только nginx. Бэкенд слушает `127.0.0.1`, а PostgreSQL — `localhost`.

**Это производственная установка, а не среда разработки.** Среда разработки из [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) запускает `uvicorn --reload` и сервер разработки Vite (`npm run dev`), которые отдают несобранный исходный код и рассчитаны на одного человека, правящего код. Здесь фронтенд один раз собирается в статические файлы, которые отдаёт nginx, бэкенд работает как служба без `--reload`, а nginx добавляет HTTPS, заголовки безопасности и редактор диаграмм.

## Требования

| Компонент | Версия | Примечания |
|---|---|---|
| Linux | Ubuntu 24.04 LTS или Debian 12 | Приведённые ниже команды используют `apt`. Системы семейства RHEL работают так же, с `dnf` и собственными названиями пакетов. |
| ЦП, память, диск | 2 vCPU, 4 ГБ ОЗУ, 20 ГБ диска | Достаточно для начала. Одна только сборка фронтенда требует около 4 ГБ памяти. |
| PostgreSQL | 18 | Версия, которую проект тестирует и поставляет. |
| Python | 3.11 или новее | Рекомендуется 3.12 (по умолчанию в Ubuntu 24.04). |
| Node.js | 24, с npm 11 | Нужен только для **сборки** фронтенда; см. [Сборка на другой машине](#building-on-another-machine). |
| nginx | 1.22 или новее | Достаточно пакета из дистрибутива. |
| git | любая | Загружает код и редактор DrawIO. |
| Сертификат TLS | — | От удостоверяющего центра вашей организации или Let's Encrypt, если сервер доступен из интернета. |

Каждая команда на этой странице выполняется пользователем с правами `sudo`.

## 1. Установка системных пакетов

```bash
sudo apt update
sudo apt install -y git nginx python3 python3-venv python3-dev build-essential \
    curl ca-certificates rsync

# PostgreSQL 18, from the PostgreSQL project's own repository
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-18

# Node.js 24 (only needed to build the frontend)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node --version   # v24.x
npm --version    # 11.x
```

В Debian 12 системный Python — 3.11, и он поддерживается.

## 2. Создание служебной учётной записи и загрузка кода

Бэкенд работает под собственной непривилегированной учётной записью `turboea`, которой принадлежит код и ничего больше.

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

Эти команды работают и тогда, когда учётная запись `turboea` уже существует, например после предыдущей попытки: они переносят её домашний каталог в `/opt/turbo-ea`, а `install -d` делает этот каталог принадлежащим `turboea`, даже если его первым создал root. Каждая команда на этой странице, выполняемая от имени `turboea`, использует `-H`, чтобы git, pip и npm хранили свои кэши в этом домашнем каталоге.

Чтобы установить конкретный выпуск, а не последний код, переключитесь на его тег:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git checkout vX.Y.Z
```

Дальше на этой странице предполагается, что код находится в `/opt/turbo-ea/src`. Если вы выберете другое место, измените пути в `turbo-ea-backend.service` соответственно.

!!! tip "Нет доступа к интернету на сервере"
    Клонируйте репозиторий на машине с доступом, скопируйте папку в `/opt/turbo-ea/src`, затем выполните `sudo chown -R turboea:turboea /opt/turbo-ea/src`. Шаги 4 и 6 тоже загружают пакеты; см. [Сборка на другой машине](#building-on-another-machine).

## 3. Создание базы данных

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

Не создавайте таблицы: бэкенд создаёт всю схему при первом запуске. `pgcrypto` используется некоторыми обновлениями схемы. Создание расширения здесь, от имени суперпользователя PostgreSQL, означает, что эти обновления никогда не зависят от прав учётной записи приложения.

Конфигурация PostgreSQL по умолчанию в Ubuntu и Debian уже принимает подключения по паролю с `localhost`, а именно так подключается бэкенд.

## 4. Установка бэкенда

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

Папка `data` хранит вложения, установленные расширения и пакеты переноса рабочего пространства. Это единственная папка, в которую пишет бэкенд, и её нужно резервировать вместе с базой данных.

## 5. Настройка и запуск бэкенда

Установите файл настроек, доступный для чтения только root и группе `turboea`:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

Задайте как минимум эти значения:

| Настройка | Значение |
|---|---|
| `SECRET_KEY` | Только что сгенерированное значение. Пока остаётся значение-заглушка, бэкенд отказывается запускаться. |
| `ALLOWED_ORIGINS` | Адрес, который пользователи вводят в браузере, например `https://ea.example.org`. Без косой черты в конце. |
| `POSTGRES_PASSWORD` | Пароль, выбранный на шаге 3. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | Адрес электронной почты первого администратора. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | Его первый пароль: не менее 10 символов, с заглавной буквой и цифрой. |

!!! warning "Храните копию `SECRET_KEY` вместе с резервными копиями"
    Ключ шифрует хранимые секреты, такие как клиентские секреты SSO и пароли SMTP. База данных, восстановленная на сервере с другим ключом, не сможет их прочитать.

!!! danger "`RESET_DB=true` удаляет все данные"
    Оставьте `RESET_DB` и все настройки `SEED_*` равными `false`. При `RESET_DB=true` следующий запуск удалит все таблицы.

Затем установите и запустите службу:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

Первый запуск создаёт схему, что занимает некоторое время. Когда `/api/health` отвечает, бэкенд готов.

!!! note "Ровно один процесс бэкенда"
    Не добавляйте `--workers` и не запускайте вторую копию. Поток обновлений в реальном времени, ограничитель частоты входов и кэш разрешений живут в памяти процесса, а запланированные задания (очистка по сроку хранения, снимки KPI, повторяющиеся задачи) выполняются внутри него. Второй процесс разделил бы первые три и выполнял бы каждое задание дважды.

## 6. Сборка фронтенда и установка редактора диаграмм

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

Редактор диаграмм — это DrawIO, который отдаётся с того же сервера. `scripts/e2e/install-drawio.sh` загружает ровно ту версию, которую использует образ Docker, и применяет к ней те же изменения. Запустите его от имени `turboea`, затем скопируйте результат на место:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. Настройка nginx и HTTPS

Разместите сертификат (вместе с цепочкой промежуточных) и закрытый ключ:

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

Установите сайт, заменив `ea.example.org` на имя сервера:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Файл сайта воспроизводит то, что отдают образы Docker: те же заголовки безопасности и ту же Content-Security-Policy, лимит загрузки 21 МБ (2 ГБ для импорта рабочего пространства), настройки, удерживающие открытым поток обновлений в реальном времени, и правила кэширования для приложения и редактора. Комментарии в файле объясняют каждую часть.

!!! warning "Редактирование сайта nginx"
    В nginx директива `add_header` внутри `location` заменяет все заголовки, унаследованные от блока server. Поэтому каждый location в файле повторяет полный набор заголовков безопасности. Добавляемый вами location должен делать то же самое, иначе его ответы уйдут вообще без заголовков безопасности.

Если перед этим сервером стоит балансировщик нагрузки или другой обратный прокси, раскомментируйте строки `set_real_ip_from` в файле сайта и укажите адрес прокси. Иначе журнал аудита и ограничение частоты входов будут видеть адрес прокси для каждого пользователя.

Разрешите в брандмауэре только веб-трафик и SSH:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. Первый вход

1. Откройте `https://ea.your-company.org` и войдите под начальным администратором.
2. Смените свой пароль: откройте **Администрирование → Пользователи и роли**, нажмите значок редактирования в своей строке и введите новый пароль в поле **Пароль**.
3. Удалите строку `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` из `/etc/turbo-ea/turbo-ea.env`, затем выполните `sudo systemctl restart turbo-ea-backend`. Начальная настройка срабатывает, только пока нет ни одного администратора, но пароль не должен оставаться на диске.
4. Создайте остальные учётные записи в разделе **Администрирование → Пользователи и роли** (см. [Пользователи и роли](users.md)) или подключите единый вход (см. [Аутентификация и SSO](sso.md)).
5. Чтобы отправлять уведомления по электронной почте и ссылки для сброса пароля, настройте почту в разделе **Администрирование → Настройки** (см. [Общие настройки](settings.md#email)).

## 9. Проверка установки

| Проверка | Что подтверждает |
|---|---|
| Создать карточку, перезагрузить страницу, снова открыть карточку. | Бэкенд и база данных работают. |
| Открыть карточку в двух вкладках браузера, изменить её в одной и посмотреть, как обновится другая. | Поток обновлений в реальном времени проходит через nginx. |
| Создать диаграмму, добавить фигуру и сохранить. | Редактор диаграмм отдаётся правильно. |
| Загрузить вложение в карточку, затем скачать его. | Папка `data` доступна для записи. |
| Выполнить `curl -sI https://ea.your-company.org/` и найти `content-security-policy` в выводе. | Заголовки безопасности отправляются. |

## Серверы без доступа к интернету { #offline }

Turbo EA работает без каких-либо исходящих соединений. Несколько необязательных функций пытаются выйти в интернет; каждая из них либо отключена, либо просто сообщает, что находится вне сети:

- **Уведомления об обновлениях** ежедневно проверяют наличие нового выпуска. Отключите их в разделе [Администрирование → Настройки → Уведомления об обновлениях](settings.md#update-notifications).
- **Вкладка «Магазин расширений»** показывает подсказку вместо каталога. Расширения устанавливаются из файлов; см. [Магазин расширений](extensions.md).
- **Предложения описаний с помощью ИИ** требуют конечной точки модели в вашей сети; в противном случае оставьте `AI_AUTO_CONFIGURE=false`. См. [Возможности ИИ](ai.md).
- **Веб-шрифты** загружаются браузером из Google Fonts, а не сервером. Без доступа браузер использует собственные шрифты.

### Сборка на другой машине { #building-on-another-machine }

При установке загружаются пакеты Python (шаг 4), пакеты npm и DrawIO (шаг 6). Если сервер не может обратиться к этим источникам, выполните загрузки на подключённой к сети машине Linux с тем же выпуском дистрибутива и той же архитектурой ЦП и скопируйте результаты:

- **Бэкенд:** выполните шаг 4 на подключённой машине по тому же пути (`/opt/turbo-ea/src/backend`), затем скопируйте `.venv`. Виртуальное окружение работает только по тому пути, где оно было создано.
- **Фронтенд:** выполните `npm ci` и `npm run build`, затем скопируйте `frontend/dist/` в `/var/www/turbo-ea/html/` на сервере. После этого серверу не нужен Node.js.
- **Редактор диаграмм:** запустите `install-drawio.sh` и скопируйте полученную папку в `/var/www/turbo-ea/drawio/`.

## Резервное копирование

Резервируйте две вещи и храните вместе с ними `SECRET_KEY`:

1. **Базу данных.**
2. **Папку `data`** (`/opt/turbo-ea/src/backend/data`): вложения, установленные расширения и пакеты переноса, которых нет в базе данных.

Ночное задание с хранением 14 дней:

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

Копируйте резервные копии и на другую машину: копия на том же диске не переживёт диск.

Проверьте восстановление до того, как появятся реальные данные, и периодически после этого:

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

Чтобы восстановить по-настоящему: остановите бэкенд, удалите и заново создайте базу данных `turboea`, как на шаге 3, восстановите в неё дамп командой `pg_restore -d turboea`, распакуйте архив `data` обратно в `/opt/turbo-ea/src/backend/` и запустите бэкенд. Подробнее о восстановлении — в разделе [Эксплуатация и обновления](operations.md#rollback-and-recovery).

## Обновление

Сначала прочитайте журнал изменений для каждой версии между установленной и целевой. Затем:

```bash
# 1. Back up
sudo -u postgres pg_dump -Fc turboea > /var/backups/turbo-ea/before-upgrade.dump
sudo tar -czf /var/backups/turbo-ea/data-before-upgrade.tar.gz -C /opt/turbo-ea/src/backend data

# 2. Fetch the new version
cd /opt/turbo-ea/src
sudo -u turboea -H git fetch --tags
sudo -u turboea -H git checkout vX.Y.Z

# 3. Backend: install, restart, watch the schema upgrade
cd backend
sudo -u turboea -H .venv/bin/pip install .
sudo systemctl restart turbo-ea-backend
sudo journalctl -u turbo-ea-backend -f

# 4. Frontend and editor: rebuild and copy
cd ../frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
cd ..
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

Бэкенд применяет обновления схемы при запуске, до обработки запросов; см. [Как работают обновления](operations.md#how-upgrades-work-alembic-migrations).

!!! warning "Откатывайтесь с помощью резервной копии, а не старого кода"
    Старый код ни в коем случае нельзя запускать на базе данных, которую уже обновил более новый код. Чтобы вернуться назад, восстановите `before-upgrade.dump` и архив данных, затем переключитесь на предыдущий тег и повторите шаги 3 и 4.

## Устранение неполадок

| Симптом | Где смотреть |
|---|---|
| Бэкенд не запускается | `sudo journalctl -u turbo-ea-backend -n 100`. Последние строки называют проблему: чаще всего это пароль базы данных, заглушка `SECRET_KEY` или правила пароля начальной настройки. |
| `502 Bad Gateway` | Бэкенд не запущен: `systemctl status turbo-ea-backend`. |
| После входа происходит возврат на страницу входа | `ALLOWED_ORIGINS` должен точно совпадать с адресом в браузере, включая `https://` и порт, если он есть. |
| Редактор диаграмм остаётся пустым | Отсутствует `/var/www/turbo-ea/drawio/index.html`: повторите часть шага 6, относящуюся к DrawIO. |
| Изменения других пользователей появляются только после перезагрузки | Location `/api/` должен сохранять `proxy_buffering off`. |
| Загрузка завершается ошибкой `413` | Файл превышает лимит вложений в 20 МБ. |
| `npm ci` отклоняет файл блокировки | Версия npm ниже 11. Установите Node.js 24, в комплекте с которым идёт npm 11. |
| Сборка фронтенда останавливается с ошибкой нехватки памяти | Сохраните `NODE_OPTIONS=--max-old-space-size=4096` и убедитесь, что на машине есть 4 ГБ свободной памяти. |

## Что не рассматривается на этой странице

- **Сервер MCP**, который позволяет ИИ-ассистентам работать с данными Turbo EA, — это отдельная служба в `mcp-server/`. Он необязателен; см. [Интеграция MCP](mcp.md).
- **Публикация диаграмм на других веб-сайтах** требует дополнительных location nginx (`/embed/`, `/drawio-embed/`) с собственными правилами встраивания. Файл сайта ограничивает встраивание самим сервером.
- **Несколько серверов или высокая доступность.** Бэкенд по замыслу работает как один процесс; для резервирования полагайтесь на репликацию PostgreSQL и восстанавливаемые резервные копии, а не на большее число копий бэкенда.
