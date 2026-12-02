#!/usr/bin/env bash
# Validate the backend's configuration before starting or restarting it.
# Changes nothing, prints no password or key.
#
#   sudo deploy/bare-metal/validate-config.sh                  # settings + database
#   sudo deploy/bare-metal/validate-config.sh --no-database    # settings only
#
# Checks, with the backend's own code and the settings file loaded exactly as
# systemd loads it:
#   * the settings file: present, owned root:turboea, not readable by others;
#   * SECRET_KEY: set and not a known placeholder (whatever its length);
#   * POSTGRES_PASSWORD: not a placeholder; POSTGRES_SSLMODE valid;
#   * ALLOWED_ORIGINS: complete scheme://host[:port] origins;
#   * the bootstrap administrator settings, RESET_DB, RESET_NORA_DEMO and the
#     SEED_* sample-data switches;
#   * HOME and backend/data, as the service account sees them;
#   * the backend port: free, or held by this service;
#   * the database (unless --no-database): signs in with the backend's driver
#     and TLS settings, names a wrong password, a missing database or an
#     unreachable server, and compares the schema revision with the code's.
# The same check runs before every start of the service (ExecStartPre=).
# Exit status: 0 when nothing FAILs, 1 otherwise.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

database=(--database)
case "${1:-}" in
--no-database) database=() ;;
"") ;;
*) die "usage: $0 [--no-database]" ;;
esac

require_root
require_command runuser
problems=0

info "Settings file $TURBO_EA_ENV_FILE"
if [ ! -f "$TURBO_EA_ENV_FILE" ]; then
    die "$TURBO_EA_ENV_FILE does not exist (guide, step 5; an earlier install: migrate-config.sh)"
fi
owner="$(stat -c %U:%G "$TURBO_EA_ENV_FILE")"
mode="$(stat -c %a "$TURBO_EA_ENV_FILE")"
if [ "$owner" = "root:$(service_group)" ] && [ "${mode: -1}" = 0 ]; then
    ok "owned by $owner, mode $mode"
else
    fail "owned by $owner, mode $mode; expected root:$(service_group) and no access for others:
       sudo chown root:$(service_group) $TURBO_EA_ENV_FILE && sudo chmod 640 $TURBO_EA_ENV_FILE"
    problems=$((problems + 1))
fi

info "Backend port"
port="$(backend_port)"
users="$(port_users "$port")"
main_pid="$(systemctl show -p MainPID --value "$TURBO_EA_SERVICE" 2>/dev/null || echo 0)"
if [ -z "$users" ]; then
    ok "$port is free"
elif [ "$main_pid" != 0 ] && [[ "$users" == *"($main_pid)"* ]]; then
    ok "$port is held by $TURBO_EA_SERVICE itself"
else
    fail "$port is held by $users, not by $TURBO_EA_SERVICE"
    problems=$((problems + 1))
fi

info "Configuration and database (the backend's own check)"
app_cli check-config ${database[@]+"${database[@]}"} || problems=$((problems + 1))

if [ "$problems" -gt 0 ]; then
    printf '\nDo not start the backend until the FAIL lines above are fixed.\n' >&2
    exit 1
fi
printf '\nThe configuration is valid.\n'
