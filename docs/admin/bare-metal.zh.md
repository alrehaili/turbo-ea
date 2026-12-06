# Linux 服务器（不使用 Docker）

Turbo EA 并不依赖 Docker。后端是一个 Python 应用，前端是一组静态文件，两者都可以直接运行在 Linux 服务器上，与 PostgreSQL 和 nginx 并列。本页在一台服务器上逐步安装这套组件，并由 systemd 保持后端持续运行。

当服务器上不允许或不希望使用容器时，请选择这种方式。如果可以使用 Docker，[Docker Compose](../getting-started/setup.md) 的安装和升级都更快，因为镜像是预先构建并经过验证的。

本页用到的三个配置文件位于仓库的 [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) 中，可直接复制：

| 文件 | 安装为 | 用途 |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | 后端的设置 |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | 将后端作为服务运行 |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS、安全响应头、应用和图表编辑器 |

## 各部分如何协同工作

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

只有 nginx 可从网络访问。后端监听 `127.0.0.1`，PostgreSQL 监听 `localhost`。

**这是生产环境安装，而不是开发环境设置。** [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) 中的开发环境会运行 `uvicorn --reload` 和 Vite 开发服务器（`npm run dev`），它们提供未构建的源代码，面向正在编辑代码的个人。这里的前端只构建一次，生成由 nginx 提供的静态文件；后端作为服务运行且不带 `--reload`；nginx 负责添加 HTTPS、安全响应头和图表编辑器。

## 要求

| 组件 | 版本 | 说明 |
|---|---|---|
| Linux | Ubuntu 24.04 LTS 或 Debian 12 | 下面的命令使用 `apt`。RHEL 系列系统的做法相同，使用 `dnf` 和各自的软件包名称。 |
| CPU、内存、磁盘 | 2 vCPU、4 GB 内存、20 GB 磁盘 | 足够起步。仅前端构建就需要约 4 GB 内存。 |
| PostgreSQL | 18 | 项目测试并随附的版本。 |
| Python | 3.11 或更高 | 推荐 3.12（Ubuntu 24.04 的默认版本）。 |
| Node.js | 24，附带 npm 11 | 仅用于**构建**前端；参见[在另一台机器上构建](#building-on-another-machine)。 |
| nginx | 1.22 或更高 | 发行版自带的软件包即可。 |
| git | 任意版本 | 用于获取代码和 DrawIO 编辑器。 |
| TLS 证书 | — | 来自贵组织的证书颁发机构；如果服务器可从互联网访问，也可使用 Let's Encrypt。 |

本页的每条命令都由具有 `sudo` 权限的用户运行。

## 1. 安装系统软件包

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

在 Debian 12 上，系统自带的 Python 为 3.11，受支持。

## 2. 创建服务账户并获取代码

后端以专用的非特权账户 `turboea` 运行，该账户只拥有代码，别无其他。

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

如果 `turboea` 账户已经存在（例如来自之前的一次尝试），这些命令同样有效：它们会把该账户的主目录改为 `/opt/turbo-ea`，而 `install -d` 会让该目录归 `turboea` 所有，即使它最初由 root 创建。本页中所有以 `turboea` 身份运行的命令都使用 `-H`，让 git、pip 和 npm 把缓存保存在该主目录中。

若要安装特定版本而不是最新代码，请检出其标签：

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git checkout vX.Y.Z
```

本页其余部分假定代码位于 `/opt/turbo-ea/src`。如果选择其他位置，请相应修改 `turbo-ea-backend.service` 中的路径。

!!! tip "服务器无法访问互联网"
    在可以联网的机器上克隆仓库，将文件夹复制到 `/opt/turbo-ea/src`，然后运行 `sudo chown -R turboea:turboea /opt/turbo-ea/src`。第 4 步和第 6 步也会下载软件包；参见[在另一台机器上构建](#building-on-another-machine)。

## 3. 创建数据库

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

不要创建任何表：后端首次启动时会创建完整的架构。部分架构升级会用到 `pgcrypto`。在此以 PostgreSQL 超级用户身份创建它，可确保这些升级永远不依赖应用账户的权限。

Ubuntu 和 Debian 上 PostgreSQL 的默认配置已经接受来自 `localhost` 的密码连接，后端正是使用这种方式。

## 4. 安装后端

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

`data` 文件夹保存文件附件、已安装的扩展和工作区传输包。它是后端唯一会写入的文件夹，必须与数据库一起备份。

## 5. 配置并启动后端

安装设置文件，仅 root 和 `turboea` 组可读：

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

至少设置以下值：

| 设置 | 值 |
|---|---|
| `SECRET_KEY` | 刚刚生成的值。只要占位符仍在，后端就拒绝启动。 |
| `ALLOWED_ORIGINS` | 用户在浏览器中输入的地址，例如 `https://ea.example.org`。末尾不带斜杠。 |
| `POSTGRES_PASSWORD` | 第 3 步中选择的密码。 |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | 第一位管理员的电子邮件地址。 |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | 其初始密码：至少 10 个字符，包含一个大写字母和一个数字。 |

!!! warning "请将 `SECRET_KEY` 的副本与备份一起保存"
    该密钥用于加密已存储的机密，例如 SSO 客户端密钥和 SMTP 密码。将数据库恢复到使用不同密钥的服务器上后，将无法读回这些内容。

!!! danger "`RESET_DB=true` 会删除所有数据"
    请将 `RESET_DB` 和所有 `SEED_*` 设置保持为 `false`。设置 `RESET_DB=true` 后，下次启动会删除所有表。

然后安装并启动服务：

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

首次启动会创建架构，需要一些时间。当 `/api/health` 有响应时，后端就绪。

!!! note "必须只有一个后端进程"
    不要添加 `--workers`，也不要运行第二个副本。实时更新流、登录速率限制器和权限缓存都存放在进程的内存中，计划任务（保留清理、KPI 快照、周期性任务）也在其中运行。第二个进程会将前三者拆开，并使每个任务运行两次。

## 6. 构建前端并安装图表编辑器

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

图表编辑器是 DrawIO，由同一台服务器提供。`scripts/e2e/install-drawio.sh` 会下载 Docker 镜像所用的确切版本，并对其应用相同的修改。以 `turboea` 身份运行它，然后将结果复制到位：

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. 配置 nginx 和 HTTPS

放置证书（含中间证书链）和私钥：

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

安装站点配置，并将 `ea.example.org` 替换为服务器的名称：

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

该站点文件复现了 Docker 镜像所提供的内容：相同的安全响应头和 Content-Security-Policy、21 MB 的上传限制（工作区导入为 2 GB）、保持实时更新流连接打开的设置，以及应用和编辑器的缓存规则。文件中的注释解释了每个部分。

!!! warning "编辑 nginx 站点配置"
    在 nginx 中，`location` 内的 `add_header` 会替换从 server 块继承的所有响应头。因此文件中的每个 location 都重复了完整的安全响应头。你添加的 location 也必须这样做，否则其响应将不带任何安全响应头。

如果此服务器前面有负载均衡器或其他反向代理，请取消站点文件中 `set_real_ip_from` 行的注释，并填入代理的地址。否则审计日志和登录速率限制看到的每个用户都是代理的地址。

防火墙只允许 Web 流量和 SSH：

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. 首次登录

1. 打开 `https://ea.your-company.org`，使用引导管理员登录。
2. 修改您的密码：打开 **管理 → 用户与角色**，点击您自己那一行的编辑图标，在 **密码** 字段中输入新密码。
3. 从 `/etc/turbo-ea/turbo-ea.env` 中删除 `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` 这一行，然后运行 `sudo systemctl restart turbo-ea-backend`。引导只在尚不存在管理员时生效，但密码不应继续保留在磁盘上。
4. 在**管理 → 用户与角色**下创建其他账户（参见[用户与角色](users.md)），或接入单点登录（参见[认证与 SSO](sso.md)）。
5. 若要发送通知邮件和密码重置链接，请在**管理 → 设置**下配置电子邮件（参见[常规设置](settings.md#email)）。

## 9. 检查安装

| 检查 | 证明 |
|---|---|
| 创建一张卡片，重新加载页面，再次打开该卡片。 | 后端和数据库工作正常。 |
| 在两个浏览器标签页中打开该卡片，在其中一个中修改，观察另一个更新。 | 实时更新流可穿过 nginx。 |
| 创建一个图表，添加一个形状并保存。 | 图表编辑器被正确提供。 |
| 向卡片上传一个附件，然后下载。 | `data` 文件夹可写。 |
| 运行 `curl -sI https://ea.your-company.org/`，在输出中查找 `content-security-policy`。 | 安全响应头已发送。 |

## 无法访问互联网的服务器 { #offline }

Turbo EA 无需任何出站连接即可工作。少数可选功能会尝试访问互联网，它们要么被关闭，要么只是提示处于离线状态：

- **更新通知**每天检查是否有新版本。可在[管理 → 设置 → 更新通知](settings.md#update-notifications)中关闭。
- **扩展商店标签页**会显示提示而不是目录。扩展可通过文件安装；参见[扩展商店](extensions.md)。
- **AI 描述建议**需要你网络内的模型端点；否则请保持 `AI_AUTO_CONFIGURE=false`。参见 [AI 功能](ai.md)。
- **网络字体**由浏览器而非服务器从 Google Fonts 加载。无法访问时，浏览器会回退到自带字体。

### 在另一台机器上构建 { #building-on-another-machine }

安装过程会下载 Python 包（第 4 步）、npm 包和 DrawIO（第 6 步）。当服务器无法访问这些来源时，请在一台已联网、发行版版本和 CPU 架构相同的 Linux 机器上完成下载，再将结果复制过去：

- **后端：**在联网机器上以相同路径（`/opt/turbo-ea/src/backend`）执行第 4 步，然后复制 `.venv`。虚拟环境只能在其创建时的路径下工作。
- **前端：**运行 `npm ci` 和 `npm run build`，然后将 `frontend/dist/` 复制到服务器上的 `/var/www/turbo-ea/html/`。此后服务器无需 Node.js。
- **图表编辑器：**运行 `install-drawio.sh`，并将生成的文件夹复制到 `/var/www/turbo-ea/drawio/`。

## 备份

备份两样东西，并将 `SECRET_KEY` 与它们一起保存：

1. **数据库。**
2. **`data` 文件夹**（`/opt/turbo-ea/src/backend/data`）：不在数据库中的附件、已安装的扩展和传输包。

每晚运行一次的任务，保留 14 天：

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

还应将备份复制到另一台机器；位于同一磁盘上的备份无法在磁盘损坏后幸存。

在录入真实数据之前先测试一次恢复，此后也要定期测试：

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

要真正恢复：停止后端，按第 3 步删除并重新创建 `turboea` 数据库，使用 `pg_restore -d turboea` 将转储恢复到其中，将 `data` 归档解压回 `/opt/turbo-ea/src/backend/`，然后启动后端。有关恢复的更多内容，参见[运维与升级](operations.md#rollback-and-recovery)。

## 升级

先阅读已安装版本与目标版本之间每个版本的变更日志。然后：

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

后端在启动时、开始处理请求之前应用架构升级；参见[升级的工作方式](operations.md#how-upgrades-work-alembic-migrations)。

!!! warning "请用备份回滚，而不是用旧代码"
    旧代码绝不能运行在已被新代码升级过的数据库上。要回退，请恢复 `before-upgrade.dump` 和数据归档，然后检出之前的标签并重复第 3 步和第 4 步。

## 故障排查

| 症状 | 查看位置 |
|---|---|
| 后端无法启动 | `sudo journalctl -u turbo-ea-backend -n 100`。最后几行会指出问题：通常是数据库密码、`SECRET_KEY` 占位符或引导密码规则。 |
| `502 Bad Gateway` | 后端未运行：`systemctl status turbo-ea-backend`。 |
| 登录后又回到登录页 | `ALLOWED_ORIGINS` 必须与浏览器地址完全一致，包括 `https://` 和任何端口。 |
| 图表编辑器保持空白 | 缺少 `/var/www/turbo-ea/drawio/index.html`：重复第 6 步中的 DrawIO 部分。 |
| 其他用户的更改要重新加载后才出现 | `/api/` location 必须保留 `proxy_buffering off`。 |
| 上传失败并返回 `413` | 文件超过了 20 MB 的附件限制。 |
| `npm ci` 拒绝锁定文件 | npm 版本低于 11。请安装自带 npm 11 的 Node.js 24。 |
| 前端构建因内存不足而停止 | 保留 `NODE_OPTIONS=--max-old-space-size=4096`，并确保机器有 4 GB 可用内存。 |

## 本页未涵盖的内容

- **MCP 服务器**让 AI 助手可以使用 Turbo EA 数据，它是位于 `mcp-server/` 的独立服务，属于可选组件；参见 [MCP 集成](mcp.md)。
- **将图表发布到其他网站**需要额外的 nginx location（`/embed/`、`/drawio-embed/`），并带有各自的嵌入规则。站点文件将嵌入范围限制在服务器自身。
- **多台服务器或高可用。**后端按设计以单个进程运行；如需冗余，请依靠 PostgreSQL 复制和可恢复的备份，而不是更多的后端副本。
