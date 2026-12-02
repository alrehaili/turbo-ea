# Linux Server (without Docker)

Turbo EA does not need Docker. The backend is a Python application and the frontend is a set of static files. Both can run directly on a Linux server next to PostgreSQL and nginx. This page installs that stack on one server, with systemd keeping the backend running.

Choose this path when containers are not allowed or not wanted on the server. Where Docker is available, [Docker Compose](../getting-started/setup.md) is quicker to install and to upgrade, because the images arrive already built and checked.

The server does not have to be empty. The install fits around other websites, databases and services already on it, and it never stops or removes them. Every step can be run again: if one fails, fix the cause and repeat that step.

## What is in `deploy/bare-metal/`

Everything this page uses is in [`deploy/bare-metal/`](https://github.com/alrehaili/turbo-ea/tree/main/deploy/bare-metal) in the repository:

| File | What it does |
|---|---|
| `preflight.sh` | Inspects the server before the install and changes nothing. It reports the OS, memory, disk, tools, PostgreSQL clusters, an existing `turboea` account or install, other web servers and busy ports. |
| `build-backend.sh` | Creates or updates the backend's Python environment as the service account. With `--restart`, it also restarts the backend and waits until it answers with the new version. |
| `build-frontend.sh` | Builds the app and the DrawIO diagram editor as the service account, then publishes them without leaving the site half-written. `--rollback` puts the previous version back. |
| `install-nginx-site.sh` | Writes the nginx site for HTTP or HTTPS from a template. It checks the ports and the certificate, keeps a backup, runs `nginx -t`, and only then reloads or starts nginx. |
| `verify.sh` | Checks the running install from end to end and changes nothing. |
| `reset-admin-password.sh` | Sets a new password for an administrator from the server, and unlocks and reactivates the account. |
| `turbo-ea.env.example` | The backend's settings, installed as `/etc/turbo-ea/turbo-ea.env`. |
| `turbo-ea-backend.service` | The systemd unit that runs the backend. |
| `nginx-turbo-ea-http.conf.template`, `nginx-turbo-ea-https.conf.template` | The nginx sites. They are filled in by `install-nginx-site.sh`; do not edit copies by hand. |

Each script prints a line per check: `OK`, `NOTE` (worth knowing), `WARN` (look before going on) or `FAIL` and `ERROR` (fix before going on). The scripts stop at the first error, and the error message names the cause.

## How it fits together

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443, or HTTP on a port you choose| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

Only nginx is reachable from the network. The backend listens on `127.0.0.1` and PostgreSQL on `localhost`.

| Path | Holds | Owner |
|---|---|---|
| `/opt/turbo-ea` | The service account's home: caches for git, pip and npm | `turboea` |
| `/opt/turbo-ea/src` | The git clone, the backend's `.venv`, and `backend/data` | `turboea` |
| `/etc/turbo-ea/turbo-ea.env` | Settings and secrets | root, readable by the `turboea` group |
| `/var/www/turbo-ea/html`, `/var/www/turbo-ea/drawio` | The published app and editor | root, read-only for everyone else |

**This is a production install, not the development setup.** The developer setup in [CONTRIBUTING](https://github.com/alrehaili/turbo-ea/blob/main/CONTRIBUTING.md) runs `uvicorn --reload` and the Vite dev server, which serve unbuilt source and are meant for one person editing code. Here, the frontend is built once into static files that nginx serves, and the backend runs as a service.

## Requirements

| Component | Version | Notes |
|---|---|---|
| Linux | Ubuntu 22.04 or 24.04 LTS, Debian 12 or 13 | The commands use `apt`. RHEL-family systems work the same way with `dnf` and their own package names. |
| CPU, memory, disk | 2 vCPU, 4 GB RAM, 20 GB disk | The frontend build alone needs about 4 GB of memory; swap counts, but the build is slower. |
| PostgreSQL | 18 | The version the project tests and ships with. An existing server can be used. |
| Python | 3.11 or later | 3.12 recommended. |
| Node.js | 24, with npm 11 | Only to **build** the frontend; see [Building on another machine](#building-on-another-machine). |
| nginx | 1.22 or later | The distribution's package is enough. |
| TLS certificate | — | For HTTPS. From your organisation's certificate authority, or Let's Encrypt if the server is reachable from the internet. |

Every command on this page runs as a user with `sudo`. The examples use the address `192.0.2.10`, the host name `ea.example.org` and the port `8090`; replace them with your own.

## 0. Check the server first

Install git, fetch the repository, and run the pre-install check. It reads the server and changes nothing:

```bash
sudo apt update && sudo apt install -y git
sudo git clone https://github.com/alrehaili/turbo-ea.git /root/turbo-ea-check
sudo /root/turbo-ea-check/deploy/bare-metal/preflight.sh --port 443
```

Pass `--port` with the public port you intend to use: `443` for HTTPS, or a free port such as `8090` for HTTP. It checks:

- **The system:** OS release, CPU count, memory and swap, free disk in `/opt`, `/var/www` and `/var/lib/postgresql`.
- **The tools:** Python 3.11+ with `venv`, Node.js 24 with npm 11, git, rsync, curl, openssl.
- **PostgreSQL:** the installed version, every local cluster with its port, and whether a `turboea` database already exists. An existing database is upgraded in place, never recreated.
- **An earlier install:** an existing `turboea` account and its home folder, processes already running as it, existing folders, the version of an existing clone, and an existing settings file. If that file still has `RESET_DB=true`, the check fails, because the next start would drop every table.
- **Web servers and services:** nginx, Apache (`apache2` or `httpd`), Caddy and lighttpd, the sites nginx already has enabled, and whether `nginx -t` already fails before Turbo EA is added.
- **Ports:** whether the public port and the backend port (`8000` by default) are free, and which program holds them if not.
- **Internet access** to GitHub, the npm registry and PyPI.

**Proceed when** the check ends with `Nothing blocks the install`. Read every `NOTE` and `WARN` line: they describe what the install must fit around. When a port is taken, choose another one. Do not stop the program that holds it. The clone in `/root/turbo-ea-check` was only for this check; remove it with `sudo rm -rf /root/turbo-ea-check` when you are done.

## 1. Install the system packages

```bash
sudo apt update
sudo apt install -y git nginx python3 python3-venv python3-dev build-essential \
    curl ca-certificates rsync openssl iproute2

# PostgreSQL 18, from the PostgreSQL project's repository.
# Skip this if the server already runs a PostgreSQL you will use.
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-18

# Node.js 24 (only to build the frontend)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
```

**Check:** `node --version` prints `v24.x`, `npm --version` prints `11.x`, and `python3 --version` prints 3.11 or later.

Installing the `nginx` package on Ubuntu or Debian enables a `default` site on port 80. If Apache or another program already uses port 80, nginx fails to start with `Address already in use`. That is expected at this point: step 7 reports it and tells you how to resolve it.

## 2. Create the service account and fetch the code

The backend runs as its own unprivileged account, `turboea`, which owns the code and nothing else.

```bash
id turboea >/dev/null 2>&1 ||
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
sudo install -d -m 750 -o turboea -g turboea /opt/turbo-ea

[ -d /opt/turbo-ea/src/.git ] ||
    sudo -u turboea env HOME=/opt/turbo-ea \
        git clone https://github.com/alrehaili/turbo-ea.git /opt/turbo-ea/src
```

Both commands are safe to repeat. `useradd` runs only when the account does not exist. The clone runs only when there is none yet.

**An existing `turboea` account is reused as it is.** Its home folder in `/etc/passwd` may be `/home/turboea`, or a folder that does not exist. The scripts do not depend on it, because they set `HOME=/opt/turbo-ea` and the npm and pip caches themselves for every command they run as `turboea`. Do not run `usermod --home`: it fails with `user turboea is currently used by process …` while an earlier backend runs as the account, and it is not needed. Never make a folder world-writable (`chmod 777`) to get past a permission error.

**Check:** `sudo -u turboea git -C /opt/turbo-ea/src log -1 --oneline` prints a commit, and `cat /opt/turbo-ea/src/VERSION` prints the version.

When the clone already existed and belonged to another user, the build scripts stop and print the `chown` command to fix it:

```bash
sudo chown -R turboea:turboea /opt/turbo-ea/src
```

!!! tip "No internet access on the server"
    Clone the repository on a machine that has access, copy the folder to `/opt/turbo-ea/src`, and run the `chown` above. Steps 4 and 6 also download packages; see [Building on another machine](#building-on-another-machine).

## 3. Create the database

These commands create the role and the database only when they are missing, so they are safe to repeat and never touch an existing database:

```bash
sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
SELECT 'CREATE ROLE turboea LOGIN'
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'turboea')\gexec
SELECT 'CREATE DATABASE turboea OWNER turboea'
 WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'turboea')\gexec
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL

sudo -u postgres psql -c '\password turboea'
```

The last command asks for the database password twice. Typing it at the prompt keeps it out of your shell history and out of the process list. Use the same password in step 5.

- **Do not create any tables.** The backend creates the whole schema the first time it starts. `pgcrypto` is used by some schema upgrades; creating it here, as the PostgreSQL superuser, means those upgrades never depend on the application account's privileges.
- **Several clusters on one server:** `preflight.sh` lists them with their ports. Add `-p 5433` (for example) to each `psql` command above, and set the same port as `POSTGRES_PORT` in step 5.
- **A database from an earlier install** is kept, with all its data. The backend upgrades it when it starts. Its users are kept too, including its administrators (see [step 8](#first-sign-in)).

**Check:** `sudo -u postgres psql -lqt | cut -d'|' -f1 | grep -w turboea` prints `turboea`.

## 4. Install the backend

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/build-backend.sh
```

The script checks Python, creates `.venv` (or reuses it) and runs `pip install .` as `turboea`. It creates the `backend/data` folder if it is missing, without emptying it. It ends by importing the application, which proves the install is complete.

**Check:** the script ends with `OK backend <version> loads`.

The `data` folder holds file attachments, installed extensions and workspace-transfer bundles. It is the only folder the backend writes to, and it must be backed up with the database.

## 5. Configure and start the backend

Create the settings file **only if it does not exist yet**. An existing file holds the `SECRET_KEY` that decrypts stored secrets, so it must never be overwritten:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
[ -e /etc/turbo-ea/turbo-ea.env ] ||
    sudo install -m 640 -o root -g turboea \
        /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Replace the SECRET_KEY placeholder with a generated key, only while the
# placeholder is still there.
if sudo grep -q '^SECRET_KEY=changeme' /etc/turbo-ea/turbo-ea.env; then
    key="$(python3 -c 'import secrets; print(secrets.token_urlsafe(64))')"
    sudo sed -i "s|^SECRET_KEY=changeme.*|SECRET_KEY=$key|" /etc/turbo-ea/turbo-ea.env
    unset key
fi

sudo nano /etc/turbo-ea/turbo-ea.env
```

Set these values:

| Setting | Value |
|---|---|
| `ALLOWED_ORIGINS` | The address users type into the browser: `https://ea.example.org`, or `http://192.0.2.10:8090` for HTTP on port 8090. Include the port when it is not 80 or 443. No trailing slash. |
| `POSTGRES_PASSWORD` | The password set in step 3. Also set `POSTGRES_PORT` if the cluster is not on 5432. |
| `TURBO_EA_BACKEND_PORT` | `8000`, or another free port if something else already uses 8000. The backend only ever listens on `127.0.0.1`. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | The first administrator's email address. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | Their first password: at least 10 characters, with an uppercase letter and a digit. Used only on a database with no administrator; see [step 8](#first-sign-in). |

The file is read by systemd: plain `KEY=value` lines, with no quotes and no spaces around `=`.

!!! warning "Keep a copy of `SECRET_KEY` with your backups"
    The key encrypts stored secrets such as SSO client secrets and SMTP passwords. A database restored on a server with a different key cannot read them back.

!!! danger "`RESET_DB=true` deletes all data"
    Leave `RESET_DB` and every `SEED_*` setting at `false`. With `RESET_DB=true`, the next start drops every table. `preflight.sh` and `verify.sh` both fail when it is set.

Install the service and start it:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable turbo-ea-backend
sudo /opt/turbo-ea/src/deploy/bare-metal/build-backend.sh --restart
```

With `--restart`, the script first checks that nothing else holds the backend port. An earlier Turbo EA or another application there would make the start fail, or answer in its place. It then restarts the service and waits until `/api/health` answers with the version that was just installed. The first start creates the schema, which takes a little while.

**Check:** the script ends with `OK healthy: {"status":"ok","version":"…"}`. When it fails, it prints the last lines of the backend log, which name the cause.

!!! note "Exactly one backend process"
    Do not add `--workers` and do not run a second copy. The live-update stream, the sign-in rate limiter and the permission cache live in the process's memory, and the scheduled jobs run inside it. A second process would split the first three and run every job twice.

## 6. Build the frontend and install the diagram editor

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/build-frontend.sh
```

The script runs `npm ci` and `npm run build` as `turboea`, with `HOME`, the npm cache and the memory limit set. It confirms that `dist/index.html` and the JavaScript bundles exist. It then copies the result to `/var/www/turbo-ea/html` through a temporary folder, so the site is never served half-written. The previous version is kept as `html.previous`. Next, it downloads and prepares the DrawIO diagram editor, at the exact version the Docker image uses, and publishes it the same way to `/var/www/turbo-ea/drawio`.

If `npm ci` or the build fails, nothing is published and the site keeps serving what it served before. The published files belong to root and cannot be changed by the `turboea` account.

**Check:** the script ends with `Done`, and `ls /var/www/turbo-ea/html/index.html /var/www/turbo-ea/drawio/index.html` lists both files.

Messages from the build that are not errors:

- **`npm warn … install script … esbuild`**: npm 11 does not run package install scripts unless they are approved. esbuild's binary comes from its platform package, and its script only re-checks it, so the build works without it. Do not approve all install scripts to silence the warning.
- **`Some chunks are larger than 500 kB after minification`**: a size notice from the bundler. The app loads its large parts (diagrams, charts, grids) only on the pages that use them.

**Source maps** are produced by the build but not published, and nginx answers `404` for any `.map` file. The JavaScript the browser downloads is minified, but it is not secret. Source maps would only make it easier to read, and the source is public in the repository either way.

## 7. Configure nginx

Choose a mode:

| | HTTPS | HTTP |
|---|---|---|
| Use for | Production, and anything reachable beyond a trusted network | Testing on a trusted network, or behind another proxy that terminates TLS |
| Passwords and the session cookie | Encrypted | **Sent unencrypted**: anyone on the network path can read them |
| Port | 443, or any other | 80, or any free port such as 8090 |
| Needs | A certificate and its key | Nothing else |
| HSTS header | Sent | Never sent |

The sign-in cookie works in both modes. The backend marks it `Secure` only when nginx tells it the request came over HTTPS.

### HTTPS

Place the certificate (with its intermediate chain) and the private key:

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem

sudo /opt/turbo-ea/src/deploy/bare-metal/install-nginx-site.sh --mode https \
    --server-name ea.example.org --redirect-port 80
```

Before installing anything, the script checks that the certificate is readable, not expired and valid for the server name, and that the key belongs to it. It warns when fewer than 30 days remain. Other certificate paths can be passed with `--cert` and `--key`. `--redirect-port 80` also sends plain HTTP on port 80 to HTTPS. Leave it out when port 80 belongs to another web server. For HTTPS on another port, add `--port 8443`.

### HTTP

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/install-nginx-site.sh --mode http \
    --port 8090 --server-name 192.0.2.10
```

`--server-name` takes a host name or an IP address, or `_` for any. Set `ALLOWED_ORIGINS` to the same address, for example `http://192.0.2.10:8090`.

### What the script does

1. Checks every value. A server name, port or path that could break the configuration is refused.
2. Fills in the template. The result has the same security headers and Content-Security-Policy as the Docker images, the 21 MB upload limit (2 GB for workspace imports), the settings that keep the live-update stream open, and the caching rules for the app and the editor.
3. Checks that the public port is free, or already served by nginx. When another program holds it, the script stops and names that program. It never stops the program.
4. Saves the previous Turbo EA site, if any, to `/etc/nginx/turbo-ea-backups/`.
5. Installs the site (`sites-available` and `sites-enabled` on Ubuntu and Debian, `conf.d` elsewhere) and replaces an existing link instead of failing on it.
6. Runs `nginx -t`. If it fails, the script puts the previous site back and stops, and nginx keeps running unchanged.
7. Checks that no enabled site listens on a port another program holds. A typical case is Ubuntu's `default` site on port 80 while Apache uses port 80: `nginx -t` passes, but nginx cannot start. The script names the site; disable it with `sudo rm /etc/nginx/sites-enabled/default` (this removes only the link, and the site stays in `sites-available`), then run the script again.
8. Reloads nginx when it runs, or starts it when it does not, and checks that it is active.

It never stops other services and never removes other sites. Run it again at any time, for example to change the port or to switch to HTTPS.

**Check:** the script ends with `OK nginx is active`.

Allow the public port through the firewall, for example:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 443/tcp      # or 8090/tcp for HTTP on 8090
sudo ufw enable
```

!!! warning "Editing the nginx site"
    Change the site through `install-nginx-site.sh`, not by editing the installed file: the next run replaces it. If you must add a `location`, note that in nginx an `add_header` inside a `location` replaces every header inherited from the server block. Each location in the templates therefore repeats the full set of security headers. A location you add must do the same, or its responses leave with no security headers at all.

### Behind another reverse proxy

When Apache, a load balancer or another proxy already owns ports 80 and 443, let it forward to Turbo EA's nginx on an internal port:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/install-nginx-site.sh --mode http \
    --port 8090 --server-name ea.example.org
```

The front proxy must pass the original host and scheme. An Apache example, with `mod_proxy`, `mod_proxy_http` and `mod_headers` enabled:

```apache
<VirtualHost *:443>
    ServerName ea.example.org
    # SSLEngine, SSLCertificateFile and SSLCertificateKeyFile as for your other sites
    ProxyPreserveHost On
    RequestHeader set X-Forwarded-Proto "https"
    ProxyPass        / http://127.0.0.1:8090/ flushpackets=on timeout=86400
    ProxyPassReverse / http://127.0.0.1:8090/
</VirtualHost>
```

`flushpackets=on` and the long timeout keep the live-update stream open. `ALLOWED_ORIGINS` is the address users type, here `https://ea.example.org`. To make the audit log and the sign-in rate limit see real client addresses rather than the proxy's, uncomment the `set_real_ip_from` lines in the installed site and set the proxy's address.

In this setup, Turbo EA's nginx speaks HTTP, so it marks the sign-in cookie as not `Secure` even though users see HTTPS. To have it marked `Secure`, use `--mode https` on the internal port, with a certificate the front proxy trusts.

## 8. First sign-in { #first-sign-in }

On a **new database**, the backend creates the administrator from `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` and `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` the first time it starts.

On a **database that already has an administrator** (a reinstall, an earlier attempt, a restored backup), those two settings are ignored, and the backend log says so:

```text
[startup] TURBO_EA_BOOTSTRAP_ADMIN_* ignored: an administrator already exists. ...
```

In that case, set a password for an existing administrator, or create a new one, from the server:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/reset-admin-password.sh --email admin@example.org
# or, for an address that has no account yet:
sudo /opt/turbo-ea/src/deploy/bare-metal/reset-admin-password.sh --email admin@example.org --create
```

It asks for the new password twice and never prints it. See [Recovering administrator access](#recovering-administrator-access).

Then:

1. Open the address from `ALLOWED_ORIGINS` and sign in.
2. Change your password: open **Admin → Users & Roles**, click the edit icon on your own row and enter a new password in the **Password** field.
3. Empty the `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` line in `/etc/turbo-ea/turbo-ea.env`, then run `sudo systemctl restart turbo-ea-backend`. The password should not stay on disk.
4. Create the other accounts under **Admin → Users & Roles** (see [Users & Roles](users.md)), or connect single sign-on (see [Authentication & SSO](sso.md)).
5. To send notification emails and password-reset links, configure email under **Admin → Settings** (see [General Settings](settings.md#email)).

## 9. Check the installation { #check-the-installation }

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/verify.sh --url https://ea.example.org --login admin@example.org
```

Use the address users type; `--login` is optional and asks for that account's password. Add `--insecure` when the certificate is self-signed or from an internal authority that this server does not trust. It checks:

- **Files and settings:** the account, the clone's ownership, the Python environment, a writable `data` folder, the settings file, the `SECRET_KEY` and `RESET_DB`.
- **The backend:** the service is active, it answers with the version of the code in the clone, it listens on `127.0.0.1` only, and it reaches the database.
- **nginx:** `nginx -t` passes and nginx is active.
- **Through the public address:** the app answers with its Content-Security-Policy, HSTS is sent on HTTPS and never on HTTP, `/api/health` answers through nginx with the right version, the diagram editor is served, and source maps are not.
- **With `--login`:** signing in works, the session cookie is `Secure` on HTTPS and usable on HTTP, and the account is an administrator.

**Proceed when** it ends with `Everything checked is working`. Then try these in the browser:

| Check | Proves |
|---|---|
| Create a card, reload the page, open the card again. | The backend and database work. |
| Open the card in two browser tabs, change it in one, and watch the other update. | The live-update stream passes through nginx and any proxy in front. |
| Create a diagram, add a shape and save. | The diagram editor is served correctly. |
| Upload an attachment to a card, then download it. | The `data` folder is writable. |

## Recovering administrator access { #recovering-administrator-access }

When nobody can sign in as an administrator, because of a forgotten password, a locked account or a database from an earlier install:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/reset-admin-password.sh --email admin@example.org
```

For that one account, the command:

- sets the new password, after the same strength rules as the app (at least 10 characters, an uppercase letter and a digit);
- makes the account an administrator;
- switches it to password sign-in and reactivates it;
- clears failed sign-in attempts and any lock.

It writes the change to the **Security & admin** log. It changes nothing else: no other account, no setting, no table. The backend can keep running. `--create` makes a new administrator when no account has that address. For scripts, `--password-stdin` reads the password from one line of standard input.

It runs `python -m app.cli reset-admin-password` from the backend's environment with the settings file loaded. The same command works on any install that can run the backend's Python. Other ways back in, and the manual SQL procedure for installs without shell access to the backend, are on [Operations & Upgrades](operations.md#recovering-administrator-access).

## Servers without internet access { #offline }

Turbo EA works without any outbound connection. A few optional features try to reach the internet, and each is switched off or simply reports that it is offline:

- **Update notifications** check daily for a newer release. Switch them off under [Admin → Settings → Update notifications](settings.md#update-notifications).
- **The Extension Store tab** shows a hint instead of the catalogue. Extensions install from files; see [Extension Store](extensions.md).
- **AI description suggestions** need a model endpoint on your network; leave `AI_AUTO_CONFIGURE=false` otherwise. See [AI Capabilities](ai.md).
- **Web fonts** are loaded from Google Fonts by the browser, not by the server. Without access, the browser falls back to its own fonts.

### Building on another machine { #building-on-another-machine }

The install downloads Python packages (step 4), npm packages and DrawIO (step 6). When the server cannot reach those sources, do the downloads on a connected Linux machine with the same distribution release and CPU architecture, and copy the results across:

- **Backend:** run step 4 on the connected machine in the same path (`/opt/turbo-ea/src/backend`), then copy `.venv` across. A virtual environment only works at the path it was created in.
- **Frontend:** run `npm ci` and `npm run build`, then copy `frontend/dist/`, without the `.map` files, to `/var/www/turbo-ea/html/` on the server. The server then needs no Node.js.
- **Diagram editor:** run `scripts/e2e/install-drawio.sh <folder>` and copy the folder to `/var/www/turbo-ea/drawio/`.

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

To restore for real, follow [Rolling back](#rolling-back) with the backup you want. More on recovery in [Operations & Upgrades](operations.md#rollback-and-recovery).

## Upgrading

An upgrade moves the clone to the latest code on `main`, rebuilds what depends on it, and restarts the backend. The backend upgrades the database by itself before it serves requests (see [How upgrades work](operations.md#how-upgrades-work-alembic-migrations)). The app is unavailable for a few minutes, so pick a quiet time.

### Before you start

See which version is installed, which one is available, and what changed in between:

```bash
cd /opt/turbo-ea/src
alias tgit='sudo -u turboea env HOME=/opt/turbo-ea git -C /opt/turbo-ea/src'
cat VERSION                                        # installed
tgit fetch origin
tgit show origin/main:VERSION                      # available
tgit log --oneline HEAD..origin/main
tgit diff HEAD..origin/main -- CHANGELOG.md | less
```

git runs as `turboea` because it owns the clone; run as root, git refuses with `detected dubious ownership`. If `git log` lists nothing, the installation is already up to date. Otherwise read the changelog entries for every version in between before going on.

### 1. Back up

```bash
D=$(date +%F-%H%M)
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo -u postgres sh -c "pg_dump -Fc turboea > /var/backups/turbo-ea/before-upgrade-$D.dump"
sudo tar -czf /var/backups/turbo-ea/data-before-upgrade-$D.tar.gz -C /opt/turbo-ea/src/backend data
sudo -u turboea git -C /opt/turbo-ea/src rev-parse HEAD | sudo tee /var/backups/turbo-ea/commit-before-upgrade-$D
echo "$D"     # note this value: a rollback needs it
```

The last file records the exact code that was running, so a rollback can return to it.

### 2. Fetch the new code

```bash
sudo -u turboea env HOME=/opt/turbo-ea git -C /opt/turbo-ea/src pull --ff-only
cat /opt/turbo-ea/src/VERSION
```

`git pull` refuses with `Not possible to fast-forward` when files in the clone were edited by hand. Run `sudo -u turboea git -C /opt/turbo-ea/src status` to see which, and move those changes out of the clone before upgrading. Configuration belongs in `/etc/turbo-ea/turbo-ea.env` and in the options of `install-nginx-site.sh`, not in the clone.

### 3. Update the backend, the frontend and the site

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/build-backend.sh --restart
sudo /opt/turbo-ea/src/deploy/bare-metal/build-frontend.sh
```

The backend upgrades the database in the log before it starts answering; on a large database this can take a few minutes, and the script waits up to ten minutes. The DrawIO step downloads only when the project moved to a new DrawIO version.

When the release notes mention a change to the nginx site, run `install-nginx-site.sh` again with the same options as at install time. A copy of the previous site is kept in `/etc/nginx/turbo-ea-backups/`.

If the unit file changed (`sudo -u turboea git -C /opt/turbo-ea/src diff HEAD@{1} -- deploy/bare-metal/turbo-ea-backend.service` shows a difference), install it again as in step 5, run `sudo systemctl daemon-reload`, then `build-backend.sh --restart` once more.

### 4. Check

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/verify.sh --url https://ea.example.org
```

Reload the site with Ctrl+F5 and confirm the version in the user menu.

### Rolling back the frontend only

When the new frontend misbehaves but the backend is fine:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/build-frontend.sh --rollback
```

It swaps `html.previous` (and `drawio.previous`) back into place. Run it again to undo the rollback.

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

sudo -u turboea env HOME=/opt/turbo-ea git -C /opt/turbo-ea/src \
    checkout "$(cat /var/backups/turbo-ea/commit-before-upgrade-$D)"
sudo /opt/turbo-ea/src/deploy/bare-metal/build-backend.sh --restart
sudo /opt/turbo-ea/src/deploy/bare-metal/build-frontend.sh
```

`git checkout` of a commit leaves the clone on that fixed commit. Run `sudo -u turboea git -C /opt/turbo-ea/src checkout main` before the next upgrade so `git pull` works again.

## Changing the setup later

| Change | How |
|---|---|
| **Switch from HTTP to HTTPS** | Place the certificate as in [step 7](#https), run `install-nginx-site.sh --mode https …`, change `ALLOWED_ORIGINS` to the `https://` address, and run `sudo systemctl restart turbo-ea-backend`. Users sign in again, because the old cookie was issued for HTTP. Remove the HTTP port from the firewall if nothing else needs it. |
| **Renew the certificate** | Replace the two files, then run `install-nginx-site.sh` again with the same options. It checks the new certificate before nginx reloads. |
| **Change the public port** | Run `install-nginx-site.sh` with the new `--port`, update `ALLOWED_ORIGINS`, and restart the backend. |
| **Change the backend port** | Set `TURBO_EA_BACKEND_PORT` in the settings file, run `build-backend.sh --restart`, then run `install-nginx-site.sh` again so nginx follows. |
| **Resume an interrupted install** | Run `preflight.sh`, then repeat from the first step whose **Check** does not pass. Every step keeps what earlier runs created: the account, the clone, the database, the settings file and the `.venv`. |
| **nginx no longer starts** | `sudo nginx -t` names the file and line. The previous Turbo EA site is in `/etc/nginx/turbo-ea-backups/`; copy it back over `/etc/nginx/sites-available/turbo-ea`, or simply run `install-nginx-site.sh` again. |

## Troubleshooting

Start with `sudo /opt/turbo-ea/src/deploy/bare-metal/verify.sh --url <address>`: each `FAIL` line names what to look at.

| Symptom | Cause and fix |
|---|---|
| The backend does not start | `sudo journalctl -u turbo-ea-backend -n 100`. The last lines name the problem: usually the database password, the `SECRET_KEY` placeholder, or the bootstrap password rules. |
| `/api/health` reports an older version than `/opt/turbo-ea/src/VERSION` | An earlier Turbo EA install holds the backend port. `build-backend.sh --restart` and `verify.sh` name the process. Stop and disable that old service, or give this one another `TURBO_EA_BACKEND_PORT`. |
| The bootstrap administrator cannot sign in | The database already had an administrator, so the bootstrap settings were ignored (the log says so). Use [`reset-admin-password.sh`](#recovering-administrator-access). |
| Signing in returns to the sign-in page, or says the session expired | The session cookie is marked `Secure` but the browser reached the site over HTTP. That happens when a proxy in front sends `X-Forwarded-Proto: https` for an HTTP address. `verify.sh --login` checks this. `ALLOWED_ORIGINS` is **not** the cause: it governs cross-site requests only, not signing in on the same address. |
| `423` or "Account temporarily locked" | Five failed sign-ins lock the account for 15 minutes. Wait, or run `reset-admin-password.sh`, which clears the lock. |
| `502 Bad Gateway` | The backend is not running, or nginx points at another port: compare `TURBO_EA_BACKEND_PORT` with `--backend-port`, then run `install-nginx-site.sh` again. |
| `bind() to 0.0.0.0:80 failed (98: Address already in use)` | Another web server holds the port. `install-nginx-site.sh` names the site that asks for it, usually Ubuntu's `default`. Disable that site, or choose another `--port`. Do not stop the other web server. |
| `nginx.service is not active, cannot reload` | nginx was not running. `install-nginx-site.sh` starts it instead of reloading; if it still fails, the previous row applies. |
| `ln: … File exists`, `sed: -e expression …`, `unknown directive` | Errors from editing the site by hand. Run `install-nginx-site.sh`, which replaces the link and fills in the template itself. |
| `EACCES: permission denied, mkdir '/home/turboea'` from npm or pip, followed by `tsc: not found` | The command ran as `turboea` without a usable `HOME`. Use `build-frontend.sh` and `build-backend.sh`, which set it. No `usermod` is needed. |
| `npm ci` refuses the lock file | npm is older than 11. Install Node.js 24, which ships npm 11. |
| The frontend build stops with an out-of-memory error | The machine needs about 4 GB of free memory, swap included. |
| The diagram editor stays blank | `/var/www/turbo-ea/drawio/index.html` is missing: run `build-frontend.sh` again. |
| Other users' changes appear only after a reload | A proxy in front buffers the live-update stream. With Apache, keep `flushpackets=on`. |
| An upload fails with `413` | The file is above the 20 MB attachment limit. |

## Not covered on this page

- **The MCP server**, which lets AI assistants work with Turbo EA data, is a separate service in `mcp-server/`. It is optional; see [MCP Integration](mcp.md).
- **Publishing diagrams to other websites** needs extra nginx locations (`/embed/`, `/drawio-embed/`) with their own framing rules. The templates keep framing limited to the server itself.
- **Several servers or high availability.** The backend runs as one process by design; for redundancy, rely on PostgreSQL replication and restorable backups rather than more backend copies.
