#!/usr/bin/env bash
# Set a Turbo EA account's password from the server, and make it an active
# administrator again. The supported way back in when nobody can sign in.
#
#   sudo deploy/bare-metal/reset-admin-password.sh --email admin@example.org
#   sudo deploy/bare-metal/reset-admin-password.sh --email admin@example.org --create
#
# It asks for the new password twice and never prints it. The account is
# also unlocked (failed sign-ins cleared), switched to password sign-in and
# reactivated; the change is written to the Security & admin log.
# --create makes a new administrator when no account has that address.
# To pass the password from a script instead: --password-stdin, one line.
#
# It touches only that one account: no tables are dropped, no other user or
# setting changes, and the backend keeps running.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

require_root
require_command runuser
backend="$TURBO_EA_SRC/backend"
[ -x "$backend/.venv/bin/python" ] ||
    die "no backend environment at $backend/.venv; run build-backend.sh first"

# The command reaches the database with the same settings as the service.
load_env_file
cd "$backend"
as_service .venv/bin/python -m app.cli reset-admin-password "$@"
