#!/usr/bin/env bash
# Carry the working settings of an earlier installation into
# /etc/turbo-ea/turbo-ea.env, without copying placeholders over real values
# or destructive flags into the new file.
#
#   sudo deploy/bare-metal/migrate-config.sh --from /opt/turbo-ea/.env           # preview
#   sudo deploy/bare-metal/migrate-config.sh --from /opt/turbo-ea/.env --apply   # write
#
# The preview lists every key and what will happen to it ("take" from the old
# file, "keep" the new file's, "skip"), never a value. --apply backs the
# current file up to /etc/turbo-ea/backups/ (mode 600) first, then writes the
# merged file as root:turboea, mode 640. Rules, from app/services/env_migration.py:
#   * SECRET_KEY, POSTGRES_* and the rest come from the old file wherever the
#     new one is missing them or still holds a placeholder or the example's value;
#   * a real value already in the new file is kept, and a disagreement reported;
#   * RESET_DB, RESET_NORA_DEMO and the SEED_* demo switches are never carried;
#   * Docker Compose-only settings (HOST_PORT, NGINX_*, POSTGRES_HOST=db) are left out.
# After --apply, it runs check-config against the merged file.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

require_root
dir="$(backend_dir)"
[ -x "$dir/.venv/bin/python" ] ||
    die "no backend environment at $dir/.venv; run build-backend.sh first"

apply=no
for arg in "$@"; do
    [ "$arg" = --apply ] && apply=yes
done
case " $* " in
*" --from "*) ;;
*) die "usage: $0 --from OLD_ENV_FILE [--apply]   (the target is TURBO_EA_ENV_FILE, $TURBO_EA_ENV_FILE)" ;;
esac
case " $* " in
*" --to "*) die "set TURBO_EA_ENV_FILE instead of --to, so the ownership and check apply to the same file" ;;
esac

install -d -m 750 -o root -g "$(service_group)" "$(dirname "$TURBO_EA_ENV_FILE")"
# Runs as root: the old file is often readable by root only. It imports the
# backend's code but opens no database connection.
(cd "$dir" && .venv/bin/python -m app.cli migrate-env --to "$TURBO_EA_ENV_FILE" "$@")

if [ "$apply" = yes ]; then
    chown root:"$(service_group)" "$TURBO_EA_ENV_FILE"
    chmod 640 "$TURBO_EA_ENV_FILE"
    info "Checking the merged settings"
    app_cli check-config --database ||
        die "the merged file still has problems (above); fix them before restarting the backend"
fi
