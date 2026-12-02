#!/usr/bin/env bash
# Back up a Turbo EA installation: the database, the data folder, the
# settings file and the exact code revision, into one folder only root can
# read.
#
#   sudo deploy/bare-metal/backup.sh                  # with the settings file's credentials
#   sudo deploy/bare-metal/backup.sh --as-postgres    # as the local "postgres" superuser
#   sudo deploy/bare-metal/backup.sh --env-file /opt/turbo-ea/.env   # an earlier install's settings
#
# Writes /var/backups/turbo-ea/<date-time>/ (TURBO_EA_BACKUP_DIR overrides
# the parent) holding db.dump (pg_dump custom format), data.tar.gz, the
# settings file, commit and VERSION. Prints the folder; a rollback needs it.
#
# --as-postgres dumps through the local superuser and needs no password: use
# it when the settings file's credentials are not (yet) right. It changes
# nothing in the database either way.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

as_postgres=no
env_file="$TURBO_EA_ENV_FILE"
while [ $# -gt 0 ]; do
    case "$1" in
    --as-postgres)
        as_postgres=yes
        shift
        ;;
    --env-file)
        env_file="${2:-}"
        shift 2
        ;;
    *) die "usage: $0 [--as-postgres] [--env-file FILE]" ;;
    esac
done

require_root
require_command pg_dump "install the PostgreSQL client (postgresql-client), same major version as the server or newer"
[ -r "$env_file" ] || die "cannot read $env_file"

dest="${TURBO_EA_BACKUP_DIR:-/var/backups/turbo-ea}/$(date +%F-%H%M%S)"
umask 077
install -d -m 700 -o root -g root "$(dirname "$dest")" "$dest"

info "Database"
db_name="$(env_value POSTGRES_DB "$env_file")"
db_name="${db_name:-turboea}"
if [ "$as_postgres" = yes ]; then
    db_port="$(env_value POSTGRES_PORT "$env_file")"
    runuser -u postgres -- pg_dump -Fc -p "${db_port:-5432}" "$db_name" >"$dest/db.dump" ||
        die "pg_dump as postgres failed; nothing else was backed up ($dest)"
else
    # The credentials travel in the environment of pg_dump alone, never on
    # its command line.
    if ! (
        load_env_file "$env_file"
        export PGHOST="${POSTGRES_HOST:-localhost}" PGPORT="${POSTGRES_PORT:-5432}" \
            PGUSER="${POSTGRES_USER:-turboea}" PGPASSWORD="${POSTGRES_PASSWORD:-}" \
            PGDATABASE="$db_name" PGSSLMODE="${POSTGRES_SSLMODE:-prefer}"
        [ -z "${POSTGRES_SSLROOTCERT:-}" ] || export PGSSLROOTCERT="$POSTGRES_SSLROOTCERT"
        pg_dump -Fc -f "$dest/db.dump"
    ); then
        die "pg_dump failed with the credentials in $env_file (see above).
       On a local cluster, --as-postgres needs no password."
    fi
fi
ok "db.dump ($(du -h "$dest/db.dump" | cut -f1))"

info "Data folder, settings and code revision"
data_dir="$(backend_dir)/data"
if [ -d "$data_dir" ]; then
    tar -czf "$dest/data.tar.gz" -C "$(dirname "$data_dir")" data
    ok "data.tar.gz"
else
    note "no $data_dir to back up"
fi
cp "$env_file" "$dest/$(basename "$env_file")"
ok "$(basename "$env_file") (holds SECRET_KEY: this folder is readable by root only)"
if [ -d "$TURBO_EA_SRC/.git" ]; then
    as_service git -C "$TURBO_EA_SRC" rev-parse HEAD >"$dest/commit"
    cp "$TURBO_EA_SRC/VERSION" "$dest/VERSION" 2>/dev/null || true
    ok "commit $(cut -c1-12 "$dest/commit"), version $(cat "$dest/VERSION" 2>/dev/null || echo unknown)"
fi
chmod -R go= "$dest"

printf '\nBackup written to %s\n' "$dest"
