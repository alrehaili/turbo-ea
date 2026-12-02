#!/usr/bin/env bash
# Check a running Turbo EA install end to end, without changing anything.
#
#   sudo deploy/bare-metal/verify.sh --url https://ea.example.org
#   sudo deploy/bare-metal/verify.sh --url http://192.0.2.10:8090
#   sudo deploy/bare-metal/verify.sh --url https://ea.example.org --login admin@example.org
#
# --url       the address users type (default: the first ALLOWED_ORIGINS entry)
# --insecure  accept a certificate curl cannot verify (self-signed, internal CA)
# --login     also sign in as this account (asks for the password, never
#             prints it) and check the session cookie and the account's role
#
# Exits 1 when any check FAILs; the FAIL lines say what to look at.

# "check && ok ... || bad ...": ok and note only print, so the || branch
# runs exactly when the check fails.
# shellcheck disable=SC2015

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

url=""
login=""
curl_tls=()
while [ $# -gt 0 ]; do
    case "$1" in
    --url)
        url="${2:-}"
        shift 2
        ;;
    --login)
        login="${2:-}"
        shift 2
        ;;
    --insecure)
        curl_tls=(-k)
        shift
        ;;
    *) die "usage: $0 [--url URL] [--insecure] [--login EMAIL]" ;;
    esac
done

require_root
require_command curl
[ -n "$url" ] || url="$(env_value ALLOWED_ORIGINS | cut -d, -f1)"
url="${url%/}"
[[ "$url" =~ ^https?://[^/]+$ ]] ||
    die "pass --url with the address users type, e.g. http://192.0.2.10:8090"

failures=0
bad() {
    fail "$*"
    failures=$((failures + 1))
}
# Response headers of a URL through nginx (lower-cased names), or nothing.
headers() {
    curl -sS -o /dev/null -D - --max-time 10 "${curl_tls[@]}" "$1" 2>/dev/null | tr -d '\r' |
        sed 's/^\([^:]*\):/\L\1:/'
}
status() {
    curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "${curl_tls[@]}" "$1" 2>/dev/null || true
}

expected="$(cat "$TURBO_EA_SRC/VERSION" 2>/dev/null || echo unknown)"
port="$(backend_port)"

info "Service account and files"
getent passwd "$TURBO_EA_USER" >/dev/null && ok "account $TURBO_EA_USER" || bad "account $TURBO_EA_USER is missing"
wrong="$(find "$TURBO_EA_SRC" -not -user "$TURBO_EA_USER" -print -quit 2>/dev/null || true)"
[ -z "$wrong" ] && ok "$TURBO_EA_SRC belongs to $TURBO_EA_USER" || bad "$wrong is not owned by $TURBO_EA_USER"
[ -x "$TURBO_EA_SRC/backend/.venv/bin/uvicorn" ] && ok "backend environment" || bad "no $TURBO_EA_SRC/backend/.venv (build-backend.sh)"
if runuser -u "$TURBO_EA_USER" -- test -w "$TURBO_EA_SRC/backend/data"; then
    ok "backend/data is writable by $TURBO_EA_USER"
else
    bad "backend/data is missing or not writable by $TURBO_EA_USER (build-backend.sh)"
fi
[ -r "$TURBO_EA_ENV_FILE" ] && ok "$TURBO_EA_ENV_FILE" || bad "$TURBO_EA_ENV_FILE is missing"
case "$(env_value SECRET_KEY)" in
changeme* | "") bad "SECRET_KEY is still the placeholder" ;;
*) ok "SECRET_KEY is set" ;;
esac
[ "$(env_value RESET_DB)" = true ] && bad "RESET_DB=true drops every table on the next start: set it to false"
[ -n "$(env_value TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD)" ] &&
    warn "TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD is still filled in: empty it once you can sign in"

info "Backend"
systemctl is-active --quiet "$TURBO_EA_SERVICE" && ok "$TURBO_EA_SERVICE is active" ||
    bad "$TURBO_EA_SERVICE is not running: journalctl -u $TURBO_EA_SERVICE -n 50"
health="$(curl -fsS --max-time 5 "http://127.0.0.1:$port/api/health" 2>/dev/null || true)"
case "$health" in
*"\"$expected\""*) ok "port $port answers $health" ;;
"") bad "nothing answers http://127.0.0.1:$port/api/health" ;;
*) bad "port $port answers $health, but the code in $TURBO_EA_SRC is $expected: another backend holds the port, or the service was not restarted" ;;
esac
listeners="$(ss -Htln "sport = :$port" 2>/dev/null | awk '{print $4}' | tr '\n' ' ')"
case "$listeners" in
"") ;;
*0.0.0.0* | *"[::]"* | *"*:"*) bad "port $port listens on all addresses ($listeners); it must be 127.0.0.1 only" ;;
*) ok "port $port listens on $listeners only" ;;
esac
if [ -x "$TURBO_EA_SRC/backend/.venv/bin/python" ] && [ -r "$TURBO_EA_ENV_FILE" ]; then
    # In a subshell, so the database settings never reach the rest of this script.
    if (
        load_env_file
        cd "$TURBO_EA_SRC/backend"
        as_service .venv/bin/python -c '
import asyncio
from sqlalchemy import text
from app.database import engine
async def main():
    async with engine.connect() as conn:
        await conn.execute(text("select 1"))
    await engine.dispose()
asyncio.run(main())' >/dev/null 2>&1
    ); then
        ok "the database answers with the env file's settings"
    else
        bad "cannot reach the database with the POSTGRES_* settings in $TURBO_EA_ENV_FILE"
    fi
fi

info "nginx"
nginx -t >/dev/null 2>&1 && ok "nginx -t passes" || bad "nginx -t fails: $(nginx -t 2>&1 | tail -n 1)"
systemctl is-active --quiet nginx && ok "nginx is active" || bad "nginx is not running"

info "Through $url"
page="$(headers "$url/")"
if [[ "$page" == HTTP/*" 200"* ]]; then
    ok "/ answers 200"
else
    bad "/ does not answer 200: $(head -n 1 <<<"$page")"
    [[ "$url" == https://* ]] && [ ${#curl_tls[@]} -eq 0 ] &&
        note "a self-signed or internal certificate needs --insecure here"
fi
grep -q '^content-security-policy:' <<<"$page" && ok "Content-Security-Policy is sent" ||
    bad "no Content-Security-Policy on /: the request is not reaching the Turbo EA site"
if [[ "$url" == https://* ]]; then
    grep -q '^strict-transport-security:' <<<"$page" && ok "HSTS is sent" || bad "no Strict-Transport-Security on HTTPS"
else
    grep -q '^strict-transport-security:' <<<"$page" &&
        bad "Strict-Transport-Security on plain HTTP: browsers would refuse this address later" ||
        ok "no HSTS on plain HTTP"
    warn "plain HTTP: passwords and the session cookie cross the network unencrypted"
fi
api="$(curl -fsS --max-time 10 "${curl_tls[@]}" "$url/api/health" 2>/dev/null || true)"
case "$api" in
*"\"$expected\""*) ok "/api/health through nginx: $api" ;;
"") bad "/api/health does not answer through nginx (backend port in the site: install-nginx-site.sh --backend-port $port)" ;;
*) bad "/api/health through nginx answers $api, expected $expected" ;;
esac
[ "$(status "$url/drawio/index.html")" = 200 ] && ok "/drawio/index.html" ||
    bad "/drawio/index.html does not answer 200 (build-frontend.sh publishes it)"
map="$(find "$TURBO_EA_WEB_ROOT/html/assets" -name '*.js' -print -quit 2>/dev/null || true)"
if [ -n "$map" ]; then
    code="$(status "$url/assets/$(basename "$map").map")"
    [ "$code" = 404 ] && ok "source maps are not served" || bad "/assets/*.map answers $code, expected 404"
fi

if [ -n "$login" ]; then
    info "Signing in as $login"
    read -r -s -p "Password for $login: " password
    echo
    jar="$(mktemp)"
    trap 'rm -f "$jar"' EXIT
    code="$(printf '%s' "$password" |
        python3 -c 'import json, sys; print(json.dumps({"email": sys.argv[1], "password": sys.stdin.read()}))' "$login" |
        curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "${curl_tls[@]}" -c "$jar" \
            -H 'Content-Type: application/json' --data-binary @- "$url/api/v1/auth/login" || true)"
    unset password
    case "$code" in
    200) ok "signed in" ;;
    401) bad "wrong address or password (reset-admin-password.sh sets a new one)" ;;
    403) bad "the account is disabled or not allowed to sign in with a password; reset-admin-password.sh reactivates it" ;;
    423 | 429) bad "the account is locked or rate-limited (HTTP $code); reset-admin-password.sh clears the lock" ;;
    *) bad "sign-in answered HTTP $code" ;;
    esac
    if [ "$code" = 200 ]; then
        # Netscape cookie jar: field 4 is the Secure flag.
        secure="$(awk -F'\t' '!/^#/ || /^#HttpOnly_/ {if (NF >= 7) print $4}' "$jar" | head -n 1)"
        if [[ "$url" == https://* ]]; then
            [ "$secure" = TRUE ] && ok "the session cookie is Secure" ||
                bad "the session cookie is not Secure on HTTPS: nginx must send X-Forwarded-Proto"
        else
            [ "$secure" = FALSE ] && ok "the session cookie works on plain HTTP" ||
                bad "the session cookie is marked Secure on plain HTTP, so browsers drop it: check X-Forwarded-Proto in front of nginx"
        fi
        me="$(curl -fsS --max-time 10 "${curl_tls[@]}" -b "$jar" "$url/api/v1/auth/me" 2>/dev/null || true)"
        case "$me" in
        *'"role":"admin"'* | *'"role": "admin"'*) ok "the account is an administrator" ;;
        "") bad "/api/v1/auth/me rejected the session cookie" ;;
        *) warn "signed in, but the account is not an administrator" ;;
        esac
    fi
fi

if [ "$failures" -gt 0 ]; then
    printf '\n%s check(s) failed.\n' "$failures" >&2
    exit 1
fi
printf '\nEverything checked is working.\n'
