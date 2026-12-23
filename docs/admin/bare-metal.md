# Linux Server (without Docker)

Turbo EA does not need Docker. The backend is a Python application and the frontend is a set of static files. Both can run directly on a Linux server next to PostgreSQL and nginx. This page installs that stack on one server, with systemd keeping the backend running.

Choose this path when containers are not allowed or not wanted on the server. Where Docker is available, [Docker Compose](../getting-started/setup.md) is quicker to install and to upgrade, because the images arrive already built and checked.

The server does not have to be empty. The install fits around other websites, databases and services already on it, and it never stops or removes them. Every step can be run again: if one fails, fix the cause and repeat that step.

## What is in `deploy/bare-metal/`

Everything this page uses is in [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) in the repository:

| File | What it does |
|---|---|
| `preflight.sh` | Inspects the server before the install and changes nothing. It reports the OS, memory, disk, tools, PostgreSQL clusters, an existing `turboea` account or install, other web servers and busy ports. |
| `build-backend.sh` | Creates or updates the backend's Python environment as the service account. With `--restart`, it also restarts the backend and waits until it answers with the new version. |
| `build-frontend.sh` | Builds the app and the DrawIO diagram editor as the service account, then publishes them without leaving the site half-written. `--rollback` puts the previous version back. |
| `install-nginx-site.sh` | Writes the nginx site for HTTP or HTTPS from a template. It checks the ports and the certificate, keeps a backup, runs `nginx -t`, and only then reloads or starts nginx. |
| `validate-config.sh` | Checks the configuration before a start and changes nothing: the settings file's owner and mode, the backend port, every setting, and signing in to the database. Exits non-zero on any `FAIL`. |
| `verify.sh` | Checks the running install from end to end and changes nothing: the installation check after the start. |
| `cli.sh` | Runs a backend management command with the service's settings: `check-config --database`, `list-admins`, `demo-data-report`. |
| `backup.sh` | Backs up the database, the `data` folder, the settings file and the code revision to a root-only folder. |
| `migrate-config.sh` | Carries the working settings of an earlier installation into the new settings file, without placeholders or destructive flags. |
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

**This is a production install, not the development setup.** The developer setup in [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) runs `uvicorn --reload` and the Vite dev server, which serve unbuilt source and are meant for one person editing code. Here, the frontend is built once into static files that nginx serves, and the backend runs as a service.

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
sudo git clone https://github.com/<your-account>/turbo-ea.git /root/turbo-ea-check
sudo /root/turbo-ea-check/deploy/bare-metal/preflight.sh --port 443
```

Pass `--port` with the public port you intend to use: `443` for HTTPS, or a free port such as `8090` for HTTP. It checks:

- **The system:** OS release, CPU count, memory and swap, free disk in `/opt`, `/var/www` and `/var/lib/postgresql`.
- **The tools:** Python 3.11+ with `venv`, Node.js 24 with npm 11, git, rsync, curl, openssl.
- **PostgreSQL:** the installed version, every local cluster with its port, and whether a `turboea` database already exists. An existing database is upgraded in place, never recreated.
- **An earlier install:** an existing `turboea` account and its home folder, processes already running as it, existing folders, the version of an existing clone, and an existing settings file. If that file still has `RESET_DB=true`, the check fails, because the next start would drop every table.
- **Web servers and services:** nginx, Apache (`apache2` or `httpd`), Caddy and lighttpd, the sites nginx already has enabled, and whether `nginx -t` already fails before Turbo EA is added.
- **Ports:** whether the public port and the backend port (`8000` by default) are free, and which program holds them if not.
- **Earlier installations:** settings files and code from layouts used before this guide (`/opt/turbo-ea/.env`, `/opt/turbo-ea/backend`), backends already running and the folder they run in, and other Turbo EA systemd units.
- **Internet access** to GitHub, the npm registry and PyPI.

It ends by naming the kind of install, which decides where to go next:

| Install type | Meaning | Next |
|---|---|---|
| `FRESH install` | Nothing from Turbo EA on the server | Step 1 |
| `MIGRATION from an earlier layout` | An earlier install keeps its code or settings elsewhere | [Moving an earlier installation](#moving-an-earlier-installation) |
| `UPGRADE of a running install` | This guide's layout, backend running | [Upgrading](#upgrading) |
| `RECOVERY` | This guide's layout, backend not running | `sudo /opt/turbo-ea/src/deploy/bare-metal/cli.sh check-config --database`, then [Troubleshooting](#troubleshooting) |
| `interrupted install` | Some steps done | Repeat from the first step whose **Check** does not pass |

**Proceed when** the check ends with `Nothing blocks the install`. Read every `NOTE` and `WARN` line: they describe what the install must fit around. When a port is taken, choose another one. Do not stop the program that holds it. The clone in `/root/turbo-ea-check` is only for these checks. A migration uses it once more, to back up the earlier install; otherwise remove it with `sudo rm -rf /root/turbo-ea-check` when you are done.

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
        git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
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

### The settings file

**A settings file that already exists is never overwritten.** It holds the `SECRET_KEY` that signs sessions and decrypts stored secrets, and the database password that works. On a server with an earlier installation whose settings live elsewhere (for example `/opt/turbo-ea/.env`), do not copy the example: follow [Moving an earlier installation](#moving-an-earlier-installation) instead, then come back to [Start the backend](#start-the-backend).

For a new installation, create the file from the example and replace the `SECRET_KEY` placeholder with a generated key:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
[ -e /etc/turbo-ea/turbo-ea.env ] ||
    sudo install -m 640 -o root -g turboea \
        /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Only while the placeholder is still there; an existing key is never replaced.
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
| `ALLOWED_ORIGINS` | The address users type into the browser, complete: scheme, host or IP address, and the port when it is not 80 (HTTP) or 443 (HTTPS). `https://ea.example.org`, or `http://192.0.2.10:8090` for HTTP on port 8090. No path and no trailing slash. It must name the same port as `install-nginx-site.sh --port` in step 7. |
| `POSTGRES_PASSWORD` | The password set in step 3. Also set `POSTGRES_HOST` and `POSTGRES_PORT` if the database is not on `localhost:5432`. |
| `POSTGRES_SSLMODE` | `prefer` for a database on the same server. For a remote or managed database, `verify-full`, with `POSTGRES_SSLROOTCERT` pointing at its CA file when that CA is not in the system store. No client certificate is needed for password sign-in. |
| `TURBO_EA_BACKEND_PORT` | `8000`, or another free port if something else already uses 8000. The backend only ever listens on `127.0.0.1`. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL`, `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | The first administrator, created only on a database with no administrator; see [step 8](#first-sign-in). The password needs at least 10 characters, an uppercase letter and a digit. |
| `SEED_PROFILE` and the `SEED_*` switches | See [Framework and sample data](#framework-and-sample-data) below. For an organisation's real data: `SEED_PROFILE=nora` (or `togaf`) and every `SEED_*` and `RESET_*` switch `false`. |

The file is read by systemd: plain `KEY=value` lines, with no quotes and no spaces around `=`.

!!! warning "Keep a copy of `SECRET_KEY` with your backups, and do not change it lightly"
    The key signs every session and encrypts stored secrets such as SSO client secrets and SMTP passwords. Replacing it signs everyone out, and the stored secrets can no longer be read: they have to be entered again under **Admin → Settings**. Keep the existing key on an upgrade, a migration or a recovery. A database restored on a server with a different key has the same problem.

!!! danger "`RESET_DB=true` deletes all data"
    With `RESET_DB=true`, the next start drops every table. It is never part of an installation, an upgrade or a clean-up. The configuration check refuses to start the backend while it is set.

### Check the settings before the first start

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/validate-config.sh
```

`validate-config.sh` checks that `/etc/turbo-ea/turbo-ea.env` is owned by `root:turboea` and not readable by other accounts, and that the backend port is free. It then runs the backend's own `check-config --database` (also available alone as `cli.sh check-config --database`; `validate-config.sh --no-database` skips the database). It exits non-zero when any line says `FAIL`.

`check-config` reads the settings exactly as the backend does and prints one line per check, without showing any password or key:

- **`SECRET_KEY`:** present, not empty, and not one of the placeholders the backend refuses in production. A long value is not enough: the placeholder in the example file is 77 characters long.
- **`POSTGRES_PASSWORD`:** not empty and not a placeholder (`change-me`, `replace-with-a-strong-password` and the like).
- **`ALLOWED_ORIGINS`:** every entry is `scheme://host[:port]`.
- **Bootstrap administrator:** both settings or neither, and a password that meets the rules.
- **Destructive and sample-data switches:** `RESET_DB=true` fails. `RESET_NORA_DEMO` and the `SEED_*` switches are reported.
- **`HOME` and `data`:** the account can enter its home folder and write to `backend/data`.
- **The database, with `--database`:** it signs in with the backend's own driver and TLS settings. It names the kind of failure: wrong password, missing database, unreachable server, or an unreadable file. It reports the database's owner and its schema version compared with the code's.

**Proceed when** no line says `FAIL`. The command exits with a non-zero status when one does.

### Start the backend { #start-the-backend }

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable turbo-ea-backend
sudo /opt/turbo-ea/src/deploy/bare-metal/build-backend.sh --restart
```

With `--restart`, the script:

1. Runs `check-config --database` and stops at any `FAIL`, leaving a running backend untouched.
2. Checks that no other program holds the backend port.
3. Backs the database up with `backup.sh` when this code is about to upgrade its schema.
4. Restarts the service.
5. Waits until `/api/health` answers with the version just installed, for up to 10 minutes. It stops early if the service fails.
6. Checks that the backend is still running 15 seconds later.

The first start creates the schema, which takes a little while.

**Check:** the script ends with `OK still running 15 seconds later`. When it fails, it prints the last lines of the backend log, which name the cause.

The unit file adds three protections:

- **`HOME=/opt/turbo-ea`.** The account's home in `/etc/passwd` is not used. An account created earlier may point at `/home/turboea`, which the service's `ProtectHome=` hardening makes unreadable. The PostgreSQL driver looks for client certificates in `~/.postgresql` whenever the connection uses TLS, so an unreadable home folder makes every connection fail with `PermissionError: … /home/turboea/.postgresql/postgresql.key`. Setting `HOME` fixes that without changing the account, without weakening the hardening, and without turning TLS off.
- **`ExecStartPre=… check-config --database`.** A configuration error stops the start with a readable line in the log, instead of a traceback.
- **`StartLimitBurst=5` in `StartLimitIntervalSec=600`.** After five failed starts within ten minutes, systemd stops retrying and marks the unit `failed`. A configuration error does not fix itself, so retrying forever only fills the log. See [Stopping a restart loop](#stopping-a-restart-loop).

!!! note "Process started is not the same as backend ready"
    `systemctl status` reports `active (running)` as soon as the process exists: while it is still upgrading the database, and between two attempts of a restart loop. The backend is ready only when `curl -fsS http://127.0.0.1:8000/api/health` answers `{"status":"ok","version":"…"}`, and it is working only when it still answers a little later. `build-backend.sh --restart` and `verify.sh` check both.

!!! note "Exactly one backend process"
    Do not add `--workers` and do not run a second copy. The live-update stream, the sign-in rate limiter and the permission cache live in the process's memory, and the scheduled jobs run inside it. A second process would split the first three and run every job twice.

### Framework and sample data { #framework-and-sample-data }

Two kinds of setting are easily confused:

- **`SEED_PROFILE` chooses the framework.** It is configuration, not sample data. `nora` adds the NORA program view, its extra fields, the GovService card type and the governance chain. `togaf` keeps the plain TOGAF metamodel. The profile is applied on the first start. Later starts keep a NORA install up to date when the profile gains fields. A TOGAF install moves to NORA when `SEED_PROFILE=nora`. Setting `togaf` later does not turn a NORA install back. `govorg` installs the [GovOrg metamodel](metamodel.md#the-govorg-metamodel); it works only on a new, empty database and loads no sample data.
- **The `SEED_*` switches add sample data** for demonstrations and training. Each seeder runs once per database and records that it ran.

| Switch | What it adds |
|---|---|
| `SEED_DEMO` | The NexaTech sample landscape: cards, relations, documents, diagrams, comments, logos, sample users (`@nexatech.demo`), and the BPM, PPM, security, executive and benefits samples below |
| `SEED_BPM` | Sample business processes |
| `SEED_PPM` | Sample projects and plans |
| `SEED_SECURITY` | Sample compliance findings and security analysis records |
| `SEED_NORA` | The NORA sample landscape: sample cards and relations, a draft statement of architecture work, an improvement opportunity, program-tracker progress, validated sample landscapes, the strategy house and maturity assessments, reference models, risks, compliance findings and decisions, the Saudi Government EA principles and standards catalogue, web portals, executive dashboard history, the benefits register, governance decisions and approval cycles, and demo governance accounts (`@turboea.demo`, created without a password) |
| `RESET_NORA_DEMO` | With `SEED_NORA`, deletes the core NORA sample cards (with their relations), the sample statement of architecture work and improvement opportunity, and the sample program progress, then seeds them again. **This happens on every start while it stays `true`.** See [Moving from a demonstration to real use](#moving-from-a-demonstration-to-real-use) for what it does not remove. |
| `RESET_DB` | **Drops every table.** Never part of normal operation. |

Switching a `SEED_*` switch off stops further seeding. It does not remove what was already seeded.

One switch adds reference content rather than sample data:

| Switch | What it adds |
|---|---|
| `SEED_SAUDI_EA_CATALOG` | The Saudi Government EA principles (22), enterprise standards (36) with their linked principles, and the authoritative-source register (55), under **GRC → Governance**. It adds no cards, users or web portals, so it can be used on the organisation's own database. It runs once per database: a principle or standard you delete later is not brought back. `SEED_NORA` also installs this catalogue. |

The catalogue is written in this project from public DGA, NCA, SDAIA and international sources. It is a draft for the EA office to review and adopt, not an official publication: check each entry before you declare it the organisation's standard.

Settings for the four usual cases:

=== "Organisation, NORA"

    ```ini
    SEED_PROFILE=nora
    RESET_DB=false
    RESET_NORA_DEMO=false
    SEED_DEMO=false
    SEED_BPM=false
    SEED_PPM=false
    SEED_SECURITY=false
    SEED_NORA=false
    SEED_SAUDI_EA_CATALOG=true   # optional: Saudi EA principles and standards
    AI_AUTO_CONFIGURE=false
    ```

=== "NORA demonstration or training"

    ```ini
    SEED_PROFILE=nora
    RESET_DB=false
    RESET_NORA_DEMO=false
    SEED_NORA=true
    SEED_SECURITY=true     # optional: sample compliance findings
    SEED_DEMO=false
    SEED_BPM=false
    SEED_PPM=false
    AI_AUTO_CONFIGURE=false
    ```

    Use a database of its own (for example `POSTGRES_DB=turboea_demo`), never the organisation's.

=== "Organisation, TOGAF"

    ```ini
    SEED_PROFILE=togaf     # before the first start; a NORA install stays NORA
    RESET_DB=false
    RESET_NORA_DEMO=false
    SEED_DEMO=false
    SEED_BPM=false
    SEED_PPM=false
    SEED_SECURITY=false
    SEED_NORA=false
    AI_AUTO_CONFIGURE=false
    ```

=== "Upgrading an existing install"

    Keep the values the install already has. Only check that these are off:

    ```ini
    RESET_DB=false
    RESET_NORA_DEMO=false
    ```

    Leave `SEED_PROFILE` as it is. Each `SEED_*` switch that is `true` only re-runs seeders that have not run yet; set them to `false` unless the install is a demonstration.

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

**The bootstrap settings create the first administrator, and nothing else.** On each start, the backend checks whether **any** account has the administrator role:

- **None:** it creates an account from `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` and `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD`, and logs `Created configured bootstrap administrator`.
- **At least one** (a reinstall, a migrated or restored database, a demonstration database): it does nothing with them and logs:

    ```text
    [startup] TURBO_EA_BOOTSTRAP_ADMIN_* ignored: an administrator already exists. ...
    ```

Changing the two settings later never resets a password, never creates a second administrator, and never changes the existing one. Signing in with a bootstrap address that has no account is refused. The **Security & admin** log records it as `auth.login.failed` with the reason `unknown_user`.

List the administrators the database actually has:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/cli.sh list-admins
```

```text
admin@example.org  (active, local, password set; last sign-in 2026-11-30)
```

To sign in as one of them without knowing the password, or to add an administrator when you cannot sign in at all, use [Recovering administrator access](#recovering-administrator-access). It keeps the account, its history and the audit trail. A database never needs resetting to get back in.

Then:

1. Open the address from `ALLOWED_ORIGINS` and sign in.
2. Change your password: open **Admin → Users & Roles**, click the edit icon on your own row and enter a new password in the **Password** field.
3. Empty the `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` line in `/etc/turbo-ea/turbo-ea.env`, then run `sudo /opt/turbo-ea/src/deploy/bare-metal/build-backend.sh --restart`. The password should not stay on disk.
4. Create the other accounts under **Admin → Users & Roles** (see [Users & Roles](users.md)), or connect single sign-on (see [Authentication & SSO](sso.md)). Administrators are best added there, by an administrator who is signed in. That leaves a normal audit trail.
5. Under **Admin → Settings**, set the **App Base URL** to the same address as `ALLOWED_ORIGINS`: password-reset and notification emails link to it. Configure email there too (see [General Settings](settings.md#email)).

## 9. Check the installation { #check-the-installation }

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/verify.sh --url https://ea.example.org --login admin@example.org
```

Use the address users type, for example `--url http://192.0.2.10:8090` for HTTP on port 8090. `--login` asks for that account's password. Add `--insecure` when the certificate is self-signed or from an internal authority that this server does not trust. It checks:

- **Files and settings:** the account, the clone's ownership, the Python environment, a writable `data` folder, the settings file, and whether `ALLOWED_ORIGINS` contains the address exactly.
- **Settings and database:** the same `check-config --database` as before every start.
- **The backend:** the service is active, and systemd has not been restarting it. It answers with the version of the code in the clone and listens on `127.0.0.1` only.
- **nginx:** `nginx -t` passes and nginx is active.
- **Through the public address:** the app answers with its Content-Security-Policy, HSTS is sent on HTTPS and never on HTTP, `/api/health` answers through nginx with the right version, the diagram editor is served, and source maps are not.
- **With `--login`:** signing in works, the session cookie is `Secure` on HTTPS and usable on HTTP, and the account is an administrator.

The same checks, by hand:

```bash
curl -fsS http://127.0.0.1:8000/api/health                # the backend itself
curl -fsS http://192.0.2.10:8090/api/health               # through nginx, at the public address
systemctl show -p NRestarts --value turbo-ea-backend      # 0 = no restarts since it started
```

Both `curl` commands answer `{"status":"ok","version":"…"}` with the same version as `/opt/turbo-ea/src/VERSION`. `-f` makes `curl` fail on an error status, so an error page does not pass for an answer.

**The installation is complete when** `verify.sh --login` ends with `Everything checked is working`. That means the backend is ready, it stays up, it can be reached through nginx, and an administrator can sign in. Then try these in the browser:

| Check | Proves |
|---|---|
| Create a card, reload the page, open the card again. | The backend and database work. |
| Open the card in two browser tabs, change it in one, and watch the other update. | The live-update stream passes through nginx and any proxy in front. |
| Create a diagram, add a shape and save. | The diagram editor is served correctly. |
| Upload an attachment to a card, then download it. | The `data` folder is writable. |

## Recovering administrator access { #recovering-administrator-access }

When nobody can sign in as an administrator, because of a forgotten password, a locked account, or a database whose administrator is not the bootstrap address:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/cli.sh list-admins
sudo /opt/turbo-ea/src/deploy/bare-metal/reset-admin-password.sh --email admin@example.org
```

For that one account, the command:

- sets the new password, using the app's own password rules (at least 10 characters, an uppercase letter and a digit) and its own hashing;
- makes the account an administrator;
- switches it to password sign-in and reactivates it;
- clears failed sign-in attempts and any lock.

The account keeps its history, and the change is written to the **Security & admin** log as a password reset. It changes nothing else: no other account, no setting, no table. The backend can keep running. `--create` makes a new administrator when no account has that address. For scripts, `--password-stdin` reads the password from one line of standard input. The password is never taken from the command line and never printed.

It runs `python -m app.cli reset-admin-password` from the backend's environment with the settings file loaded. Other ways back in are on [Operations & Upgrades](operations.md#recovering-administrator-access): another administrator, or the emailed reset link.

## Moving an earlier installation { #moving-an-earlier-installation }

Earlier installs kept the code in `/opt/turbo-ea/backend` and the settings in `/opt/turbo-ea/.env`, or ran from a Docker Compose folder. This guide's layout keeps the code in `/opt/turbo-ea/src` and the settings in `/etc/turbo-ea/turbo-ea.env`. Moving between the two keeps the database, its contents and its credentials, and the secret key.

!!! danger "The running backend hides a broken settings file"
    A running process keeps the settings it was started with. A new settings file full of placeholders goes unnoticed until the next restart. The backend then fails with `SECRET_KEY must be set…` or `password authentication failed for user "turboea"`, and the old settings may no longer be at hand. Carry the settings over and check them **before** restarting anything.

1. **Back up**, with the earlier install's settings file. `--as-postgres` needs no password, so it works whatever state the settings are in:

    ```bash
    sudo TURBO_EA_SRC=/opt/turbo-ea /root/turbo-ea-check/deploy/bare-metal/backup.sh \
        --as-postgres --env-file /opt/turbo-ea/.env
    ```

    `TURBO_EA_SRC=/opt/turbo-ea` points the script at the earlier layout, so it backs up `/opt/turbo-ea/backend/data`. The clone in `/root/turbo-ea-check` is the one from step 0. The backup folder holds the database dump, the `data` folder, the settings file and the code revision, readable by root only. Note its path.

2. **Install the new layout** with steps 1 to 4: packages, the account and the clone, the database step (which leaves an existing database and role untouched), and the backend's environment. Skip the `\password` command in step 3: the role keeps its current password, and the settings file already has it.

3. **Carry the settings over.** First a preview, which lists every setting and what will happen to it, without showing any value:

    ```bash
    sudo /opt/turbo-ea/src/deploy/bare-metal/migrate-config.sh --from /opt/turbo-ea/.env
    ```

    | Action | When |
    |---|---|
    | `take` | The new file lacks the setting or still holds a placeholder or the example's value, and the old file has a real value: `SECRET_KEY`, `POSTGRES_*`, `ALLOWED_ORIGINS`, SMTP and SSO settings. |
    | `keep` | The new file already has a real value. `DIFFERS` marks a setting where the old file disagrees: decide which is right and edit the new file. |
    | `skip` | `RESET_DB`, `RESET_NORA_DEMO` and the `SEED_*` sample-data switches are never carried. Neither are Docker Compose settings (`HOST_PORT`, `NGINX_*`) or a `POSTGRES_HOST` that names a Compose service (`db`). |

    Then write it:

    ```bash
    sudo /opt/turbo-ea/src/deploy/bare-metal/migrate-config.sh --from /opt/turbo-ea/.env --apply
    ```

    The current `/etc/turbo-ea/turbo-ea.env`, if any, is backed up to `/etc/turbo-ea/backups/` (mode 600) first. The merged file is written as `root:turboea`, mode 640, and then checked with `check-config --database`. Review `ALLOWED_ORIGINS` and `TURBO_EA_BACKEND_PORT`: the public port may change with the move.

4. **Copy the data folder.** Attachments, installed extensions and transfer bundles are files, not database rows:

    ```bash
    sudo rsync -a /opt/turbo-ea/backend/data/ /opt/turbo-ea/src/backend/data/
    sudo chown -R turboea:turboea /opt/turbo-ea/src/backend/data
    ```

5. **Stop the earlier backend**, so that it releases its port, and keep it from starting at boot. `preflight.sh` lists its unit or process. For example:

    ```bash
    sudo systemctl disable --now turbo-ea.service     # the earlier unit's name
    ```

6. **Start the new backend** as in [Start the backend](#start-the-backend), then continue with steps 6 to 9.

Leave `/opt/turbo-ea/backend` and `/opt/turbo-ea/.env` in place until the new install has run for a while. They are the way back: restart the earlier unit after stopping the new one. Afterwards, keep a copy of the old settings file with your backups, because it holds the secret key.

## Moving from a demonstration to real use { #moving-from-a-demonstration-to-real-use }

Switching the `SEED_*` switches off stops new sample data, but it does not remove what is already there. `RESET_NORA_DEMO` is not a clean-up either. It deletes only the core NORA sample cards (with their relations), the sample statement of architecture work, the sample improvement opportunity and the sample program progress, and then seeds them again on the same start. These stay behind after it:

- the validated sample landscapes and the landscape and viewpoint top-ups;
- the strategy house and maturity assessments;
- the reference models and the principles and standards catalogue;
- sample risks, compliance findings and decisions;
- web portals;
- executive dashboard history and the benefits register;
- governance decisions;
- the demo accounts;
- everything `SEED_DEMO`, `SEED_BPM`, `SEED_PPM` and `SEED_SECURITY` added.

See what a database holds, without changing anything:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/cli.sh demo-data-report
```

It lists the framework profile, the sample-data seeders that have run on this database, how many core NORA sample cards are present, and how many accounts use the demo address domains.

**The supported way to real use is a new, empty database.** Sample records cannot be told apart from an organisation's own reliably: a name, a type or an email domain can match real records too. Deleting by pattern can remove real work. So:

1. Keep the demonstration database as it is. It stays available for training and as a fallback.
2. Create a new database with the step 3 commands, using another name. Replace `turboea` with `turboea_prod` in the two `datname` and `CREATE DATABASE` lines and in `\c`.
3. Back up the settings file, then set `POSTGRES_DB=turboea_prod` and switch every `SEED_*` and `RESET_*` setting to `false` (the "Organisation" settings in [Framework and sample data](#framework-and-sample-data)). Keep `SECRET_KEY`.
4. Run `sudo /opt/turbo-ea/src/deploy/bare-metal/build-backend.sh --restart`. The backend creates the schema and applies the framework profile. The bootstrap settings create the first administrator, because the new database has none.
5. Re-enter the instance settings (SSO, email, the App Base URL) under **Admin → Settings**: they belong to the database.

If real work has already been entered into a demonstration database, move it rather than deleting around it: export it with [Workspace Transfer](workspace-transfer.md) and review what the export contains before importing it into the new database, or re-create it in the new database. Do not use `RESET_DB` for this: it deletes everything, real work included.

## Stopping a restart loop { #stopping-a-restart-loop }

When the backend fails on a configuration error, systemd retries five times in ten minutes and then gives up, marking the unit `failed`. To stop retrying sooner, and to find the cause:

```bash
sudo systemctl stop turbo-ea-backend                    # stops the loop
sudo journalctl -u turbo-ea-backend -n 60 --no-pager    # the error, without a pager
sudo /opt/turbo-ea/src/deploy/bare-metal/cli.sh check-config --database
```

Fix what `check-config` reports, then start again. `build-backend.sh --restart` also clears systemd's `failed` state:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/build-backend.sh --restart
```

Without `--no-pager`, `systemctl` and `journalctl` show long output in a pager: press `q` to leave it, and `Ctrl+C` to stop `journalctl -f`.

Never work around a start-up failure by setting `ENVIRONMENT=development`: that turns off the production checks, including the one that refuses a known secret key.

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

A backup has four parts, and `backup.sh` takes all of them into one folder that only root can read:

1. **The database** (`db.dump`, `pg_dump` custom format).
2. **The `data` folder** (`data.tar.gz`): attachments, installed extensions and transfer bundles that are not in the database.
3. **The settings file**: it holds `SECRET_KEY`, without which a restored database cannot read its stored secrets.
4. **The code revision** (`commit`, `VERSION`): what a rollback returns to.

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/backup.sh               # with the settings file's credentials
sudo /opt/turbo-ea/src/deploy/bare-metal/backup.sh --as-postgres # as the local superuser, no password needed
```

It prints the folder, `/var/backups/turbo-ea/<date-time>/`. A nightly run, keeping 14 days:

```bash
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * root /opt/turbo-ea/src/deploy/bare-metal/backup.sh --as-postgres > /var/log/turbo-ea-backup.log 2>&1
50 2 * * * root find /var/backups/turbo-ea -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
CRON
```

Copy the backups to another machine as well; a backup on the same disk does not survive the disk. They contain the secret key and every record, so keep them as protected as the server.

Test a restore before real data goes in, and periodically after that, into a scratch database:

```bash
B=/var/backups/turbo-ea/YYYY-MM-DD-HHMMSS
sudo -u postgres createdb turboea_restore_test
sudo cat "$B/db.dump" | sudo -u postgres pg_restore -d turboea_restore_test
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

To restore for real, follow [Rolling back](#rolling-back) with the backup you want. More on recovery in [Operations & Upgrades](operations.md#rollback-and-recovery).

## Upgrading { #upgrading }

An upgrade moves the clone to the latest code on `main`, rebuilds what depends on it, and restarts the backend. The app is unavailable for a few minutes, so pick a quiet time.

**How the database is upgraded.** On each start, the backend compares the database's schema revision with the code's. When the code is newer, it applies the missing schema steps before it serves requests (see [How upgrades work](operations.md#how-upgrades-work-alembic-migrations)). That is automatic and one-way:

- **There is no automatic downgrade.** Older code does not undo the schema changes, and must not run on a database that newer code has upgraded. `check-config --database` refuses to start in that case: `at revision …, which this code does not know`.
- **Going back means restoring the database** from the backup taken before the upgrade, together with the code and the `data` folder. Checking out older code alone does not roll the schema back.
- **Back up before every upgrade.** `build-backend.sh --restart` does it by itself when the schema is about to change, before it restarts anything.

### Before you start

See which version is installed, what the database is at, which version is available, and what changed in between:

```bash
cd /opt/turbo-ea/src
alias tgit='sudo -u turboea env HOME=/opt/turbo-ea git -C /opt/turbo-ea/src'
cat VERSION                                        # installed code
sudo /opt/turbo-ea/src/deploy/bare-metal/cli.sh check-config --database | grep schema
tgit fetch origin
tgit show origin/main:VERSION                      # available
tgit log --oneline HEAD..origin/main
tgit diff HEAD..origin/main -- CHANGELOG.md | less # q leaves the pager
```

git runs as `turboea` because it owns the clone; run as root, git refuses with `detected dubious ownership`. If `git log` lists nothing, the installation is already up to date. Otherwise read the changelog entries for every version in between before going on, especially any that mention the settings file or the nginx site.

### 1. Back up

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/backup.sh
```

Note the folder it prints: a rollback needs it. `build-backend.sh --restart` takes another backup by itself when the schema changes, but a backup taken now also covers the code revision that is running before the pull.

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

`build-backend.sh --restart` checks the settings and the database first, so a problem stops the upgrade while the old version is still running. It backs up when the schema is about to change, then restarts. It waits while the backend upgrades the database, for up to ten minutes, and stops early if the service fails. Last, it checks that the new version answers and stays up. The DrawIO step downloads only when the project moved to a new DrawIO version.

The unit file and the settings example change from time to time. Compare and update them:

```bash
sudo -u turboea git -C /opt/turbo-ea/src diff HEAD@{1} -- deploy/bare-metal/turbo-ea-backend.service deploy/bare-metal/turbo-ea.env.example
```

A changed unit file is installed again as in step 5, followed by `sudo systemctl daemon-reload` and `build-backend.sh --restart`. New settings in the example are copied by hand into `/etc/turbo-ea/turbo-ea.env`. The existing file is never replaced.

When the release notes mention a change to the nginx site, run `install-nginx-site.sh` again with the same options as at install time. A copy of the previous site is kept in `/etc/nginx/turbo-ea-backups/`.

### 4. Check

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/verify.sh --url https://ea.example.org --login admin@example.org
```

Reload the site with Ctrl+F5 and confirm the version in the user menu.

### When the database upgrade fails

The backend stops, and systemd gives up after five attempts. The log names the failing step:

```bash
sudo systemctl stop turbo-ea-backend
sudo journalctl -u turbo-ea-backend -n 120 --no-pager | grep -iE 'upgrading|alembic|error'
sudo /opt/turbo-ea/src/deploy/bare-metal/cli.sh check-config --database | grep schema
```

Then choose one:

- **Fix the cause and start again.** Typical causes are a full disk, a database role that does not own the database (`check-config` warns about the owner), or a missing PostgreSQL extension. Run `build-backend.sh --restart` again: the upgrade starts again from the revision the database is at.
- **Return to the previous version** with [Rolling back](#rolling-back), using the backup taken before the upgrade.

Do not edit the `alembic_version` table by hand, and do not set `RESET_DB`.

### Rolling back the frontend only

When the new frontend misbehaves but the backend is fine:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/build-frontend.sh --rollback
```

It swaps `html.previous` (and `drawio.previous`) back into place. Run it again to undo the rollback.

### Rolling back { #rolling-back }

!!! warning "Roll back with the backup, never with older code alone"
    Older code must never run against a database that newer code has already upgraded. Restore the database, the `data` folder and the code together, from the same backup.

With `B` set to the backup folder:

```bash
B=/var/backups/turbo-ea/YYYY-MM-DD-HHMMSS
sudo systemctl stop turbo-ea-backend

sudo -u postgres dropdb turboea
sudo -u postgres createdb -O turboea turboea
sudo cat "$B/db.dump" | sudo -u postgres pg_restore -d turboea
sudo rm -rf /opt/turbo-ea/src/backend/data
sudo tar -xzf "$B/data.tar.gz" -C /opt/turbo-ea/src/backend

sudo -u turboea env HOME=/opt/turbo-ea git -C /opt/turbo-ea/src checkout "$(sudo cat "$B/commit")"
sudo /opt/turbo-ea/src/deploy/bare-metal/build-backend.sh --restart --skip-backup
sudo /opt/turbo-ea/src/deploy/bare-metal/build-frontend.sh
```

The settings file is not restored, because rollbacks rarely need it. If it was changed since the backup, `$B/turbo-ea.env` holds the earlier copy. `git checkout` of a commit leaves the clone on that fixed commit. Run `sudo -u turboea git -C /opt/turbo-ea/src checkout main` before the next upgrade so `git pull` works again.

## Changing the setup later

| Change | How |
|---|---|
| **Switch from HTTP to HTTPS** | Place the certificate as in [step 7](#https), run `install-nginx-site.sh --mode https …`, change `ALLOWED_ORIGINS` and the **App Base URL** to the `https://` address, and run `build-backend.sh --restart`. Users sign in again, because the old cookie was issued for HTTP. Remove the HTTP port from the firewall if nothing else needs it. |
| **Renew the certificate** | Replace the two files, then run `install-nginx-site.sh` again with the same options. It checks the new certificate before nginx reloads. |
| **Change the public port** | Run `install-nginx-site.sh` with the new `--port`, update `ALLOWED_ORIGINS` and the **App Base URL**, and run `build-backend.sh --restart`. |
| **Change the backend port** | Set `TURBO_EA_BACKEND_PORT` in the settings file, run `build-backend.sh --restart`, then run `install-nginx-site.sh` again so nginx follows. |
| **Resume an interrupted install** | Run `preflight.sh`, then repeat from the first step whose **Check** does not pass. Every step keeps what earlier runs created: the account, the clone, the database, the settings file and the `.venv`. |
| **nginx no longer starts** | `sudo nginx -t` names the file and line. The previous Turbo EA site is in `/etc/nginx/turbo-ea-backups/`; copy it back over `/etc/nginx/sites-available/turbo-ea`, or simply run `install-nginx-site.sh` again. |

## Troubleshooting { #troubleshooting }

Start with these two. Each `FAIL` line names what to look at, and neither prints a password or a key:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/validate-config.sh
sudo /opt/turbo-ea/src/deploy/bare-metal/verify.sh --url <address>
```

| Symptom | Cause and fix |
|---|---|
| The backend restarts again and again, or `systemctl status` shows `failed` | A configuration or database error. See [Stopping a restart loop](#stopping-a-restart-loop). Read the log with `journalctl -u turbo-ea-backend -n 60 --no-pager`. |
| `RuntimeError: SECRET_KEY must be set to a strong random value in production` | `SECRET_KEY` is one of the known placeholders. Length does not matter: the example's placeholder is 77 characters. On an existing install, restore the previous key from the earlier settings file or a backup: a new key signs everyone out and makes stored secrets unreadable. On a new install, generate one as in step 5. Do not switch to `ENVIRONMENT=development`. |
| `password authentication failed for user "turboea"` (`InvalidPasswordError`) | `POSTGRES_PASSWORD` does not match the role's password, usually because it is still a placeholder after a new settings file was created. Restore the working value from the earlier settings file (`migrate-config.sh`) rather than changing the role's password. Resetting the role's password is the last resort, and the database itself is never recreated for this. |
| `database "turboea" does not exist` | `POSTGRES_DB` or `POSTGRES_PORT` points at the wrong database or cluster; `preflight.sh` lists the clusters and their ports. |
| `Connection refused` or a timeout connecting to PostgreSQL | PostgreSQL is not running, or `POSTGRES_HOST`/`POSTGRES_PORT` are wrong. `check-config --database` reports this separately from a wrong password. |
| `PermissionError: … /home/turboea/.postgresql/postgresql.key` | The backend ran with a `HOME` it cannot read. The unit file in this guide sets `HOME=/opt/turbo-ea`. Install the current unit file (step 5), or add the line with `sudo systemctl edit turbo-ea-backend`. It is a file-permission problem: do not turn off TLS (`POSTGRES_SSLMODE=disable`) and do not add client certificates for it. |
| `/api/health` reports an older version than `/opt/turbo-ea/src/VERSION` | An earlier Turbo EA install holds the backend port. `build-backend.sh --restart` and `verify.sh` name the process. Stop and disable that old service, or give this one another `TURBO_EA_BACKEND_PORT`. |
| The bootstrap administrator cannot sign in; the log shows `auth.login.failed` with `unknown_user` | The database already had an administrator, so the bootstrap settings were ignored, and no account has that address. List the real administrators with `cli.sh list-admins` and use [`reset-admin-password.sh`](#recovering-administrator-access). |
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
