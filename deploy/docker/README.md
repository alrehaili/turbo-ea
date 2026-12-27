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

## Install on a new server

You need a Linux server with Docker Engine and Compose 2.20 or later
(`docker compose version`), git, about 4 GB of memory and 15 GB of free disk for
the build, and a domain name that points to the server.

Run everything as root (`sudo -i`). Three things live outside the containers:

| Place | Holds |
| --- | --- |
| `/opt/turbo-ea/src` | This repository |
| `/opt/turbo-ea/.env.production` | The settings, with the secrets |
| `/opt/turbo-ea/backups` | The backups. Copy them to another machine as well |

The data itself is in two Docker volumes, `turboea_postgres_data` and
`turboea_backend_data`. Compose creates them on the first start.

### 1. Prepare the directories and get the release

```sh
install -d -m 700 /opt/turbo-ea /opt/turbo-ea/backups
git clone --branch v2.84.1 https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

### 2. Write the settings

```sh
install -m 600 /opt/turbo-ea/src/deploy/docker/.env.example /opt/turbo-ea/.env.production
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 32)|; s|^SECRET_KEY=.*|SECRET_KEY=$(openssl rand -hex 48)|" /opt/turbo-ea/.env.production
nano /opt/turbo-ea/.env.production
```

The second command generates both secrets: run it only once, before the first
start. In the editor, fill in `TURBO_EA_PUBLIC_URL`,
`TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` and `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD`.
Everything else can stay as it is; [Settings](#settings) explains each value.

### 3. Add two commands

`turboea` is `docker compose` with the right files, settings and project name.
`turboea-backup` makes a complete backup. Every step below uses them.

```sh
cat > /usr/local/bin/turboea <<'EOF'
#!/bin/sh
cd /opt/turbo-ea/src && exec docker compose --env-file /opt/turbo-ea/.env.production -p turboea \
  -f deploy/docker/compose.yml -f deploy/docker/compose.database.yml "$@"
EOF
cat > /usr/local/bin/turboea-backup <<'EOF'
#!/bin/sh
set -eu
umask 077
to=/opt/turbo-ea/backups/$(date +%Y-%m-%d-%H%M%S)
mkdir "$to"
turboea exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$to/database.dump"
turboea exec -T db pg_restore --list < "$to/database.dump" > /dev/null
docker run --rm -v turboea_backend_data:/data:ro alpine tar czf - -C /data . > "$to/files.tgz"
cp /opt/turbo-ea/.env.production "$to/settings.env"
echo "Backup complete: $to"
EOF
chmod 755 /usr/local/bin/turboea /usr/local/bin/turboea-backup
```

### 4. Build and start

The images are built from the source; there are none to pull.

```sh
turboea config --quiet
turboea build
turboea up -d --no-build --wait
```

The first command prints nothing when the settings are complete. The build takes
several minutes. On the first start the backend creates the database, the GovOrg
metamodel and your administrator, and no other records.

**Always start with `--no-build`.** A plain `up -d` builds again from whatever is
checked out, under the version name in the settings.

### 5. Verify

```sh
turboea ps
curl -s http://127.0.0.1:18920/api/health
turboea logs backend | grep -E "Installed GovOrg|Created configured"
```

Expected: four containers, all `healthy`; `{"status":"ok","version":"2.84.1"}`;
one line for the metamodel and one for the administrator.

### 6. Put HTTPS in front

The application listens on `127.0.0.1` only. A reverse proxy on the server
receives the visitors. For nginx, with your own certificate:

```nginx
server {
    listen 80;
    server_name ea.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name ea.example.com;
    ssl_certificate     /etc/ssl/turbo-ea/fullchain.pem;
    ssl_certificate_key /etc/ssl/turbo-ea/privkey.pem;
    add_header Strict-Transport-Security "max-age=31536000" always;

    location / {
        proxy_pass http://127.0.0.1:18920;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_http_version 1.1;
        proxy_buffering off;          # live updates (server-sent events)
        proxy_read_timeout 1h;
        client_max_body_size 2g;      # the application applies its own, lower limits
    }
}
```

The gateway sets the application's other security headers. Open only ports 80 and
443 (and SSH) in the firewall.

Then let the application see the visitors' own addresses. Without this, the audit
log shows the proxy, and all visitors share one sign-in limit:

```sh
docker network inspect turboea_application -f '{{(index .IPAM.Config 0).Gateway}}'
```

Put the address it prints in `NGINX_TRUSTED_PROXIES` and run
`turboea up -d --no-build --wait`. Check it again after a `turboea down`, which
removes the network.

### 7. First sign-in

1. Open your address and sign in as the administrator you named. To look before
   HTTPS is ready, run `ssh -L 18920:127.0.0.1:18920 root@SERVER` on your own
   computer and open `http://localhost:18920`.
2. **Administration > Metamodel** shows the installed GovOrg release, and the
   inventory is empty.
3. Empty the password in the settings and apply it. The account keeps working:

   ```sh
   sed -i 's/^TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD=.*/TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD=/' /opt/turbo-ea/.env.production
   turboea up -d --no-build --wait
   ```

4. In **Administration > Settings**, set the organization's name, the e-mail
   server and the **Application Base URL** (your HTTPS address; the links in
   e-mails point to `localhost` until then).
5. Schedule the nightly backup and try a restore before real data goes in:

   ```sh
   echo '15 1 * * * root PATH=/usr/local/bin:/usr/bin:/bin turboea-backup' > /etc/cron.d/turboea-backup
   ```

Forgotten administrator password:

```sh
turboea exec backend python -m app.cli reset-admin-password --email admin@example.com
```

## Settings

The file is `/opt/turbo-ea/.env.production`. After a change, run
`turboea up -d --no-build --wait`: it replaces the containers whose settings
changed, within about a minute. `turboea restart` does **not** read the file again. No
setting needs a rebuild except `DEPLOY_TAG`, which belongs to an
[upgrade](#upgrade).

**Required** (the deployment refuses to start without them)

| Variable | Purpose | Value for production | Needed | Changing it later |
| --- | --- | --- | --- | --- |
| `DEPLOY_TAG` | Names the images | The release, `2.84.1` | Always | With every upgrade; build first |
| `TURBO_EA_PUBLIC_URL` | The address and allowed origin | `https://ea.example.com` | Always | Yes. Also change the Application Base URL in Settings and the redirect address at your SSO provider |
| `POSTGRES_HOST` | Database server | `db` | Always | No |
| `POSTGRES_DB`, `POSTGRES_USER` | Database name and user | `turboea` | Always; they create the database once | No: the existing database keeps its name and user |
| `POSTGRES_PASSWORD` | Database password | `openssl rand -hex 32` | Always; it creates the database once | In the database first, then here (below) |
| `SECRET_KEY` | Signs sessions, encrypts stored secrets | `openssl rand -hex 48` | Always | **Do not.** Everyone is signed out, and the mail, SSO and AI secrets must be entered again |

**First installation only**

| Variable | Purpose | Default | Value for production | Afterwards |
| --- | --- | --- | --- | --- |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | First administrator | empty | Your administrator's address | May stay |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | Their password: 10+ characters, an uppercase letter, a digit | empty | A strong password | **Empty it.** It is ignored once an administrator exists, and never changes an account |
| `SEED_PROFILE` | Metamodel of an empty database | `govorg` | `govorg` | Ignored: a database keeps its metamodel |
| `SEED_DEMO`, `SEED_BPM`, `SEED_PPM`, `SEED_SECURITY` | Sample data | `false` | `false` | Keep `false`. GovOrg refuses them |
| `SEED_SAUDI_EA_CATALOG` | Published principles, standards and sources, once | `false` | `false`, or `true` if you want them | May be set later; runs once |
| `RESET_DB` | **Deletes every table on every start** | `false` | `false` | Keep `false` |

**Optional, permanent, may be changed at any time**

| Variable | Purpose | Default | Advice |
| --- | --- | --- | --- |
| `TURBO_EA_HOST_PORT` | Port on `127.0.0.1` for the proxy | `18920` | Change the proxy too |
| `NGINX_TRUSTED_PROXIES` | Whose `X-Forwarded-For` is believed | empty | The address from step 6. Never `0.0.0.0/0` or a whole private range |
| `TURBO_EA_EMBED_ALLOWED_ORIGINS` | Sites that may frame published diagrams | empty | Only if you embed diagrams |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_TLS` | Mail server | empty, `587`, empty, empty, `noreply@turboea.local`, `true` | Easier in **Administration > Settings**, which takes precedence and has a test button. Microsoft 365 and Google with OAuth are set there only |
| `BACKEND_MEMORY_LIMIT`, `FRONTEND_MEMORY_LIMIT`, `GATEWAY_MEMORY_LIMIT` | Memory limits | `2G`, `256M`, `128M` | Raise the backend's for large imports. The database has no limit |
| `DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_POOL_TIMEOUT` | Database connections, seconds to wait | `20`, `10`, `30` | Keep |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Length of a session | `1440` | `480` for a working day |
| `AI_AUTO_CONFIGURE` | Sets up a bundled Ollama | `false` | Keep: this installation has none. AI is set up in the application |
| `CATALOG_ALLOWED_ORIGINS`, `CATALOG_DEV_HTTP_ORIGINS`, `CATALOG_PRIVATE_ORIGINS` | Limit which OpenMetadata servers may be reached | empty | Only if you use OpenMetadata |
| `TURBO_EA_PROXY_AUTH_*` | Sign-in through an authenticating proxy | off | Not needed for passwords or for SSO set up in the application. The names are in `compose.yml` |
| `POSTGRES_NETWORK`, `POSTGRES_PORT` | Your own database container | unset, `5432` | Only with `compose.external-db.yml`, where the first is required |

A variable that `compose.yml` does not name has no effect. To pass another one to
the backend, add it to `environment` in a Compose override file.

Change the database password in this order, with a new `openssl rand -hex 32`:

```sh
turboea exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\password"'
nano /opt/turbo-ea/.env.production          # the same value in POSTGRES_PASSWORD
turboea up -d --no-build --wait
```

## Upgrade

Read the new entries of `CHANGELOG.md` first. Replace `NEW` with the release, such
as `2.85.0`. The old version keeps running during the build.

```sh
cd /opt/turbo-ea/src
git fetch --tags
git checkout vNEW
DEPLOY_TAG=NEW turboea build

turboea stop gateway backend                # nobody works while the backup is made
turboea-backup                              # note the folder it prints
sed -i 's/^DEPLOY_TAG=.*/DEPLOY_TAG=NEW/' /opt/turbo-ea/.env.production
turboea up -d --no-build --wait
```

The backend migrates the database by itself before it answers. A failed migration
leaves the database as it was, and the backend does not start: read
`turboea logs backend`, then [roll back](#roll-back).

Afterwards check `curl -s http://127.0.0.1:18920/api/health`, sign in, and open
**Administration > Metamodel**. If it offers a new GovOrg release, review the
differences and apply it there; until then the old one keeps working. Compare
`deploy/docker/.env.example` with your settings for new variables.

Never use `turboea down -v`: it deletes the volumes with your data. Keep the
previous release's images until you are satisfied; a rollback needs them.

### What an upgrade keeps

Cards, relations, diagrams, attachments, users, roles, permissions and settings
are only touched by a migration that needs it. For the metamodel:

| Item | Every start | When you apply a new GovOrg release |
| --- | --- | --- |
| Your own card types, relationship types, fields and sections | Kept | Kept |
| Icons, colours, order, layout, other languages, role permissions | Kept | Kept |
| Names, fields, options and rules that GovOrg defines | Set back to the definition. The application does not let you change them, so only an edit made directly in the database is lost | Updated to the new release |
| A field of your own with the same key as a new GovOrg field | Kept | Becomes the GovOrg field; the values on the cards stay |
| Types that GovOrg no longer has | Kept | Kept, with their cards |
| The viewpoint library (not editable) | Refreshed | Refreshed |

Sample data and the first administrator are never created again.

### Roll back

An old version cannot run on a database that a newer one has migrated, so the
version and the database go back **together**. Everything entered after the backup
is lost from the application; the newer database is kept beside it as
`<name>_failed`. Replace `OLD` with the previous release and `FOLDER` with its backup.

```sh
FROM=/opt/turbo-ea/backups/FOLDER
turboea stop gateway backend
cd /opt/turbo-ea/src && git checkout vOLD
cp "$FROM/settings.env" /opt/turbo-ea/.env.production
turboea up -d --no-build --wait db
turboea exec -T db sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE \"$POSTGRES_DB\" RENAME TO \"${POSTGRES_DB}_failed\"" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
turboea exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "$FROM/database.dump"
docker run --rm -i -v turboea_backend_data:/data alpine sh -c 'tar xzf - -C /data && chown -R 1000:1000 /data' < "$FROM/files.tgz"
turboea up -d --no-build --wait
```

Once you no longer need the newer database, remove it:

```sh
turboea exec db sh -c 'dropdb -U "$POSTGRES_USER" "${POSTGRES_DB}_failed"'
```

## Back up and restore

`turboea-backup` writes a folder with the three things a restore needs: the
database (attachments and diagrams included), the data volume (extensions,
workspace exports) and the settings with `SECRET_KEY`.
It can run while people work. Copy the folders to another machine, protect them
like the server itself, and delete old ones.

To restore on a **new, empty** server, do steps 1 and 3 of the installation with
the release the backup was made with, copy the backup folder there, and then:

```sh
FROM=/opt/turbo-ea/backups/FOLDER
install -m 600 "$FROM/settings.env" /opt/turbo-ea/.env.production
turboea build
turboea up -d --no-build --wait db
turboea exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "$FROM/database.dump"
turboea create --no-build backend
docker run --rm -i -v turboea_backend_data:/data alpine sh -c 'tar xzf - -C /data && chown -R 1000:1000 /data' < "$FROM/files.tgz"
turboea up -d --no-build --wait
```

Restore the database **before** the backend's first start: on an empty database the
backend creates its own tables, and the restore would collide with them. To go
back on the same server, use [Roll back](#roll-back).

## Use an existing PostgreSQL container instead

If PostgreSQL already runs in a container on a private Docker network, replace
`compose.database.yml` with `compose.external-db.yml` in `/usr/local/bin/turboea`,
use your own database backup in place of the `db` lines, and set:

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

### Secrets

Never put secrets in build arguments, frontend variables, committed Compose files or
image tags, and never print a fully rendered `docker compose config` in CI logs (it
contains the secrets; use `config --quiet`). `.dockerignore` keeps nested `.env*`
files, private keys and runtime data out of the build.

No AI, Ollama or MCP container is included or enabled by this stack.

### Building or replacing one component

`turboea build backend` (or `frontend`, `gateway`) builds one image;
`turboea up -d --no-build --no-deps backend` replaces just that container. The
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

Everything the application writes outside the database (extensions,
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
