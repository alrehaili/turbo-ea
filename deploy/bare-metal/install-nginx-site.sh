#!/usr/bin/env bash
# Install the Turbo EA nginx site from one of the two templates, safely.
#
#   sudo deploy/bare-metal/install-nginx-site.sh --mode http  --port 8090 --server-name 192.0.2.10
#   sudo deploy/bare-metal/install-nginx-site.sh --mode https --port 443  --server-name ea.example.org \
#        --cert /etc/ssl/turbo-ea/fullchain.pem --key /etc/ssl/turbo-ea/privkey.pem [--redirect-port 80]
#
# What it does, in order, stopping at the first problem:
#   1. checks every value (ports, server name, paths) before using it;
#   2. in HTTPS mode, checks the certificate and key: readable, not expired,
#      belonging together, issued for the server name;
#   3. checks the chosen ports are free or already nginx's (ss, not service
#      names: a port can be held by a process systemd does not know about);
#   4. renders the template and refuses to go on if any placeholder is left;
#   5. backs up an existing Turbo EA site to /etc/nginx/turbo-ea-backups/;
#   6. installs the site and links it idempotently (an existing link is
#      replaced, an existing file is backed up first);
#   7. runs "nginx -t" and, if it fails, puts the previous site back;
#   8. checks no OTHER enabled nginx site listens on a port held by another
#      program (nginx would then pass "nginx -t" but fail to start);
#   9. reloads nginx when it runs, starts it when it does not, and checks it
#      is active afterwards.
# It never stops other services and never removes other nginx sites.
#
# --render-only FILE writes the rendered configuration and exits; it needs
# neither root nor nginx (used by CI and the tests).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/bare-metal/lib.sh
. "$SCRIPT_DIR/lib.sh"

usage() {
    sed -n '2,7p' "$0" | sed 's/^# \{0,1\}//'
    cat <<'EOF'

Options:
  --mode http|https       required
  --port N                port nginx listens on (default 80 for http, 443 for https)
  --server-name NAME      host name or IP users type; "_" accepts any (default "_")
  --backend-port N        backend port (default: TURBO_EA_BACKEND_PORT in the env file, else 8000)
  --cert FILE --key FILE  certificate chain and private key (https)
  --redirect-port N       https only: also send plain HTTP on this port to HTTPS
  --default-server        make this the default site for its port
  --no-ipv6               do not listen on IPv6 (automatic when the host has no IPv6)
  --site-name NAME        file name of the site (default turbo-ea)
  --render-only FILE      write the rendered configuration to FILE and stop
EOF
}

mode="" port="" server_name="_" backend="" cert="/etc/ssl/turbo-ea/fullchain.pem"
key="/etc/ssl/turbo-ea/privkey.pem" redirect_port="" default_server="" ipv6="auto"
site="turbo-ea" render_only=""

while [ $# -gt 0 ]; do
    case "$1" in
    --mode) mode="${2:-}"; shift 2 ;;
    --port) port="${2:-}"; shift 2 ;;
    --server-name) server_name="${2:-}"; shift 2 ;;
    --backend-port) backend="${2:-}"; shift 2 ;;
    --cert) cert="${2:-}"; shift 2 ;;
    --key) key="${2:-}"; shift 2 ;;
    --redirect-port) redirect_port="${2:-}"; shift 2 ;;
    --default-server) default_server=" default_server"; shift ;;
    --no-ipv6) ipv6="no"; shift ;;
    --site-name) site="${2:-}"; shift 2 ;;
    --render-only) render_only="${2:-}"; shift 2 ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
    esac
done

# --- 1. Values -------------------------------------------------------------
case "$mode" in
http) [ -n "$port" ] || port=80 ;;
https) [ -n "$port" ] || port=443 ;;
*) usage >&2; die "--mode must be http or https" ;;
esac
[ -n "$backend" ] || backend="$(backend_port)"
valid_port "$port" || die "--port must be a number from 1 to 65535, got '$port'"
valid_port "$backend" || die "the backend port must be a number from 1 to 65535, got '$backend'"
[ "$port" != "$backend" ] || die "nginx and the backend cannot share port $port"
if [ -n "$redirect_port" ]; then
    [ "$mode" = https ] || die "--redirect-port only applies to --mode https"
    valid_port "$redirect_port" || die "--redirect-port must be a port number, got '$redirect_port'"
    [ "$redirect_port" != "$port" ] || die "--redirect-port must differ from --port"
fi
# Host names, IPv4/IPv6 addresses, "*.example.org" or "_", separated by
# spaces. Anything else is refused, so no value can break the configuration.
read -r -a names <<<"$server_name"
for name in "${names[@]}"; do
    [[ "$name" =~ ^(_|\*\.[A-Za-z0-9.-]+|[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?|\[[0-9A-Fa-f:.]+\])$ ]] ||
        die "--server-name '$name' is not a host name, an IP address or '_'"
done
[ -n "$server_name" ] || die "--server-name must not be empty"
[[ "$site" =~ ^[A-Za-z0-9._-]+$ ]] || die "--site-name may hold letters, digits, '.', '_' and '-' only"
for path in "$TURBO_EA_WEB_ROOT" "$cert" "$key"; do
    [[ "$path" =~ ^/[A-Za-z0-9._/-]+$ ]] || die "'$path' must be an absolute path without spaces"
done
if [ "$ipv6" = auto ]; then
    if [ -f /proc/net/if_inet6 ]; then ipv6=yes; else ipv6=no; fi
fi

# --- 4. Render --------------------------------------------------------------
template="$SCRIPT_DIR/nginx-turbo-ea-$mode.conf.template"
[ -r "$template" ] || die "template $template is missing"
first_name="${server_name%% *}"
public_suffix=":$port"
if { [ "$mode" = http ] && [ "$port" = 80 ]; } || { [ "$mode" = https ] && [ "$port" = 443 ]; }; then
    public_suffix=""
fi

render() {
    local text
    text="$(cat "$template")"
    if [ -z "$redirect_port" ]; then
        text="$(printf '%s\n' "$text" | sed '/^# BEGIN redirect$/,/^# END redirect$/d')"
    fi
    if [ "$ipv6" = no ]; then
        text="$(printf '%s\n' "$text" | grep -v '# ipv6$')"
    fi
    # Bash substitution, not sed: no value can be mistaken for sed syntax.
    text="${text//@@LISTEN_PORT@@/$port}"
    text="${text//@@DEFAULT_SERVER@@/$default_server}"
    text="${text//@@SERVER_NAME@@/$server_name}"
    text="${text//@@BACKEND_PORT@@/$backend}"
    text="${text//@@WEB_ROOT@@/$TURBO_EA_WEB_ROOT}"
    text="${text//@@TLS_CERT@@/$cert}"
    text="${text//@@TLS_KEY@@/$key}"
    text="${text//@@REDIRECT_PORT@@/$redirect_port}"
    text="${text//@@PUBLIC_PORT_SUFFIX@@/$public_suffix}"
    if grep -q '@@' <<<"$text"; then
        die "placeholders left unfilled: $(grep -o '@@[A-Z_]*@@' <<<"$text" | sort -u | tr '\n' ' ')"
    fi
    printf '%s\n' "$text"
}

if [ -n "$render_only" ]; then
    render >"$render_only"
    exit 0
fi

require_root
require_command nginx "install it first (guide, step 1)"
require_command ss

# --- 2. Certificate ---------------------------------------------------------
if [ "$mode" = https ]; then
    info "Checking the certificate"
    require_command openssl
    [ -r "$cert" ] || die "certificate $cert not found; place the chain there or pass --cert"
    [ -r "$key" ] || die "private key $key not found; place it there or pass --key"
    openssl x509 -in "$cert" -noout 2>/dev/null || die "$cert is not a PEM certificate"
    openssl x509 -in "$cert" -noout -checkend 0 >/dev/null || die "$cert has expired"
    openssl x509 -in "$cert" -noout -checkend 2592000 >/dev/null ||
        warn "$cert expires within 30 days"
    cert_key="$(openssl x509 -in "$cert" -noout -pubkey | openssl sha256)"
    key_key="$(openssl pkey -in "$key" -pubout 2>/dev/null | openssl sha256)" ||
        die "cannot read the private key $key"
    [ "$cert_key" = "$key_key" ] || die "$key is not the private key of $cert"
    if [ "$first_name" != _ ]; then
        if [[ "$first_name" =~ ^[0-9.]+$ || "$first_name" == \[* ]]; then
            check=(-checkip "${first_name//[\[\]]/}")
        else
            check=(-checkhost "$first_name")
        fi
        openssl x509 -in "$cert" -noout "${check[@]}" 2>/dev/null | grep -q 'does match' ||
            warn "$cert is not issued for $first_name; browsers will reject it"
    fi
    ok "certificate and key belong together and are valid"
fi

# --- 3. Ports -----------------------------------------------------------------
info "Checking ports"
ports=("$port")
[ -n "$redirect_port" ] && ports+=("$redirect_port")
for p in "${ports[@]}"; do
    users="$(port_users "$p")"
    if [ -z "$users" ]; then
        if port_in_use "$p"; then
            die "port $p is in use but ss cannot name the program; run as root, or choose another --port"
        fi
        ok "port $p is free"
    elif [[ "$users" =~ ^(nginx\([0-9]+\) ?)+$ ]]; then
        ok "port $p is already nginx's ($users)"
    else
        die "port $p is used by: $users
       Choose another port with --port (and change nothing on the other program),
       or put Turbo EA behind the existing web server (guide: 'Behind an existing reverse proxy')."
    fi
done

# --- 5./6. Install -------------------------------------------------------------
if [ -d /etc/nginx/sites-available ] && [ -d /etc/nginx/sites-enabled ]; then
    target="/etc/nginx/sites-available/$site"
    link="/etc/nginx/sites-enabled/$site"
else
    target="/etc/nginx/conf.d/$site.conf"
    link=""
fi
backups=/etc/nginx/turbo-ea-backups
stamp="$(date +%Y%m%d-%H%M%S)"
rendered="$(mktemp)"
trap 'rm -f "$rendered"' EXIT
render >"$rendered"

info "Installing $target"
previous=""
if [ -e "$target" ]; then
    if cmp -s "$rendered" "$target"; then
        ok "$target is already up to date"
    else
        install -d -m 755 "$backups"
        previous="$backups/$(basename "$target").$stamp"
        cp -p "$target" "$previous"
        ok "backed up the previous site to $previous"
    fi
fi
install -m 644 "$rendered" "$target"
moved_link=""
if [ -n "$link" ]; then
    if [ -L "$link" ]; then
        ln -sfn "$target" "$link"
    elif [ -e "$link" ]; then
        install -d -m 755 "$backups"
        moved_link="$backups/$(basename "$link").enabled-file.$stamp"
        mv "$link" "$moved_link"
        warn "$link was a file, not a link; moved it to $moved_link"
        ln -s "$target" "$link"
    else
        ln -s "$target" "$link"
    fi
    ok "enabled as $link"
fi

restore() {
    if [ -n "$previous" ]; then
        cp -p "$previous" "$target"
        warn "restored the previous site from $previous"
    else
        rm -f "$target"
        [ -n "$link" ] && rm -f "$link"
        [ -n "$moved_link" ] && mv "$moved_link" "$link"
        warn "removed the new site again"
    fi
}

# --- 7. Syntax ----------------------------------------------------------------
info "Testing the nginx configuration (nginx -t)"
if ! test_output="$(nginx -t 2>&1)"; then
    printf '%s\n' "$test_output" >&2
    restore
    die "nginx -t failed; nothing was reloaded. The lines above name the file and line."
fi
ok "syntax is valid"

# --- 8. Other sites on ports held by other programs ---------------------------
# "nginx -t" checks syntax only; binding the ports happens when nginx starts.
# Ubuntu's own "default" site listens on 80, so with Apache on 80 nginx would
# fail to start even though this site uses another port.
conflicts=""
while read -r file p; do
    [ "$file" = "$target" ] && continue
    users="$(port_users "$p")"
    if [ -n "$users" ] && ! [[ "$users" =~ ^(nginx\([0-9]+\) ?)+$ ]]; then
        conflicts+="    $file listens on $p, which $users holds"$'\n'
    fi
done < <(nginx -T 2>/dev/null | awk '
    /^# configuration file / { file = $4; sub(/:$/, "", file); next }
    $1 == "listen" {
        addr = $2; sub(/;$/, "", addr)
        n = split(addr, part, ":"); port = part[n]
        if (port ~ /^[0-9]+$/) print file, port
    }' | sort -u)
if [ -n "$conflicts" ]; then
    die "other enabled nginx sites listen on ports another program holds:
$conflicts       nginx could not start. The Turbo EA site is installed and valid; disable those
       sites yourself if they are not needed (for Ubuntu's placeholder page:
       sudo rm /etc/nginx/sites-enabled/default), then run this script again."
fi

# --- 9. Apply -----------------------------------------------------------------
if systemctl is-active --quiet nginx; then
    info "Reloading nginx"
    systemctl reload nginx
else
    info "Starting nginx"
    systemctl enable --now nginx || true
fi
sleep 1
if ! systemctl is-active --quiet nginx; then
    systemctl status nginx --no-pager -l >&2 || true
    journalctl -u nginx -n 20 --no-pager >&2 || true
    die "nginx is not running; the lines above say why (often 'Address already in use')"
fi
ok "nginx is active"

scheme="$mode"
host="$first_name"
[ "$host" = _ ] && host="SERVER-IP"
info "Done. Turbo EA should answer at $scheme://$host$public_suffix/"
printf '  Check it with: sudo %s/verify.sh --url %s://%s%s\n' "$SCRIPT_DIR" "$scheme" "$host" "$public_suffix"
