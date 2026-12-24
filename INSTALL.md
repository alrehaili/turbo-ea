# Installing Turbo EA 2.81.0 (GovOrg)

A new installation on an empty database. It gets the **GovOrg metamodel 1.5.0**, no sample data and one administrator: the one you name in the settings.

Never point it at the database of another installation.

| Way | Choose it when | Needs |
|---|---|---|
| [A. Linux server](#a-linux-server-without-docker) | Containers are not allowed or not wanted | PostgreSQL 18, Python 3.11 or later, Node.js 24, nginx |
| [B. Docker, built from this repository](#b-docker-built-from-this-repository) | You have a Docker host | Docker with Compose 2.20 or later, an HTTPS reverse proxy |
| [C. Docker, published images](#c-docker-published-images) | Release 2.81.0 has been published | Docker with Compose 2.20 or later |

Ways A and B build from the source, so they work without published images.

## Settings that matter

| Setting | Value |
|---|---|
| `SECRET_KEY` | Generate it once and keep a copy with your backups: `python3 -c "import secrets; print(secrets.token_urlsafe(64))"` |
| `POSTGRES_PASSWORD` | A strong password |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL`, `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | The first administrator. At least 10 characters, one uppercase letter and one digit. Self-registration is off, so without these two nobody can sign in |
| `ALLOWED_ORIGINS` (A, C), `TURBO_EA_PUBLIC_URL` (B, C) | The address people type into the browser, without a trailing slash |
| `SEED_PROFILE` | `govorg`, the default |
| `SEED_DEMO`, `SEED_BPM`, `SEED_PPM`, `SEED_SECURITY`, `RESET_DB` | `false`, the default |

## A. Linux server, without Docker

`<your-account>` is the owner of this repository. Replace `ea.example.org` with your address.

```bash
sudo apt update && sudo apt install -y git
sudo git clone --branch v2.81.0 https://github.com/<your-account>/turbo-ea.git /root/turbo-ea-check
sudo /root/turbo-ea-check/deploy/bare-metal/preflight.sh --port 443
```

Continue when the check says `Nothing blocks the install`. Then follow steps 1 to 8 of [Linux Server (without Docker)](docs/admin/bare-metal.md): packages, account and code, database, backend, settings, frontend, nginx, first sign-in. To install this release and nothing newer, run this once after its step 2:

```bash
sudo -u turboea env HOME=/opt/turbo-ea git -C /opt/turbo-ea/src checkout v2.81.0
```

Finish with the end-to-end check:

```bash
sudo /opt/turbo-ea/src/deploy/bare-metal/verify.sh
```

## B. Docker, built from this repository

```bash
git clone --branch v2.81.0 https://github.com/<your-account>/turbo-ea.git && cd turbo-ea
sudo install -d -m 700 /secure/turbo-ea
sudo install -m 600 deploy/docker/.env.example /secure/turbo-ea/.env.production
sudo nano /secure/turbo-ea/.env.production     # DEPLOY_TAG=2.81.0, POSTGRES_HOST=db and the settings above

COMPOSE="sudo docker compose --env-file /secure/turbo-ea/.env.production -p turboea -f deploy/docker/compose.yml -f deploy/docker/compose.database.yml"
$COMPOSE config --quiet && $COMPOSE build && $COMPOSE up -d
$COMPOSE ps                                    # wait until gateway is healthy
```

Point your HTTPS reverse proxy at `127.0.0.1:18920`. The nginx example and the upgrade steps are in [`deploy/docker/README.md`](deploy/docker/README.md).

## C. Docker, published images

Only after the images of 2.81.0 are published. If the packages are private, run `docker login ghcr.io` first.

```bash
git clone --branch v2.81.0 https://github.com/<your-account>/turbo-ea.git && cd turbo-ea
cp .env.example .env && chmod 600 .env
nano .env                                      # TURBO_EA_TAG=2.81.0 and the settings above
docker compose pull && docker compose up -d
```

## After the first start

1. `/api/health` answers `{"status":"ok","version":"2.81.0"}`.
2. Sign in as the administrator. **Administration > Metamodel** shows GovOrg 1.5.0, and the inventory is empty.
3. Empty `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` in the settings and restart. It is used only while there is no administrator.
4. Set the name of your organization in **Settings > Organization**.
5. Create the users. Give the assessment roles to different people: the one who prepares, the one who reviews and the one who approves. An administrator does not get these rights automatically.
6. Set up the daily backup: database, `data` folder and `SECRET_KEY`.

Forgotten administrator password: `sudo deploy/bare-metal/reset-admin-password.sh` (A), or `docker compose exec backend python -m app.cli reset-admin-password --email <address>` with your Compose arguments (B, C).
