# Turbo EA on a Linux server, without Docker

Scripts and configuration for installing Turbo EA directly on one Linux
server: PostgreSQL, the backend as a systemd service, and nginx serving the
built frontend and the DrawIO editor.

**The step-by-step guide is in the user manual:
[Linux Server (without Docker)](../../docs/admin/bare-metal.md).**
It covers the checks before installing, the database, HTTP and HTTPS,
shared servers, first sign-in, backups, upgrades and troubleshooting.

| File | Purpose |
|---|---|
| [`preflight.sh`](preflight.sh) | Read-only check of the server before installing |
| [`build-backend.sh`](build-backend.sh) | Python environment as the service account; `--restart` restarts and waits for health |
| [`build-frontend.sh`](build-frontend.sh) | Builds and publishes the app and DrawIO; `--rollback` restores the previous version |
| [`install-nginx-site.sh`](install-nginx-site.sh) | Renders, checks, backs up and installs the nginx site for `--mode http` or `--mode https` |
| [`validate-config.sh`](validate-config.sh) | Read-only configuration check before a start: settings file owner and mode, backend port, every setting, database sign-in and schema revision (`app.cli check-config --database`, which also runs as the unit's `ExecStartPre=`) |
| [`verify.sh`](verify.sh) | Read-only end-to-end check of a running install (readiness, nginx, headers, administrator sign-in) |
| [`cli.sh`](cli.sh) | Runs a backend command with the service's settings: `check-config`, `list-admins`, `demo-data-report`, `reset-admin-password` |
| [`backup.sh`](backup.sh) | Database dump, `data` folder, settings file and code revision into a root-only folder |
| [`migrate-config.sh`](migrate-config.sh) | Carries an earlier installation's settings (such as `/opt/turbo-ea/.env`) into the settings file; preview first, `--apply` backs up and writes |
| [`reset-admin-password.sh`](reset-admin-password.sh) | Administrator recovery (`python -m app.cli reset-admin-password`) |
| [`lib.sh`](lib.sh) | Settings and helpers shared by the scripts |
| [`turbo-ea.env.example`](turbo-ea.env.example) | Backend settings, installed as `/etc/turbo-ea/turbo-ea.env` |
| [`turbo-ea-backend.service`](turbo-ea-backend.service) | systemd unit: one uvicorn process on `127.0.0.1:${TURBO_EA_BACKEND_PORT}` |
| [`nginx-turbo-ea-http.conf.template`](nginx-turbo-ea-http.conf.template), [`nginx-turbo-ea-https.conf.template`](nginx-turbo-ea-https.conf.template) | nginx sites, filled in by `install-nginx-site.sh` (templates rather than ready-made `.conf` files: the port, server name, paths and certificate differ per server) |

The scripts assume the repository is cloned to `/opt/turbo-ea/src` and runs
as a `turboea` system account. Every path and name can be overridden from the
environment (`TURBO_EA_USER`, `TURBO_EA_HOME`, `TURBO_EA_SRC`,
`TURBO_EA_WEB_ROOT`, `TURBO_EA_ENV_FILE`, `TURBO_EA_SERVICE`; see `lib.sh`).

## Keeping these files in step with the Docker images

The two nginx templates are hand-written copies of the edge nginx that the
Docker image generates (the entrypoint in the root `Dockerfile`).
`backend/tests/services/test_nginx_headers.py::TestBareMetalSiteMatchesTheEdge`
fails when a Content-Security-Policy here differs from the image's, when a
location loses a security header, when the HTTP template gains HSTS, or when
the upload limits and the event-stream settings drift. The CI job
`deploy-templates-lint` runs shellcheck on the scripts and `nginx -t` on
several rendered variants of both templates.
