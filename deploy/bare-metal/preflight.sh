#!/usr/bin/env bash
# Look at a server before installing (or upgrading) Turbo EA on it, without
# changing anything. Run it first, and again whenever something fails.
#
#   sudo deploy/bare-metal/preflight.sh                       # HTTPS on 443
#   sudo deploy/bare-metal/preflight.sh --port 8090           # the public port you plan to use
#   sudo deploy/bare-metal/preflight.sh --port 8090 --backend-port 8010
#
# Every line is OK, NOTE (worth knowing), WARN (check before going on) or
# FAIL (fix before going on). It exits 1 when anything FAILs.
# The server does not have to be empty: other sites, databases and services
# are reported so the install can be fitted around them, never changed.

# "check && ok ... || bad ...": ok and note only print, so the || branch
# runs exactly when the check fails.
# shellcheck disable=SC2015

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

public_port=443
backend_port_arg=""
while [ $# -gt 0 ]; do
    case "$1" in
    --port)
        public_port="${2:-}"
        shift 2
        ;;
    --backend-port)
        backend_port_arg="${2:-}"
        shift 2
        ;;
    *) die "usage: $0 [--port PUBLIC_PORT] [--backend-port PORT]" ;;
    esac
done
valid_port "$public_port" || die "--port must be a number from 1 to 65535"
backend_port_value="${backend_port_arg:-$(backend_port)}"
valid_port "$backend_port_value" || die "--backend-port must be a number from 1 to 65535"

require_root
failures=0
bad() {
    fail "$*"
    failures=$((failures + 1))
}

# Major version of a "x.y.z" string.
major() { printf '%s\n' "${1%%.*}"; }

info "Operating system"
if [ -r /etc/os-release ]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    case "${ID:-}:${VERSION_ID:-}" in
    ubuntu:24.04 | ubuntu:22.04 | debian:12 | debian:13) ok "$PRETTY_NAME" ;;
    *) warn "$PRETTY_NAME: the guide is written for Ubuntu 22.04/24.04 and Debian 12/13; package names may differ" ;;
    esac
else
    warn "cannot read /etc/os-release"
fi
command -v systemctl >/dev/null && ok "systemd present" || bad "systemd is required"

info "CPU, memory and disk"
cpus="$(nproc)"
[ "$cpus" -ge 2 ] && ok "$cpus CPUs" || warn "$cpus CPU: the frontend build will be slow"
mem_mb="$(awk '/MemTotal/ {print int($2 / 1024)}' /proc/meminfo)"
swap_mb="$(awk '/SwapTotal/ {print int($2 / 1024)}' /proc/meminfo)"
if [ "$mem_mb" -ge 4000 ]; then
    ok "${mem_mb} MB memory"
elif [ $((mem_mb + swap_mb)) -ge 4000 ]; then
    warn "${mem_mb} MB memory + ${swap_mb} MB swap: the frontend build needs about 4 GB and will swap"
else
    bad "${mem_mb} MB memory + ${swap_mb} MB swap: the frontend build needs about 4 GB; add memory or swap"
fi
for dir in /opt /var/www /var/lib/postgresql; do
    probe="$dir"
    while [ ! -d "$probe" ]; do probe="$(dirname "$probe")"; done
    free_gb="$(df -Pk "$probe" | awk 'NR == 2 {print int($4 / 1048576)}')"
    [ "$free_gb" -ge 5 ] && ok "$dir: ${free_gb} GB free" || warn "$dir: only ${free_gb} GB free (5 GB or more recommended)"
done

info "Tools"
if command -v python3 >/dev/null; then
    if python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))'; then
        ok "$(python3 --version)"
    else
        bad "$(python3 --version): 3.11 or later is required"
    fi
    python3 -c 'import ensurepip, venv' 2>/dev/null && ok "python3 venv module" ||
        bad "python3-venv is missing: sudo apt install python3-venv"
else
    bad "python3 is not installed"
fi
if command -v node >/dev/null; then
    node_version="$(node --version)"
    [ "$(major "${node_version#v}")" = 24 ] && ok "node $node_version" ||
        warn "node $node_version: the project builds with Node.js 24"
    if command -v npm >/dev/null; then
        npm_version="$(npm --version)"
        [ "$(major "$npm_version")" -ge 11 ] && ok "npm $npm_version" ||
            bad "npm $npm_version cannot read the lock file; Node.js 24 ships npm 11"
    else
        bad "npm is not installed"
    fi
else
    bad "node is not installed (Node.js 24)"
fi
for tool in git rsync curl openssl ss runuser; do
    command -v "$tool" >/dev/null && ok "$tool" || bad "$tool is not installed"
done

info "PostgreSQL"
if command -v psql >/dev/null; then
    ok "$(psql --version)"
else
    note "psql not found: install postgresql, or point the env file at an existing server"
fi
if command -v pg_lsclusters >/dev/null; then
    clusters="$(pg_lsclusters --no-header 2>/dev/null || true)"
    if [ -z "$clusters" ]; then
        note "no local cluster"
    else
        while read -r ver name port status _; do
            note "cluster $ver/$name on port $port: $status"
        done <<<"$clusters"
        [ "$(wc -l <<<"$clusters")" -gt 1 ] &&
            warn "several clusters: set POSTGRES_PORT in the env file to the one Turbo EA should use"
    fi
fi
db_port="$(env_value POSTGRES_PORT)"
db_port="${db_port:-5432}"
if port_in_use "$db_port"; then
    ok "something listens on the database port $db_port ($(port_users "$db_port"))"
else
    note "nothing listens on port $db_port yet"
fi
if command -v psql >/dev/null && id postgres >/dev/null 2>&1; then
    db_name="$(env_value POSTGRES_DB)"
    db_name="${db_name:-turboea}"
    if runuser -u postgres -- psql -p "$db_port" -Atqc \
        "select 1 from pg_database where datname = '$db_name'" 2>/dev/null | grep -q 1; then
        note "database '$db_name' already exists: the install will upgrade it in place, never recreate it"
    fi
fi

info "Service account and folders"
if entry="$(getent passwd "$TURBO_EA_USER")"; then
    account_home="$(cut -d: -f6 <<<"$entry")"
    note "account $TURBO_EA_USER exists (home in /etc/passwd: $account_home)"
    [ "$account_home" != "$TURBO_EA_HOME" ] &&
        note "the scripts set HOME=$TURBO_EA_HOME themselves; no usermod is needed"
    procs="$(pgrep -u "$TURBO_EA_USER" -c 2>/dev/null || true)"
    [ "${procs:-0}" -gt 0 ] && note "$procs process(es) run as $TURBO_EA_USER (an existing install?)"
else
    ok "account $TURBO_EA_USER does not exist yet"
fi
for dir in "$TURBO_EA_HOME" "$TURBO_EA_SRC" "$TURBO_EA_WEB_ROOT" "$(dirname "$TURBO_EA_ENV_FILE")"; do
    if [ -e "$dir" ]; then
        note "$dir exists, owned by $(stat -c %U:%G "$dir")"
    else
        ok "$dir does not exist yet"
    fi
done
if [ -d "$TURBO_EA_SRC/.git" ]; then
    note "clone at $TURBO_EA_SRC: version $(cat "$TURBO_EA_SRC/VERSION" 2>/dev/null || echo unknown)"
fi
if [ -e "$TURBO_EA_ENV_FILE" ]; then
    note "$TURBO_EA_ENV_FILE exists: keep it, its SECRET_KEY decrypts stored secrets"
    case "$(env_value SECRET_KEY)" in
    changeme* | "") warn "SECRET_KEY is still the placeholder" ;;
    esac
    [ "$(env_value RESET_DB)" = true ] && bad "RESET_DB=true in $TURBO_EA_ENV_FILE drops every table on the next start"
fi

info "Earlier installations"
# Layouts used before this guide: the backend directly under the home folder,
# settings in a .env next to it, or a Docker Compose checkout.
legacy_envs=()
for candidate in "$TURBO_EA_HOME/.env" "$TURBO_EA_HOME/backend/.env" "$TURBO_EA_SRC/.env" \
    "$TURBO_EA_SRC/backend/.env" /opt/turbo-ea/.env /opt/turbo-ea/backend/.env; do
    [ -f "$candidate" ] || continue
    [[ " ${legacy_envs[*]} " == *" $candidate "* ]] && continue
    legacy_envs+=("$candidate")
done
legacy_code=""
for candidate in "$TURBO_EA_HOME/backend" /opt/turbo-ea/backend; do
    [ -f "$candidate/app/main.py" ] && legacy_code="$candidate"
done
[ -n "$legacy_code" ] && note "earlier backend code at $legacy_code (not the $TURBO_EA_SRC layout)"
for envf in ${legacy_envs[@]+"${legacy_envs[@]}"}; do
    keys="$(grep -cE '^(export )?[A-Za-z_][A-Za-z0-9_]*=' "$envf" 2>/dev/null || echo 0)"
    warn "earlier settings file $envf ($keys settings): its SECRET_KEY and database credentials are the working ones. Carry them over with migrate-config.sh, never by copying the example file"
done
# A running backend keeps the settings it was started with: a broken settings
# file only shows at its next restart.
while read -r pid; do
    [ -n "$pid" ] || continue
    cwd="$(readlink "/proc/$pid/cwd" 2>/dev/null || echo '?')"
    unit="$(ps -o unit= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
    note "a backend runs as pid $pid in $cwd${unit:+ (unit $unit)}"
done < <(pgrep -f 'uvicorn app.main:app' 2>/dev/null || true)
for unit_file in $(systemctl list-unit-files --no-legend 'turbo*' 2>/dev/null | awk '{print $1}'); do
    [ "$unit_file" = "$TURBO_EA_SERVICE.service" ] && continue
    note "another Turbo EA unit is installed: $unit_file ($(systemctl is-active "$unit_file" 2>/dev/null || true))"
done

if [ -n "$legacy_code" ] || [ ${#legacy_envs[@]} -gt 0 ]; then
    if [ -e "$TURBO_EA_ENV_FILE" ] && [ -d "$TURBO_EA_SRC/.git" ]; then
        kind="migration in progress: both an earlier layout and this guide's layout exist"
    else
        kind="MIGRATION from an earlier layout: back up, then follow 'Moving an earlier installation'"
    fi
elif [ -d "$TURBO_EA_SRC/.git" ] && [ -e "$TURBO_EA_ENV_FILE" ]; then
    if systemctl is-active --quiet "$TURBO_EA_SERVICE" 2>/dev/null; then
        kind="UPGRADE of a running install: follow 'Upgrading'"
    else
        kind="RECOVERY: installed but the backend is not running; run cli.sh check-config --database"
    fi
elif [ -d "$TURBO_EA_SRC/.git" ] || [ -e "$TURBO_EA_ENV_FILE" ]; then
    kind="interrupted install: resume from the first step whose check fails"
else
    kind="FRESH install"
fi
printf '\n  Install type: %s\n' "$kind"

info "Web servers and services"
for unit in nginx apache2 httpd caddy lighttpd "$TURBO_EA_SERVICE" postgresql; do
    if systemctl list-unit-files --no-legend "$unit.service" 2>/dev/null | grep -q "^$unit.service"; then
        note "$unit.service: $(systemctl is-active "$unit" 2>/dev/null || true)"
    fi
done
if command -v nginx >/dev/null; then
    ok "$(nginx -v 2>&1)"
    if [ -d /etc/nginx/sites-enabled ]; then
        sites="$(find /etc/nginx/sites-enabled -mindepth 1 -maxdepth 1 -printf '%f ' 2>/dev/null)"
        [ -n "$sites" ] && note "nginx sites enabled: $sites"
        [ -e /etc/nginx/sites-enabled/default ] &&
            note "nginx's 'default' site listens on 80; install-nginx-site.sh reports it if that collides"
    fi
    nginx -t >/dev/null 2>&1 && ok "nginx -t passes" || warn "nginx -t fails already, before Turbo EA: $(nginx -t 2>&1 | tail -n 1)"
else
    note "nginx not installed yet (sudo apt install nginx)"
fi

info "Ports"
check_port() {
    local port="$1" what="$2" users
    users="$(port_users "$port")"
    if ! port_in_use "$port"; then
        ok "$port free ($what)"
    elif [[ "$users" == *nginx* ]]; then
        note "$port is served by nginx already ($what): fine if it is Turbo EA's own site"
    elif [[ "$what" == backend* ]] && [[ "$users" == *uvicorn* || "$users" == *python* ]]; then
        warn "$port is held by ${users:-a process} ($what): an existing backend? build-backend.sh --restart checks it is this service"
    else
        bad "$port is held by ${users:-another program} ($what): choose another port, do not stop that program"
    fi
}
check_port "$public_port" "public port for nginx"
check_port "$backend_port_value" "backend, 127.0.0.1 only"

info "Internet access (git, npm, pip and the DrawIO download)"
for url in https://github.com https://registry.npmjs.org https://pypi.org; do
    if curl -fsS -o /dev/null --max-time 10 "$url"; then
        ok "$url"
    else
        bad "$url is not reachable (proxy? firewall?)"
    fi
done

if [ "$failures" -gt 0 ]; then
    printf '\n%s problem(s) to fix before installing.\n' "$failures" >&2
    exit 1
fi
printf '\nNothing blocks the install. Read the NOTE and WARN lines above.\n'
