#!/usr/bin/env bash
# Build the frontend and the DrawIO editor as the service account, then
# publish them to the web root without ever leaving it half-written.
#
#   sudo deploy/bare-metal/build-frontend.sh               # build and publish both
#   sudo deploy/bare-metal/build-frontend.sh --skip-drawio # the app only
#   sudo deploy/bare-metal/build-frontend.sh --rollback    # put the previous version back
#
# A failed "npm ci" or build stops the script before anything is published:
# the site keeps serving what it served before. Each publish keeps the
# replaced version as <web root>/html.previous (and drawio.previous), which
# --rollback swaps back. Source maps are not published.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

drawio=yes
rollback=no
for arg in "$@"; do
    case "$arg" in
    --skip-drawio) drawio=no ;;
    --rollback) rollback=yes ;;
    *) die "usage: $0 [--skip-drawio] [--rollback]" ;;
    esac
done

require_root

if [ "$rollback" = yes ]; then
    info "Rolling back the published frontend"
    rollback_tree "$TURBO_EA_WEB_ROOT/html"
    ok "html: previous version restored"
    if [ -d "$TURBO_EA_WEB_ROOT/drawio.previous" ]; then
        rollback_tree "$TURBO_EA_WEB_ROOT/drawio"
        ok "drawio: previous version restored"
    fi
    note "No nginx reload is needed; browsers pick it up on the next page load."
    exit 0
fi

require_command runuser
require_command rsync "sudo apt install rsync"
require_command node "install Node.js 24 (guide, step 1)"
require_command npm

info "Checking Node.js and npm"
node_major="$(node -p 'process.versions.node.split(".")[0]')"
npm_major="$(npm --version | cut -d. -f1)"
[ "$npm_major" -ge 11 ] ||
    die "npm $(npm --version) cannot read this lock file; install Node.js 24, which ships npm 11"
if [ "$node_major" != 24 ]; then
    warn "Node.js $(node --version) found; the project builds and tests with Node.js 24"
fi
ok "node $(node --version), npm $(npm --version)"

prepare_service_home
require_owned_source
frontend="$TURBO_EA_SRC/frontend"
cd "$frontend"

info "Installing npm packages (npm ci)"
# npm 11 may warn that esbuild's install script was not run. That is not an
# error: esbuild's binary comes from its platform package, and the script
# only re-checks it. Do not approve install scripts wholesale to silence it.
as_service npm ci --no-audit --no-fund ||
    die "npm ci failed; nothing was published. The npm error above names the cause."

info "Building (type check, then bundle)"
# "Some chunks are larger than 500 kB" is a size notice from the bundler,
# not a failure.
as_service env NODE_OPTIONS=--max-old-space-size=4096 npm run build ||
    die "the build failed; nothing was published. The published site is unchanged."
[ -f dist/index.html ] || die "dist/index.html is missing after the build"
compgen -G "dist/assets/*.js" >/dev/null || die "dist/assets holds no JavaScript after the build"
ok "build complete"

info "Publishing to $TURBO_EA_WEB_ROOT/html"
deploy_tree "$frontend/dist" "$TURBO_EA_WEB_ROOT/html" --exclude '*.map'
ok "published (previous version kept as html.previous)"

if [ "$drawio" = yes ]; then
    info "DrawIO editor"
    staging="$TURBO_EA_HOME/drawio-build"
    as_service bash "$TURBO_EA_SRC/scripts/e2e/install-drawio.sh" "$staging" ||
        die "the DrawIO download or preparation failed; the published editor is unchanged"
    deploy_tree "$staging" "$TURBO_EA_WEB_ROOT/drawio"
    ok "published (previous version kept as drawio.previous)"
fi

info "Done"
note "Browsers load the new version on their next page load (Ctrl+F5 to force it)."
