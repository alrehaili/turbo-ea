#!/usr/bin/env bash
# Install or update the backend's Python environment, as the service account.
#
#   sudo deploy/bare-metal/build-backend.sh             # install / update
#   sudo deploy/bare-metal/build-backend.sh --restart   # ... then restart and wait for health
#
# Safe to run again at any time: it reuses .venv, never touches the database
# or backend/data's contents, and stops at the first failure.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

restart=no
case "${1:-}" in
--restart) restart=yes ;;
"") ;;
*) die "usage: $0 [--restart]" ;;
esac

require_root
require_command runuser
require_command python3 "install python3 and python3-venv (guide, step 1)"

info "Checking Python"
python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' ||
    die "Python 3.11 or later is required; found $(python3 --version 2>&1)"
python3 -c 'import ensurepip, venv' 2>/dev/null ||
    die "the venv module is missing: sudo apt install python3-venv"
ok "$(python3 --version)"

prepare_service_home
require_owned_source
backend="$TURBO_EA_SRC/backend"
cd "$backend"

info "Python environment in $backend/.venv"
if [ ! -x .venv/bin/python ]; then
    as_service python3 -m venv .venv
    ok "created"
else
    ok "reusing the existing environment"
fi
as_service .venv/bin/python -m pip install --quiet --upgrade pip
info "Installing the backend and its dependencies (pip install .)"
as_service .venv/bin/python -m pip install --quiet --disable-pip-version-check .
ok "installed"

info "Data folder"
# Attachments, extensions and transfer bundles live here. Created if missing,
# never emptied; the service's ReadWritePaths= points at it.
if [ ! -d data ]; then
    as_service mkdir data
fi
chown "$TURBO_EA_USER:$(service_group)" data
chmod 750 data
ok "$backend/data belongs to $TURBO_EA_USER"

info "Checking the code loads"
version="$(as_service .venv/bin/python -c 'import app.main; from app.config import APP_VERSION; print(APP_VERSION)')" ||
    die "the backend does not import; see the error above"
ok "backend $version loads"

if [ "$restart" = yes ]; then
    port="$(backend_port)"
    info "Restarting $TURBO_EA_SERVICE on port $port"
    # Something else on the port (an older Turbo EA, another app) would make
    # the restart fail with "address already in use", or worse, answer in
    # its place. Only this service's own process may hold it.
    main_pid="$(systemctl show -p MainPID --value "$TURBO_EA_SERVICE" 2>/dev/null || echo 0)"
    users="$(port_users "$port")"
    if [ -n "$users" ] && { [ "$main_pid" = 0 ] || [[ "$users" != *"($main_pid)"* ]]; }; then
        die "port $port is held by $users, not by $TURBO_EA_SERVICE.
       Stop that program, or move the backend: set TURBO_EA_BACKEND_PORT in
       $TURBO_EA_ENV_FILE, then rerun install-nginx-site.sh and this script."
    fi
    systemctl restart "$TURBO_EA_SERVICE"
    if ! wait_for_url "http://127.0.0.1:$port/api/health" 600; then
        journalctl -u "$TURBO_EA_SERVICE" -n 40 --no-pager >&2 || true
        die "the backend did not answer on port $port; the log above says why"
    fi
    health="$(curl -fsS "http://127.0.0.1:$port/api/health")"
    case "$health" in
    *"\"$version\""*) ok "healthy: $health" ;;
    *) die "port $port answers with $health, but this code is $version: another backend is answering" ;;
    esac
fi
