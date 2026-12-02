# Turbo EA on a Linux server, without Docker

Configuration files for installing Turbo EA directly on one Linux server:
PostgreSQL, the backend as a systemd service, and nginx serving the built
frontend and the DrawIO editor.

**The full step-by-step guide is in the user manual:
[Linux Server (without Docker)](../../docs/admin/bare-metal.md).**
Follow it rather than these files alone; it covers the database, the
build, first sign-in, backups, upgrades and troubleshooting.

| File | Installed as | Purpose |
|---|---|---|
| [`turbo-ea.env.example`](turbo-ea.env.example) | `/etc/turbo-ea/turbo-ea.env` | Backend settings, read by systemd |
| [`turbo-ea-backend.service`](turbo-ea-backend.service) | `/etc/systemd/system/turbo-ea-backend.service` | Runs one uvicorn process on `127.0.0.1:8000` |
| [`nginx-turbo-ea.conf`](nginx-turbo-ea.conf) | `/etc/nginx/sites-available/turbo-ea` | HTTPS, security headers, `/api/`, `/drawio/` and the app |

The paths in these files assume the repository is cloned to
`/opt/turbo-ea/src` and runs as a `turboea` system account.

## Keeping these files in step with the Docker images

`nginx-turbo-ea.conf` is a hand-written copy of the edge nginx that the
Docker image generates (the entrypoint in the root `Dockerfile`).
`backend/tests/services/test_nginx_headers.py::TestBareMetalSiteMatchesTheEdge`
fails when a Content-Security-Policy here differs from the image's, when a
location loses a security header, or when the upload limits and the
event-stream settings drift. Change a policy in the `Dockerfile`, and the
test points at the line to update here.
