# Docker deployment built from this repository

This folder runs Turbo EA on any Docker host, built from **this checkout**, so
the fork's changes (GovOrg metamodel, administrator-only accounts and so on) are
included. The root `docker-compose.yml` is different: it pulls the images this
repository has published. Do not combine the two.

Three containers are built from the root `Dockerfile`, plus a database:

```text
Browser -- HTTPS --> your reverse proxy (nginx, Apache, Caddy, Traefik ...)
                         |
                         +-- HTTP --> gateway  (127.0.0.1:18920 on the host)
                                         |-- /api/* --> backend:8000 --> PostgreSQL
                                         +-- SPA / DrawIO --> frontend:8080
```

Files in this folder:

| File | Use |
| --- | --- |
| `compose.yml` | The application: backend, frontend and gateway. Always used. |
| `compose.database.yml` | Adds a dedicated PostgreSQL container. Use this **or** the next one. |
| `compose.external-db.yml` | Connects the backend to a PostgreSQL container you already run. |
| `compose.coolify.yml` | A copy of `compose.yml` for [Coolify](#coolify) only. Plain Docker never uses it. |
| `.env.example` | Template for the settings file. |

## Install on a Docker host

You need a Linux host with Docker Engine and Docker Compose v2.20 or later
(`docker compose version`), a domain name pointing at the host, and a reverse
proxy on the host that terminates HTTPS. Turbo EA only listens on
`127.0.0.1`; the reverse proxy is what the internet reaches.

### 1. Get the code

```sh
git clone https://github.com/<your-account>/turbo-ea.git
cd turbo-ea
```

Every command below runs from this repository root.

### 2. Write the settings file

Keep the settings file **outside the checkout** so it is never committed or
built into an image:

```sh
sudo mkdir -p /secure/turbo-ea
sudo cp deploy/docker/.env.example /secure/turbo-ea/.env.production
sudo chmod 600 /secure/turbo-ea/.env.production
```

Edit it and fill in at least:

| Variable | Value |
| --- | --- |
| `DEPLOY_TAG` | The revision you are building: the output of `git rev-parse --short HEAD` |
| `TURBO_EA_PUBLIC_URL` | Your HTTPS address, e.g. `https://ea.example.com` (no path, no trailing slash) |
| `POSTGRES_HOST` | `db` |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Name, user and a strong password for the new database |
| `SECRET_KEY` | `python3 -c "import secrets; print(secrets.token_urlsafe(64))"` |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL`, `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | The first administrator (password: 10+ characters with an uppercase letter and a digit) |

Self-registration is off in this build: the first administrator is created
from the two `TURBO_EA_BOOTSTRAP_ADMIN_*` values on the first start of an empty
database. Keep `SECRET_KEY` stable and backed up: replacing it signs everyone
out and makes encrypted settings (SSO and SMTP secrets) unreadable.

### 3. Build and start

To keep the commands short, set the shared arguments once in your shell:

```sh
ENV=/secure/turbo-ea/.env.production
COMPOSE="docker compose --env-file $ENV -p turboea -f deploy/docker/compose.yml -f deploy/docker/compose.database.yml"

$COMPOSE config --quiet     # checks the settings; prints nothing when they are complete
$COMPOSE build
$COMPOSE up -d
$COMPOSE ps                 # wait until gateway shows "healthy"
```

The first build takes several minutes (it builds the frontend and fetches DrawIO).
On first start the backend creates the database schema, the GovOrg metamodel and
the first administrator. Keep the project name (`-p turboea`) the same in every
command so the containers, network and volumes are found again.

### 4. Point your reverse proxy at it

Forward your HTTPS site to `http://127.0.0.1:18920` (or the
`TURBO_EA_HOST_PORT` you set). The proxy must not buffer the event stream and
must accept uploads of 20 MB. For nginx, inside your existing HTTPS `server`
block:

```nginx
location / {
    proxy_pass http://127.0.0.1:18920;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_http_version 1.1;
    proxy_buffering off;          # live updates (server-sent events)
    proxy_read_timeout 1h;
    client_max_body_size 20m;     # attachment upload limit
}
```

Redirect plain HTTP to HTTPS and send HSTS at this proxy; the gateway behind it
handles the application's own security headers.

Client IP addresses: to see real visitor addresses in the audit log instead of
the proxy's, set `NGINX_TRUSTED_PROXIES` to the address your proxy's
connections arrive from inside Docker, usually the Compose network's gateway:

```sh
docker network inspect turboea_application -f '{{(index .IPAM.Config 0).Gateway}}'
```

Leaving it empty is safe; addresses are then all the proxy's. Never set it to
`0.0.0.0/0` or a whole private range.

### 5. Sign in

Open your HTTPS address and sign in with the bootstrap administrator. Then
remove `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` from the settings file (it is only
read while the database has no administrator) and run `$COMPOSE up -d` again.

Forgotten administrator password:

```sh
$COMPOSE exec backend python -m app.cli reset-admin-password --email admin@example.com
```

### Upgrade

```sh
git pull
# set DEPLOY_TAG in the settings file to the new: git rev-parse --short HEAD
$COMPOSE build
$COMPOSE up -d
```

The backend migrates the database on start. Back up first (next section), and
never use `down -v`: it deletes the volumes that hold your data.

### Back up

Three things together make a complete backup: the database, the `backend_data`
volume (uploads, extensions, exports) and the settings file (it holds
`SECRET_KEY`).

```sh
$COMPOSE exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > turboea-$(date +%F).dump
docker run --rm -v turboea_backend_data:/data -v "$PWD":/out alpine \
  tar czf /out/turboea-data-$(date +%F).tgz -C /data .
```

### Restore

Into a **new, empty** installation of the same release, with the same settings
file (the same `SECRET_KEY`). Never restore over a database you still need.

```sh
$COMPOSE up -d --wait db
$COMPOSE exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < turboea-DATE.dump
$COMPOSE create backend     # creates the data volume
docker run --rm -v turboea_backend_data:/data -v "$PWD":/in alpine \
  sh -c 'tar xzf /in/turboea-data-DATE.tgz -C /data && chown -R 1000:1000 /data'
$COMPOSE up -d
```

Restore the database before the backend starts for the first time: on an empty
database the backend creates its own tables, and the restore would then collide
with them. Rehearse this once before the first real data goes in.

### Demo data

The sample landscape needs the standard metamodel: on an empty install, set
`SEED_PROFILE=togaf` and `SEED_DEMO=true` before the first start. The seeders run once per install.
`RESET_DB=true` drops **every table on every start**: set it for one start,
then set it back to `false`. All these flags default to `false`.

## Use an existing PostgreSQL container instead

If PostgreSQL already runs in a container on a private Docker network, replace
`compose.database.yml` with `compose.external-db.yml` in the commands above and
set:

- `POSTGRES_HOST` to the database container's name or network alias (never
  `localhost`),
- `POSTGRES_NETWORK` to that Docker network's name,
- `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` to an existing database
  and user.

Only the backend joins that network. You own that database's backups and
upgrades. Do not combine the two database files.

The dedicated database uses PostgreSQL 18. Do not mount a data directory made by
another PostgreSQL major version.

## Coolify

Coolify reads a single Compose file, so it uses its own copy,
`compose.coolify.yml`. It differs from `compose.yml` in two ways only: build
contexts are `.` (Coolify resolves them from its base directory, the repository
root) and the backend also joins Coolify's external `coolify` network.
`backend/tests/services/test_deploy_docker_compose.py` fails if the two files
drift apart in any other way, so change both together.

Create a Git-based **Docker Compose** resource with:

- Base directory: `/`
- Docker Compose location: `/deploy/docker/compose.coolify.yml`
- Environment variables: the same as the settings file above, entered in the
  resource's environment editor (`POSTGRES_HOST` is the database's alias on the
  `coolify` network).

Assign the HTTPS domain **only to `gateway`, port 8080** (written
`https://YOUR_HOST:8080` in Coolify's domain field; visitors still use port
443). Leave backend and frontend without domains.

**Existing Coolify resources** that point at `/deploy/docker/compose.yml`:
change the Docker Compose location to `/deploy/docker/compose.coolify.yml`
before the next deploy. `compose.yml` no longer joins the `coolify` network or
builds from `.`, so deploying it unchanged on Coolify loses the backend's
connection to anything on that network.

## Reference

### How it is put together

Only the gateway receives traffic. It is the existing nginx image and applies
per-route CSP and security headers, iframe restrictions and embedding
exceptions, upload limits, SSE buffering and timeouts, OAuth discovery routing
and trusted client-IP forwarding. Do not point a domain straight at the
frontend: it loses `/api` routing and those policies. Rate limiting stays in the
backend (`slowapi`). TLS, HTTP-to-HTTPS redirects and HSTS belong to your
reverse proxy.

The gateway writes `X-Forwarded-Proto: https` itself rather than trusting the
incoming value, which keeps cookies `Secure` behind TLS termination, and always
overwrites `X-Real-IP`. It accepts `X-Forwarded-For` only from the hops listed
in `NGINX_TRUSTED_PROXIES`, resolved recursively.

All three images run as non-root users (UID/GID 1000) with every Linux
capability dropped and privilege escalation disabled. Only the gateway publishes
a port, bound to `127.0.0.1:${TURBO_EA_HOST_PORT}` (default `18920`). Backend,
frontend and database ports must never be published. `expose` is descriptive,
not a firewall: keep these networks to these containers.

Password sign-in and OIDC/SSO work as usual. Identity-header authentication
stays off unless `TURBO_EA_PROXY_AUTH_ENABLED` is set with its verification or
shared-secret controls; a reverse proxy alone is not an identity provider.

### Settings

Required (Compose refuses to start with any of them blank): `DEPLOY_TAG`,
`TURBO_EA_PUBLIC_URL`, `POSTGRES_HOST`, `POSTGRES_DB`, `POSTGRES_USER`,
`POSTGRES_PASSWORD`, `SECRET_KEY`, and `POSTGRES_NETWORK` with
`compose.external-db.yml`.

Optional: `TURBO_EA_HOST_PORT` (18920), `POSTGRES_PORT` (5432), `DB_POOL_SIZE`
(20), `DB_MAX_OVERFLOW` (10), `DB_POOL_TIMEOUT` (30),
`ACCESS_TOKEN_EXPIRE_MINUTES` (1440), `BACKEND_MEMORY_LIMIT` (2G),
`FRONTEND_MEMORY_LIMIT` (256M), `GATEWAY_MEMORY_LIMIT` (128M), `SMTP_*`,
`TURBO_EA_EMBED_ALLOWED_ORIGINS`, `NGINX_TRUSTED_PROXIES`, the
`TURBO_EA_PROXY_AUTH_*` controls, `SEED_PROFILE` (`govorg`; `togaf` for the
standard metamodel), the `SEED_*` / `RESET_*` flags and `AI_AUTO_CONFIGURE` (all
`false`).

A variable reaches a container only if `compose.yml` passes it. To give the
backend another setting, add it to the backend's `environment` in a local
Compose override file. Never put secrets in build arguments, frontend
variables, committed Compose files or image tags, and never print a fully
rendered `docker compose config` in CI logs (it contains the secrets; use
`config --quiet`). `.dockerignore` keeps nested `.env*` files, private keys and
runtime data out of the build.

No AI, Ollama or MCP container is included or enabled by this stack.

### Building or replacing one component

`$COMPOSE build backend` (or `frontend`, `gateway`) builds one image;
`$COMPOSE up -d --build --no-deps backend` replaces just that container. The
gateway resolves the backend and frontend at request time, so it picks up a
replaced container without a restart. Keep frontend and backend on the same
revision, and never run two backend upgrades against one database at once.

Without Compose, the same images build from the root:

```sh
docker build --target backend -t turbo-ea-local/backend:SOURCE_REVISION .
docker build --target frontend -t turbo-ea-local/frontend:SOURCE_REVISION .
docker build --target nginx -t turbo-ea-local/gateway:SOURCE_REVISION .
```

Run them on one private network with the hardening and environment shown in
`compose.yml`: `--cap-drop ALL --security-opt no-new-privileges:true`, a named
volume on the backend's `/app/data`, `NGINX_BACKEND_UPSTREAM=http://backend:8000`
and `NGINX_FRONTEND_UPSTREAM=http://frontend:8080` on the gateway, and a
port mapping only on the gateway. Connect the backend to the database network
before its first start.

### Storage and health

Everything the application writes outside the database (uploads, extensions,
workspace transfers, migration snapshots) lives in the `backend_data` volume,
owned by UID 1000. For an existing volume or bind mount, set that ownership
before starting; never solve permissions by running the application as root.

The backend and frontend images carry health checks; the gateway's checks both
`/api/health` and the frontend through itself. `/api/health` also asks the
database: it answers 200 when both work and 503 when the database does not
answer, so the containers show as unhealthy and recover by themselves. Point
your monitoring at it. `/api/health/live` answers as long as the process runs;
use that one for anything that restarts the container.

Before opening an install to users, check: the build succeeds; every container
is healthy; HTTPS redirect and HSTS at the proxy; security headers on the app,
API and DrawIO paths; the sign-in cookie is `HttpOnly`, `SameSite` and `Secure`;
live updates arrive; uploads work; client IPs are right and spoofed forwarding
headers are ignored; no host port on backend or database; data survives
replacing a container.

### Limitations

Python dependencies are version ranges without a lockfile, base image tags can
move, and the Dockerfile's `apk upgrade` takes current packages, so two builds
of the same revision are not byte-identical. For controlled releases, build
once, scan and test, push to your own registry and deploy by image digest.

### Keeping in step with upstream

Only the files in `deploy/docker/` belong to this deployment; it also relies on
the image health checks in the root `Dockerfile` and the exclusions in
`.dockerignore`. After merging upstream changes, check stage names, ports,
health URLs, `/app/data` ownership and any new required backend settings, and
pass new settings through in both `compose.yml` and `compose.coolify.yml`.
