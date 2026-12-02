# Installing Turbo EA on Linux without Docker

This guide installs Turbo EA directly on one Linux server, with no Docker. It
was written for **Ubuntu 24.04 LTS**; Debian 12 and RHEL-family systems work
the same way with their own package names.

The files next to this guide are ready to copy:

| File | Goes to |
| --- | --- |
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` — the backend's settings |
| `turbo-ea-backend.service` | `/etc/systemd/system/` — keeps the backend running |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` — the web server |

## How it fits together

```
Browser ──HTTPS──▶ nginx :443 ──┬─ /api/*     ──▶ backend (uvicorn) 127.0.0.1:8000 ──▶ PostgreSQL :5432
                                ├─ /drawio/*  ──▶ /var/www/turbo-ea/drawio   (diagram editor files)
                                └─ everything ──▶ /var/www/turbo-ea/html     (the built app)
```

Only nginx is reachable from the network. The backend listens on
`127.0.0.1` and PostgreSQL on `localhost`.

### Compared with running it on your Windows PC

On your PC you ran the development setup: `uvicorn --reload` and
`npm run dev` (the Vite dev server on port 5173). Production is different in
three ways:

- The frontend is **built once** (`npm run build`) into static files that
  nginx serves. The Vite dev server is never used on the server.
- The backend runs as a **system service** with one worker and no `--reload`,
  and reads its settings from `/etc/turbo-ea/turbo-ea.env`.
- **nginx** adds HTTPS, the security headers and the DrawIO editor, which the
  dev server did for you or skipped.

## What you need

| | Version | Why |
| --- | --- | --- |
| Server | 2 CPU, 4 GB RAM, 20 GB disk to start | |
| PostgreSQL | 18 | The version the app ships with and is tested on |
| Python | 3.12 (Ubuntu 24.04's own) | Backend |
| Node.js | 24 | Only to **build** the frontend |
| nginx | any current | Web server |
| git | any | To fetch the code and DrawIO |
| A TLS certificate | | From your organisation's CA, or Let's Encrypt if the server is public |

Node.js is needed only for the build. You can also build on another Linux
machine and copy `frontend/dist` over; then the server does not need Node.

---

## 1. Install the system packages

```bash
sudo apt update
sudo apt install -y git nginx python3 python3-venv python3-dev build-essential \
    libpq-dev curl ca-certificates

# PostgreSQL 18 from the PostgreSQL project's repository
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-18 postgresql-client-18

# Node.js 24 (build only)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # v24.x
```

## 2. Create the service user and fetch the code

```bash
sudo useradd --system --create-home --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
sudo -u turboea git clone https://github.com/alrehaili/turbo-ea.git /opt/turbo-ea/src
```

Everything below uses `/opt/turbo-ea/src`. If you clone somewhere else,
change the paths in `turbo-ea-backend.service` to match.

If the server cannot reach GitHub, clone on your PC, copy the folder across
(e.g. with `scp -r`), and `sudo chown -R turboea:turboea /opt/turbo-ea/src`.

## 3. Create the database

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'choose-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
-- Some schema upgrades use pgcrypto; creating it needs a superuser, so do it now.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

You do not create any tables. The backend creates the whole schema the first
time it starts.

## 4. Install the backend

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea python3 -m venv .venv
sudo -u turboea .venv/bin/pip install --upgrade pip
sudo -u turboea .venv/bin/pip install .
sudo -u turboea mkdir -p data
```

## 5. Configure the backend

```bash
sudo mkdir -p /etc/turbo-ea
sudo cp /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env
sudo chown root:turboea /etc/turbo-ea/turbo-ea.env
sudo chmod 640 /etc/turbo-ea/turbo-ea.env

# Generate the secret key and paste it into the file
python3 -c "import secrets; print(secrets.token_urlsafe(64))"
sudo nano /etc/turbo-ea/turbo-ea.env
```

Fill in at least:

- `SECRET_KEY` — the value you just generated. **Keep a copy outside the
  server.** A restored backup needs the same key to read stored secrets.
- `ALLOWED_ORIGINS` — the address people will type, e.g. `https://ea.example.org`.
- `POSTGRES_PASSWORD` — the password from step 3.
- `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` / `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` — the
  first administrator. People cannot register themselves in this build, so
  this is how the first account appears. Use at least 10 characters.

Leave `RESET_DB=false` and every `SEED_*` at `false`. **`RESET_DB=true`
deletes all data on the next start.**

## 6. Start the backend

```bash
sudo cp /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

# The first start creates the schema; follow it until it says it is ready
sudo journalctl -u turbo-ea-backend -f
curl -s http://127.0.0.1:8000/api/health    # {"status": "ok", ...}
```

Run **one** backend process only. The scheduled jobs (retention clean-up, KPI
snapshots, recurring tasks) run inside the app, so a second process would
run each of them twice.

## 7. Build the frontend and install the diagram editor

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea npm ci
sudo -u turboea NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo mkdir -p /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/

# DrawIO, the same version and patches the Docker image uses
sudo bash /opt/turbo-ea/src/scripts/e2e/install-drawio.sh /var/www/turbo-ea/drawio
```

`install-drawio.sh` downloads DrawIO from GitHub. If the server has no
internet access, run it on another machine and copy the
`/var/www/turbo-ea/drawio` folder across.

## 8. Configure nginx and HTTPS

Put your certificate and key at `/etc/ssl/turbo-ea/fullchain.pem` and
`/etc/ssl/turbo-ea/privkey.pem`, or change those two lines in the site file.

```bash
sudo cp /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea.example.org/YOUR.SERVER.NAME/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Open ports 80 and 443 only:

```bash
sudo ufw allow 'Nginx Full' && sudo ufw allow OpenSSH && sudo ufw enable
```

## 9. First sign-in

1. Open `https://YOUR.SERVER.NAME` and sign in with the bootstrap admin.
2. Change the password (user menu).
3. Blank the two `TURBO_EA_BOOTSTRAP_ADMIN_*` lines in
   `/etc/turbo-ea/turbo-ea.env` and run `sudo systemctl restart turbo-ea-backend`.
4. Create the other accounts under **Admin → Users & Roles**.
5. If the server has no internet access, turn off the update check and
   extension notices under **Admin → Settings**.

## 10. Check it works

- Create a card, then open it again.
- Open **Diagrams**, create a diagram and save it. This proves DrawIO is served.
- Open a card in two browser tabs, change it in one and watch the other
  update. This proves the live-update stream gets through nginx.
- Upload an attachment to a card.

## 11. Backups

Back up the database every night, and keep `SECRET_KEY` with the backups.

```bash
sudo mkdir -p /var/backups/turbo-ea && sudo chown postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/turboea-$(date +\%F).dump && find /var/backups/turbo-ea -name '*.dump' -mtime +14 -delete
CRON
```

Do one test restore before real data goes in:

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/turboea-YYYY-MM-DD.dump
sudo -u postgres dropdb turboea_restore_test
```

Copy the backups off the server as well.

## Updating to a new version

```bash
sudo -u postgres pg_dump -Fc turboea > /var/backups/turbo-ea/before-update.dump

cd /opt/turbo-ea/src
sudo -u turboea git pull

cd backend && sudo -u turboea .venv/bin/pip install .
sudo systemctl restart turbo-ea-backend          # applies schema upgrades on start
sudo journalctl -u turbo-ea-backend -n 50

cd ../frontend && sudo -u turboea npm ci && sudo -u turboea npm run build
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

Never roll back by checking out older code over a database a newer version
has already upgraded. Restore the `before-update.dump` instead.

## Troubleshooting

| Symptom | Look at |
| --- | --- |
| Backend will not start | `sudo journalctl -u turbo-ea-backend -n 100` — usually a wrong DB password or a missing setting |
| `502 Bad Gateway` | The backend is not running: `systemctl status turbo-ea-backend` |
| Sign-in loops back to the login page | `ALLOWED_ORIGINS` must match the browser address exactly, including `https://` |
| Diagram editor is blank | `/var/www/turbo-ea/drawio/index.html` is missing; rerun step 7 |
| Pages don't update live | The `/api/` block must keep `proxy_buffering off` |
| Upload fails with `413` | Raise `client_max_body_size` in the nginx site |

## Optional parts not covered here

- **AI description suggestions** need an Ollama or other model endpoint;
  leave `AI_AUTO_CONFIGURE=false` unless you have an approved one.
- **The MCP server** (for AI assistants) is a separate program in
  `mcp-server/`; it is not needed to use Turbo EA.
- **Embedding published diagrams in other websites** needs extra nginx
  locations (`/drawio-embed/`); the site file above keeps embedding off.

For which outside connections the app can make, and how to switch each off
on an isolated network, see
[`docs/audits/final-readiness/04-ONPREM-READINESS.md`](../../docs/audits/final-readiness/04-ONPREM-READINESS.md).
