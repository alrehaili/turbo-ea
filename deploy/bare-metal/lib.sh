# shellcheck shell=bash
# Shared settings and helpers for the bare-metal scripts. Sourced, never run.
#
# Every path and name can be overridden from the environment, e.g.
#   sudo TURBO_EA_WEB_ROOT=/srv/turbo-ea deploy/bare-metal/build-frontend.sh

set -euo pipefail

TURBO_EA_USER="${TURBO_EA_USER:-turboea}"
TURBO_EA_HOME="${TURBO_EA_HOME:-/opt/turbo-ea}"
TURBO_EA_SRC="${TURBO_EA_SRC:-$TURBO_EA_HOME/src}"
TURBO_EA_WEB_ROOT="${TURBO_EA_WEB_ROOT:-/var/www/turbo-ea}"
TURBO_EA_ENV_FILE="${TURBO_EA_ENV_FILE:-/etc/turbo-ea/turbo-ea.env}"
TURBO_EA_SERVICE="${TURBO_EA_SERVICE:-turbo-ea-backend}"
TURBO_EA_DEFAULT_BACKEND_PORT=8000

info() { printf '\n==> %s\n' "$*"; }
ok() { printf '  OK    %s\n' "$*"; }
note() { printf '  NOTE  %s\n' "$*"; }
warn() { printf '  WARN  %s\n' "$*" >&2; }
fail() { printf '  FAIL  %s\n' "$*" >&2; }
die() {
    printf '\nERROR: %s\n' "$*" >&2
    exit 1
}

require_root() {
    [ "$(id -u)" -eq 0 ] || die "run this script with sudo"
}

require_command() {
    command -v "$1" >/dev/null 2>&1 || die "'$1' is not installed${2:+: $2}"
}

# Run a command as the service account with a HOME and caches it owns.
# The account's HOME in /etc/passwd may be missing or unwritable (an account
# created before this install, e.g. with HOME=/home/turboea); git, pip and npm
# then fail with EACCES. Setting HOME and the caches explicitly avoids that
# without usermod, which refuses while the backend runs as the account.
# runuser keeps the caller's environment, so variables exported by the caller
# (load_env_file) reach the command without appearing on its command line.
as_service() {
    runuser -u "$TURBO_EA_USER" -- env \
        HOME="$TURBO_EA_HOME" \
        XDG_CACHE_HOME="$TURBO_EA_HOME/.cache" \
        npm_config_cache="$TURBO_EA_HOME/.npm" \
        PIP_CACHE_DIR="$TURBO_EA_HOME/.cache/pip" \
        "$@"
}

service_group() {
    id -gn "$TURBO_EA_USER"
}

# Create a directory owned by the service account, or take over an existing
# one that is not (only the directory itself, never its contents).
ensure_service_dir() {
    local dir="$1" mode="${2:-750}" group
    group="$(service_group)"
    if [ ! -d "$dir" ]; then
        install -d -m "$mode" -o "$TURBO_EA_USER" -g "$group" "$dir"
    elif [ "$(stat -c %U "$dir")" != "$TURBO_EA_USER" ]; then
        warn "$dir was owned by $(stat -c %U:%G "$dir"); giving the directory (not its contents) to $TURBO_EA_USER"
        chown "$TURBO_EA_USER:$group" "$dir"
    fi
}

# The service account's home and its caches, ready for git, pip and npm.
prepare_service_home() {
    getent passwd "$TURBO_EA_USER" >/dev/null ||
        die "the account '$TURBO_EA_USER' does not exist; create it first (guide, step 2)"
    ensure_service_dir "$TURBO_EA_HOME" 750
    ensure_service_dir "$TURBO_EA_HOME/.npm" 750
    ensure_service_dir "$TURBO_EA_HOME/.cache" 750
    ensure_service_dir "$TURBO_EA_HOME/.cache/pip" 750
}

# The clone must belong to the service account: it builds as that account.
require_owned_source() {
    [ -d "$TURBO_EA_SRC/.git" ] || die "no git clone at $TURBO_EA_SRC (guide, step 2)"
    local wrong
    wrong="$(find "$TURBO_EA_SRC" -not -user "$TURBO_EA_USER" -print -quit 2>/dev/null || true)"
    if [ -n "$wrong" ]; then
        die "files in $TURBO_EA_SRC are not owned by $TURBO_EA_USER (first: $wrong).
       Fix it with: sudo chown -R $TURBO_EA_USER:$(service_group) $TURBO_EA_SRC"
    fi
}

# Print one KEY's value from the env file (last one wins, like systemd).
env_value() {
    local key="$1" file="${2:-$TURBO_EA_ENV_FILE}"
    [ -r "$file" ] || return 0
    sed -n "s/^${key}=//p" "$file" | tail -n 1
}

# Export every KEY=value line of the env file into this shell, literally:
# no quote removal and no $ expansion, matching systemd's EnvironmentFile=.
load_env_file() {
    local file="${1:-$TURBO_EA_ENV_FILE}" line key
    [ -r "$file" ] || die "cannot read $file"
    while IFS= read -r line || [ -n "$line" ]; do
        case "$line" in '' | '#'*) continue ;; esac
        key="${line%%=*}"
        [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
        export "$key=${line#*=}"
    done <"$file"
}

backend_dir() {
    printf '%s\n' "$TURBO_EA_SRC/backend"
}

# Run "python -m app.cli ARGS..." as the service account, with the env file
# loaded the way systemd loads it. In a subshell, so the settings (secrets
# included) never reach the calling script's environment.
app_cli() {
    local dir
    dir="$(backend_dir)"
    [ -x "$dir/.venv/bin/python" ] ||
        die "no backend environment at $dir/.venv; run build-backend.sh first"
    (
        load_env_file
        cd "$dir"
        as_service .venv/bin/python -m app.cli "$@"
    )
}

# The service's restart counter; it climbs while systemd restarts a failing
# backend, which "active (running)" alone does not show.
service_restarts() {
    systemctl show -p NRestarts --value "$TURBO_EA_SERVICE" 2>/dev/null || echo 0
}

backend_port() {
    local port
    port="$(env_value TURBO_EA_BACKEND_PORT)"
    printf '%s\n' "${port:-$TURBO_EA_DEFAULT_BACKEND_PORT}"
}

valid_port() {
    [[ "$1" =~ ^[0-9]{1,5}$ ]] && [ "$1" -ge 1 ] && [ "$1" -le 65535 ]
}

# Print the listeners on a TCP port as "process(pid)" words; empty when free.
port_users() {
    local port="$1"
    ss -Htlnp "sport = :$port" 2>/dev/null |
        grep -o 'users:(([^)]*))' |
        grep -o '"[^"]*",pid=[0-9]*' |
        sed 's/"\([^"]*\)",pid=\([0-9]*\)/\1(\2)/' |
        sort -u | tr '\n' ' ' || true
}

port_in_use() {
    [ -n "$(ss -Htln "sport = :$1" 2>/dev/null)" ]
}

# Wait until a URL answers 2xx; return non-zero after the timeout (seconds),
# or as soon as the systemd UNIT (optional third argument) has failed.
wait_for_url() {
    local url="$1" timeout="${2:-120}" unit="${3:-}" waited=0
    until curl -fsS -o /dev/null --max-time 5 "$url" 2>/dev/null; do
        [ "$waited" -ge "$timeout" ] && return 1
        if [ -n "$unit" ] && systemctl is-failed --quiet "$unit"; then
            return 1
        fi
        sleep 2
        waited=$((waited + 2))
    done
}

# Swap a freshly built directory into place, keeping the current one as
# DEST.previous for --rollback. The new tree is root-owned and read-only for
# everyone else: nginx can read it, the service account cannot change it.
deploy_tree() {
    local src="$1" dest="$2"
    shift 2
    [ -f "$src/index.html" ] || die "$src/index.html is missing; the build did not finish"
    install -d -m 755 "$(dirname "$dest")"
    rm -rf "$dest.new"
    rsync -a --delete "$@" "$src/" "$dest.new/"
    chown -R root:root "$dest.new"
    chmod -R u=rwX,go=rX "$dest.new"
    [ -f "$dest.new/index.html" ] || die "copy to $dest.new is incomplete"
    if [ -d "$dest" ]; then
        rm -rf "$dest.previous"
        mv "$dest" "$dest.previous"
    fi
    mv "$dest.new" "$dest"
}

# Put DEST.previous back in place; the replaced tree becomes DEST.previous.
rollback_tree() {
    local dest="$1"
    [ -d "$dest.previous" ] || die "no previous version at $dest.previous"
    rm -rf "$dest.rollback"
    [ -d "$dest" ] && mv "$dest" "$dest.rollback"
    mv "$dest.previous" "$dest"
    [ -d "$dest.rollback" ] && mv "$dest.rollback" "$dest.previous"
    return 0
}
