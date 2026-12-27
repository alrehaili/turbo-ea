#!/usr/bin/env bash
# Rehearse a new production installation with real containers, built from this
# checkout by deploy/docker/: fresh install, restart, container replacement,
# backup, restore into a second new installation.
#
#   scripts/ci/docker-install-check.sh
#
# It uses Compose projects of its own (turboea-check-*), refuses to start when one
# of them already has a volume, and removes only what it created. Other
# installations on the same Docker host are never touched. Needs Docker with
# Compose 2.20 or later, Python 3 and port 18990.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

A=turboea-check-a
B=turboea-check-b
PORT=18990
work="$(mktemp -d)"

for project in "$A" "$B"; do
  if [ -n "$(docker volume ls -q --filter "label=com.docker.compose.project=$project")" ]; then
    echo "Refused: Docker volumes of project $project already exist. Look at them first." >&2
    exit 1
  fi
done

secret() { python3 -c 'import secrets; print(secrets.token_urlsafe(48))'; }
export TURBO_EA_BOOTSTRAP_ADMIN_EMAIL=admin@example.com
TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD="Aa1$(secret)"
export TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD
umask 077
cat > "$work/env" <<ENV
DEPLOY_TAG=install-check
TURBO_EA_PUBLIC_URL=https://ea.example.com
TURBO_EA_HOST_PORT=$PORT
POSTGRES_HOST=db
POSTGRES_DB=turboea
POSTGRES_USER=turboea
POSTGRES_PASSWORD=$(secret)
SECRET_KEY=$(secret)
TURBO_EA_BOOTSTRAP_ADMIN_EMAIL=$TURBO_EA_BOOTSTRAP_ADMIN_EMAIL
TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD=$TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD
ENV

compose() {
  local project=$1
  shift
  docker compose --env-file "$work/env" -p "$project" \
    -f deploy/docker/compose.yml -f deploy/docker/compose.database.yml "$@"
}

finish() {
  local code=$?
  if [ $code -ne 0 ]; then
    for project in "$A" "$B"; do
      compose "$project" ps -a || true
      compose "$project" logs --tail=120 || true
    done
  fi
  # Only these two projects, whose volumes did not exist before this run.
  compose "$A" down -v --remove-orphans >/dev/null 2>&1 || true
  compose "$B" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$work"
  exit $code
}
trap finish EXIT

check() { python3 scripts/ci/install_check.py "$@" --url "http://127.0.0.1:$PORT" --state "$work/state.json"; }
step() { printf '\n== %s\n' "$*"; }

step "Configuration and build"
compose "$A" config --quiet
compose "$A" build

step "Fresh installation, new volumes"
compose "$A" up -d --wait --wait-timeout 300
check fresh --gateway

step "Hardening of the running containers"
for service in backend frontend gateway db; do
  id="$(compose "$A" ps -q "$service")"
  user="$(docker exec "$id" id -u)"
  ports="$(docker port "$id")"
  echo "$service: user $user, published ports: ${ports:-none}"
  test "$user" != 0
  if [ "$service" != gateway ]; then test -z "$ports"; fi
done

step "Restart"
compose "$A" restart
compose "$A" up -d --wait --wait-timeout 300
check same

step "Containers replaced, volumes kept"
compose "$A" down
compose "$A" up -d --wait --wait-timeout 300
check same

step "Backup"
compose "$A" exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$work/db.dump"
docker run --rm -v "${A}_backend_data:/data:ro" -v "$work":/out alpine tar czf /out/data.tgz -C /data .
if compose "$A" logs backend | grep -E '"level": "(ERROR|CRITICAL)"|Traceback'; then
  echo "The backend logged errors." >&2
  exit 1
fi
compose "$A" down

step "Restore into a second new installation"
compose "$B" up -d --wait --wait-timeout 120 db
compose "$B" exec -T db sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "$work/db.dump"
compose "$B" create backend
docker run --rm -v "${B}_backend_data:/data" -v "$work":/in:ro alpine \
  sh -c 'tar xzf /in/data.tgz -C /data && chown -R 1000:1000 /data'
compose "$B" up -d --wait --wait-timeout 300
check same

step "All checks passed"
