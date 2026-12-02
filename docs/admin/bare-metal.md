# Linux Server (without Docker)

Turbo EA does not need Docker. The backend is a Python application, the frontend is a set of static files, and both run directly on a Linux server next to PostgreSQL and nginx. This page installs that stack on one server, step by step, with systemd keeping the backend running.

Choose this path when containers are not allowed or not wanted on the server. Where Docker is available, [Docker Compose](../getting-started/setup.md) is quicker to install and to upgrade, because the images arrive already built and checked.

The three configuration files this page uses are in [`deploy/bare-metal/`](https://github.com/alrehaili/turbo-ea/tree/main/deploy/bare-metal) in the repository, ready to copy:

| File | Installed as | Purpose |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | The backend's settings |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | Runs the backend as a service |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS, security headers, the app and the diagram editor |

## How it fits together

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

Only nginx is reachable from the network. The backend listens on `127.0.0.1` and PostgreSQL on `localhost`.

**This is a production install, not the development setup.** The developer setup in [CONTRIBUTING](https://github.com/alrehaili/turbo-ea/blob/main/CONTRIBUTING.md) runs `uvicorn --reload` and the Vite dev server (`npm run dev`), which serve unbuilt source and are meant for one person editing code. Here, the frontend is built once into static files that nginx serves, the backend runs as a service without `--reload`, and nginx adds HTTPS, the security headers and the diagram editor.

## Requirements

| Component | Version | Notes |
|---|---|---|
| Linux | Ubuntu 24.04 LTS or Debian 12 | The commands below use `apt`. RHEL-family systems work the same way with `dnf` and their own package names. |
| CPU, memory, disk | 2 vCPU, 4 GB RAM, 20 GB disk | Enough to start. The frontend build alone needs about 4 GB of memory. |
| PostgreSQL | 18 | The version the project tests and ships with. |
| Python | 3.11 or later | 3.12 recommended (Ubuntu 24.04's default). |
| Node.js | 24, with npm 11 | Only to **build** the frontend; see [Building elsewhere](#building-on-another-machine). |
| nginx | 1.22 or later | The distribution's own package is enough. |
| git | any | Fetches the code and the DrawIO editor. |
| TLS certificate | — | From your organisation's certificate authority, or Let's Encrypt if the server is reachable from the internet. |

Every command on this page runs as a user with `sudo`.

## 1. Install the system packages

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

On Debian 12, the system Python is 3.11, which is supported.

## 2. Create the service account and fetch the code

The backend runs as its own unprivileged account, `turboea`, which owns the code and nothing else.

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/alrehaili/turbo-ea.git /opt/turbo-ea/src
```

These commands also work when a `turboea` account already exists, for example from an earlier attempt: they move its home folder to `/opt/turbo-ea`, and `install -d` makes that folder belong to `turboea` even if root created it first. Every command on this page that runs as `turboea` uses `-H`, so git, pip and npm keep their caches in that home folder.

This installs the latest code on the `main` branch, which is what each release is cut from. The version is in the `VERSION` file at the top of the clone:

```bash
cat /opt/turbo-ea/src/VERSION
```

The rest of this page assumes the code is in `/opt/turbo-ea/src`. If you choose another location, change the paths in `turbo-ea-backend.service` to match.

!!! tip "No internet access on the server"
    Clone the repository on a machine that has access, copy the folder to `/opt/turbo-ea/src`, then run `sudo chown -R turboea:turboea /opt/turbo-ea/src`. Steps 4 and 6 also download packages; see [Building on another machine](#building-on-another-machine).

## 3. Create the database

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

Do not create any tables: the backend creates the whole schema the first time it starts. `pgcrypto` is used by some schema upgrades. Creating it here, as the PostgreSQL superuser, means those upgrades never depend on the application account's privileges.

PostgreSQL's default configuration on Ubuntu and Debian already accepts password connections from `localhost`, which is what the backend uses.

## 4. Install the backend

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

The `data` folder holds file attachments, installed extensions and workspace-transfer bundles. It is the only folder the backend writes to, and it must be backed up with the database.

## 5. Configure and start the backend

Install the settings file, readable by root and the `turboea` group only:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

Set at least these values:

| Setting | Value |
|---|---|
| `SECRET_KEY` | The value just generated. The backend refuses to start while the placeholder is still there. |
| `ALLOWED_ORIGINS` | The address users type into the browser, for example `https://ea.example.org`. No trailing slash. |
| `POSTGRES_PASSWORD` | The password chosen in step 3. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | The first administrator's email address. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | Their first password: at least 10 characters, with an uppercase letter and a digit. |

!!! warning "Keep a copy of `SECRET_KEY` with your backups"
    The key encrypts stored secrets such as SSO client secrets and SMTP passwords. A database restored on a server with a different key cannot read them back.

!!! danger "`RESET_DB=true` deletes all data"
    Leave `RESET_DB` and every `SEED_*` setting at `false`. With `RESET_DB=true`, the next start drops every table.

Then install and start the service:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

The first start creates the schema, which takes a little while. When `/api/health` answers, the backend is ready.

!!! note "Exactly one backend process"
    Do not add `--workers` and do not run a second copy. The live-update stream, the sign-in rate limiter and the permission cache live in the process's memory, and the scheduled jobs (retention clean-up, KPI snapshots, recurring tasks) run inside it. A second process would split the first three and run every job twice.

## 6. Build the frontend and install the diagram editor

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

The diagram editor is DrawIO, served from the same server. `scripts/e2e/install-drawio.sh` downloads the exact version the Docker image uses and applies the same changes to it. Run it as `turboea`, then copy the result into place:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. Configure nginx and HTTPS

Place the certificate (with its intermediate chain) and the private key:

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

Install the site, replacing `ea.example.org` with the server's name:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

The site file reproduces what the Docker images serve: the same security headers and Content-Security-Policy, the 21 MB upload limit (2 GB for workspace imports), the settings that keep the live-update stream open, and the caching rules for the app and the editor. Comments in the file explain each part.

!!! warning "Editing the nginx site"
    In nginx, an `add_header` inside a `location` replaces every header inherited from the server block. That is why each location in the file repeats the full set of security headers. A location you add must do the same, or its responses leave with no security headers at all.

If a load balancer or another reverse proxy sits in front of this server, uncomment the `set_real_ip_from` lines in the site file and set the proxy's address. Otherwise the audit log and the sign-in rate limit see the proxy's address for every user.

Allow only web traffic and SSH through the firewall:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. First sign-in

1. Open `https://ea.your-company.org` and sign in with the bootstrap administrator.
2. Change your password: open **Admin → Users & Roles**, click the edit icon on your own row and enter a new password in the **Password** field.
3. Remove the `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` line from `/etc/turbo-ea/turbo-ea.env`, then run `sudo systemctl restart turbo-ea-backend`. The bootstrap only acts while no administrator exists, but the password should not stay on disk.
4. Create the other accounts under **Admin → Users & Roles** (see [Users & Roles](users.md)), or connect single sign-on (see [Authentication & SSO](sso.md)).
5. To send notification emails and password-reset links, configure email under **Admin → Settings** (see [General Settings](settings.md#email)).

## 9. Check the installation { #check-the-installation }

| Check | Proves |
|---|---|
| Create a card, reload the page, open the card again. | The backend and database work. |
| Open the card in two browser tabs, change it in one, and watch the other update. | The live-update stream passes through nginx. |
| Create a diagram, add a shape and save. | The diagram editor is served correctly. |
| Upload an attachment to a card, then download it. | The `data` folder is writable. |
| Run `curl -sI https://ea.your-company.org/` and look for `content-security-policy` in the output. | The security headers are sent. |

## Servers without internet access { #offline }

Turbo EA works without any outbound connection. A few optional features try to reach the internet, and each is switched off or simply reports that it is offline:

- **Update notifications** check daily for a newer release. Switch them off under [Admin → Settings → Update notifications](settings.md#update-notifications).
- **The Extension Store tab** shows a hint instead of the catalogue. Extensions install from files; see [Extension Store](extensions.md).
- **AI description suggestions** need a model endpoint on your network; leave `AI_AUTO_CONFIGURE=false` otherwise. See [AI Capabilities](ai.md).
- **Web fonts** are loaded from Google Fonts by the browser, not by the server. Without access, the browser falls back to its own fonts.

### Building on another machine { #building-on-another-machine }

The install downloads Python packages (step 4), npm packages and DrawIO (step 6). When the server cannot reach those sources, do the downloads on a connected Linux machine with the same distribution release and CPU architecture, and copy the results across:

- **Backend:** run step 4 on the connected machine in the same path (`/opt/turbo-ea/src/backend`), then copy `.venv` across. A virtual environment only works at the path it was created in.
- **Frontend:** run `npm ci` and `npm run build`, then copy `frontend/dist/` to `/var/www/turbo-ea/html/` on the server. The server then needs no Node.js.
- **Diagram editor:** run `install-drawio.sh` and copy the resulting folder to `/var/www/turbo-ea/drawio/`.

## Backups

Back up two things, and keep `SECRET_KEY` with them:

1. **The database.**
2. **The `data` folder** (`/opt/turbo-ea/src/backend/data`): attachments, installed extensions and transfer bundles that are not in the database.

A nightly job, keeping 14 days:

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

Copy the backups to another machine as well; a backup on the same disk does not survive the disk.

Test a restore before real data goes in, and periodically after that:

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

To restore for real: stop the backend, drop and recreate the `turboea` database as in step 3, restore the dump into it with `pg_restore -d turboea`, extract the `data` archive back into `/opt/turbo-ea/src/backend/`, and start the backend. More on recovery in [Operations & Upgrades](operations.md#rollback-and-recovery).

## Upgrading

An upgrade moves the clone to the latest code on `main`, rebuilds what depends on it, and restarts the backend, which upgrades the database by itself before it serves requests (see [How upgrades work](operations.md#how-upgrades-work-alembic-migrations)). The app is unavailable for a few minutes, so pick a quiet time.

### Before you start

See which version is installed, which one is available, and what changed in between:

```bash
cd /opt/turbo-ea/src
cat VERSION                                         # installed
sudo -u turboea -H git fetch origin
sudo -u turboea -H git show origin/main:VERSION     # available
sudo -u turboea -H git log --oneline HEAD..origin/main
sudo -u turboea -H git diff HEAD..origin/main -- CHANGELOG.md | less
```

If `git log` lists nothing, the installation is already up to date. Otherwise read the changelog entries for every version in between before going on.

### 1. Back up

```bash
D=$(date +%F-%H%M)
sudo -u postgres sh -c "pg_dump -Fc turboea > /var/backups/turbo-ea/before-upgrade-$D.dump"
sudo tar -czf /var/backups/turbo-ea/data-before-upgrade-$D.tar.gz -C /opt/turbo-ea/src/backend data
git -C /opt/turbo-ea/src rev-parse HEAD | sudo tee /var/backups/turbo-ea/commit-before-upgrade-$D
echo "$D"     # note this value: a rollback needs it
```

The last file records the exact code that was running, so a rollback can return to it.

### 2. Fetch the new code

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git pull --ff-only
cat VERSION
```

`git pull` refuses with `Not possible to fast-forward` when files in `/opt/turbo-ea/src` were edited by hand. Run `sudo -u turboea -H git status` to see which, and move those changes out of the clone before upgrading; configuration belongs in `/etc/turbo-ea/turbo-ea.env` and `/etc/nginx/`, not in the clone.

### 3. Update and restart the backend

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H .venv/bin/pip install .
sudo systemctl restart turbo-ea-backend
sudo journalctl -u turbo-ea-backend -f      # wait for "Application startup complete", then Ctrl+C
curl -s http://127.0.0.1:8000/api/health    # shows the new version
```

When the new version changes the database, the upgrade steps appear in the log before the app starts. On a large database they can take a few minutes.

### 4. Rebuild the frontend and the diagram editor

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/

cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

The DrawIO script downloads only when the project moved to a new DrawIO version; otherwise it reuses its cached copy.

### 5. Check

Reload the site with Ctrl+F5, confirm the version in the user menu, then repeat the checks from [step 9](#check-the-installation).

### Rolling back { #rolling-back }

!!! warning "Roll back with the backup, never with older code alone"
    Older code must never run against a database that newer code has already upgraded. Restore the database, the `data` folder and the code together.

With `D` set to the value noted in step 1:

```bash
D=YYYY-MM-DD-HHMM
sudo systemctl stop turbo-ea-backend

sudo -u postgres dropdb turboea
sudo -u postgres createdb -O turboea turboea
sudo -u postgres pg_restore -d turboea /var/backups/turbo-ea/before-upgrade-$D.dump
sudo rm -rf /opt/turbo-ea/src/backend/data
sudo tar -xzf /var/backups/turbo-ea/data-before-upgrade-$D.tar.gz -C /opt/turbo-ea/src/backend

cd /opt/turbo-ea/src
sudo -u turboea -H git checkout "$(cat /var/backups/turbo-ea/commit-before-upgrade-$D)"
cd backend && sudo -u turboea -H .venv/bin/pip install .
sudo systemctl start turbo-ea-backend
```

Then rebuild the frontend and the editor as in step 4. `git checkout` of a commit leaves the clone on that fixed commit; run `sudo -u turboea -H git checkout main` before the next upgrade so `git pull` works again.

## Troubleshooting

| Symptom | Where to look |
|---|---|
| The backend does not start | `sudo journalctl -u turbo-ea-backend -n 100`. The last lines name the problem: usually the database password, the `SECRET_KEY` placeholder, or the bootstrap password rules. |
| `/api/health` reports an older version than `/opt/turbo-ea/src/VERSION` | An earlier Turbo EA install still holds port 8000. `sudo ss -tlnp` names the process on `:8000`, and `systemctl list-units --type=service` lists the services; stop and disable the old one, then run `sudo systemctl restart turbo-ea-backend`. |
| `502 Bad Gateway` | The backend is not running: `systemctl status turbo-ea-backend`. |
| Signing in returns to the sign-in page | `ALLOWED_ORIGINS` must match the browser's address exactly, including `https://` and any port. |
| The diagram editor stays blank | `/var/www/turbo-ea/drawio/index.html` is missing: repeat the DrawIO part of step 6. |
| Other users' changes appear only after a reload | The `/api/` location must keep `proxy_buffering off`. |
| An upload fails with `413` | The file is above the 20 MB attachment limit. |
| `EACCES: permission denied, mkdir '/home/turboea'` from npm or pip, followed by `tsc: not found` | The `turboea` account's home folder is not `/opt/turbo-ea`, usually because the account existed before step 2. Run `sudo usermod --home /opt/turbo-ea turboea`, then repeat the command with `sudo -u turboea -H`. |
| `npm ci` refuses the lock file | npm is older than 11. Install Node.js 24, which ships npm 11. |
| The frontend build stops with an out-of-memory error | Keep `NODE_OPTIONS=--max-old-space-size=4096` and make sure the machine has 4 GB of free memory. |

## Not covered on this page

- **The MCP server**, which lets AI assistants work with Turbo EA data, is a separate service in `mcp-server/`. It is optional; see [MCP Integration](mcp.md).
- **Publishing diagrams to other websites** needs extra nginx locations (`/embed/`, `/drawio-embed/`) with their own framing rules. The site file keeps framing limited to the server itself.
- **Several servers or high availability.** The backend runs as one process by design; for redundancy, rely on PostgreSQL replication and restorable backups rather than more backend copies.
