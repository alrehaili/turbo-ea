#!/usr/bin/env bash
# Run a backend management command as the service account, with the
# settings file loaded exactly as the service loads it.
#
#   sudo deploy/bare-metal/cli.sh check-config --database   # settings + database, no secrets shown
#   sudo deploy/bare-metal/cli.sh list-admins               # the administrator accounts
#   sudo deploy/bare-metal/cli.sh demo-data-report          # what demonstration data is present
#   sudo deploy/bare-metal/cli.sh reset-admin-password --email admin@example.org
#
# "python -m app.cli --help" lists every command. None of them prints a
# password or a key.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

[ $# -gt 0 ] || die "usage: $0 COMMAND [OPTIONS] (check-config, list-admins, demo-data-report, reset-admin-password)"
require_root
require_command runuser
app_cli "$@"
