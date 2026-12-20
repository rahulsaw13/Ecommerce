#!/usr/bin/env bash
# =============================================================================
# new_erp_tenant.sh — onboard a new DukanSarthi ERP subdomain tenant
#
# Automates what was done by hand for mahalaxmimobiles.dukaansarthi.com:
#   1. Verify DNS A record points at this server
#   2. Add the subdomain to both server_name lists (port 80 + 443) in the
#      shared nginx config, test, reload
#   3. Expand the shared Let's Encrypt cert (keeps all existing domains)
#   4. Activate the company in the DB:
#        user_front: verification_required=0, mfa_verified=1, status=active,
#                    validity_days, accounting_type, domain_name (append)
#        user_front_subscription: outlet_limit / user_limit
#        company_setting: allowTypesense / allowContactTypesense (copied)
#
# PREREQUISITES (not automated — do these first):
#   a. Company signed up via "Try Dukaansarthi" (creates user_front + roles,
#      report settings, financial year … too much to replicate in SQL)
#   b. Hostinger DNS: A record  <subdomain>  ->  <this server IP>, TTL 300
#
# Run ON THE SERVER as root:   sudo bash new_erp_tenant.sh
# Dry run (no changes):        sudo bash new_erp_tenant.sh --dry-run
# =============================================================================
set -euo pipefail

DRY_RUN=0
[[ "${1:-}" == "--dry-run" ]] && DRY_RUN=1

LOG="/var/log/new_erp_tenant_$(date +%Y%m%d_%H%M%S).log"
exec > >(tee -a "$LOG") 2>&1

red()   { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
bold()  { printf '\033[1m%s\033[0m\n' "$*"; }
die()   { red "ERROR: $*"; exit 1; }
step()  { echo; bold "==> $*"; }

# ask VAR "Prompt" "default"
ask() {
  local __var=$1 __prompt=$2 __def=${3:-} __val
  if [[ -n "$__def" ]]; then
    read -r -p "$__prompt [$__def]: " __val
    __val=${__val:-$__def}
  else
    read -r -p "$__prompt: " __val
  fi
  printf -v "$__var" '%s' "$__val"
}

run() {
  if (( DRY_RUN )); then echo "[dry-run] $*"; else "$@"; fi
}

# ---------------------------------------------------------------- preflight --
[[ $EUID -eq 0 ]] || die "Run as root (sudo)."
for c in nginx certbot psql dig python3 curl; do
  command -v "$c" >/dev/null || die "'$c' not installed."
done
(( DRY_RUN )) && bold "*** DRY RUN — nothing will be changed ***"

# ------------------------------------------------------------------- inputs --
step "Tenant details"
ask SUB        "Subdomain only (e.g. mahalaxmimobiles)"
SUB=$(echo "$SUB" | tr '[:upper:]' '[:lower:]' | xargs)
[[ "$SUB" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]] || die "Invalid subdomain '$SUB'."
ask BASE       "Base domain" "dukaansarthi.com"
DOMAIN="$SUB.$BASE"

ask COMPANY_KEY "Company: company_id OR owner username/email/phone used at signup"

ask OUTLET_LIMIT  "Outlet limit"  "2"
ask USER_LIMIT    "User limit"    "5"
ask VALIDITY_DAYS "Validity days" "365"
echo "accounting_type: 1=Decentralized  2=HO-branch centralized & decentralised franchise  3=Centralized"
ask ACCOUNTING_TYPE "Accounting type" "3"
ask SRC_COMPANY   "Copy Typesense settings from company_id" "6914"
for v in OUTLET_LIMIT USER_LIMIT VALIDITY_DAYS ACCOUNTING_TYPE SRC_COMPANY; do
  [[ "${!v}" =~ ^[0-9]+$ ]] || die "$v must be a number."
done
[[ "$ACCOUNTING_TYPE" =~ ^[123]$ ]] || die "Accounting type must be 1, 2 or 3."

step "Database"
ask PGHOST "DB host" "localhost"
ask PGPORT "DB port" "5432"
ask PGDATABASE "DB name" "dukaansarthi_app"
ask PGUSER "DB user" "postgres"
read -r -s -p "DB password (blank = local peer auth via 'sudo -u postgres'): " PGPASSWORD; echo
if [[ -z "$PGPASSWORD" ]]; then
  PSQL=(sudo -u postgres psql -d "$PGDATABASE")
  PGUSER=postgres; PGHOST=local-socket
else
  export PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD
  PSQL=(psql)
fi

step "Server"
ask NGINX_CONF "Shared nginx config" "/etc/nginx/sites-available/java-enterprise.conf"
ask ANCHOR     "Existing domain in the same server_name list" "sriramkirana.dukaansarthi.com"
ask CERT_NAME  "Shared certificate name" "sriramkirana.dukaansarthi.com"
DETECTED_IP=$(curl -s -4 --max-time 5 ifconfig.me || hostname -I | awk '{print $1}')
ask SERVER_IP  "This server's public IP" "$DETECTED_IP"
[[ -f "$NGINX_CONF" ]] || die "$NGINX_CONF not found."

psql_q() { "${PSQL[@]}" -v ON_ERROR_STOP=1 -X -q -tA "$@"; }

# ------------------------------------------------------------ resolve company --
step "Looking up company"
psql_q -c "select 1" >/dev/null || die "Cannot connect to DB $PGDATABASE@$PGHOST."

COMPANY_ID=$(psql_q -v key="$COMPANY_KEY" <<'SQL'
select user_front_id from user_front
where user_front_id = company_id and is_deleted = 0
  and ( user_front_id::text = :'key'
     or lower(user_name) = lower(:'key')
     or lower(email)     = lower(:'key')
     or contact_no       = :'key' )
order by user_front_id desc;
SQL
)
N=$(printf '%s\n' "$COMPANY_ID" | grep -c . || true)
(( N == 0 )) && die "No company found for '$COMPANY_KEY'. Sign up via 'Try Dukaansarthi' first."
(( N > 1 ))  && die "Multiple companies match '$COMPANY_KEY': $(echo $COMPANY_ID). Re-run with the company_id."
COMPANY_ID=$(echo "$COMPANY_ID" | xargs)

"${PSQL[@]}" -X -v cid="$COMPANY_ID" <<'SQL'
\x on
select user_front_id, user_name, email, contact_no, domain_name, status,
       verification_required, mfa_verified, validity_days, accounting_type
from user_front where user_front_id = :cid;
SQL

# -------------------------------------------------------------------- DNS --
step "Checking DNS for $DOMAIN"
RESOLVED=$(dig +short "$DOMAIN" A | tail -n1)
echo "$DOMAIN -> ${RESOLVED:-<nothing>}   (expected $SERVER_IP)"
if [[ "$RESOLVED" != "$SERVER_IP" ]]; then
  red "DNS not pointing here yet. Add A record '$SUB' -> $SERVER_IP in Hostinger, wait, re-run."
  (( DRY_RUN )) || exit 1
fi

# ---------------------------------------------------------------- confirm --
step "Summary"
cat <<EOF
  Domain            : https://$DOMAIN
  Company id        : $COMPANY_ID
  Outlet / users    : $OUTLET_LIMIT / $USER_LIMIT
  Validity days     : $VALIDITY_DAYS
  Accounting type   : $ACCOUNTING_TYPE
  Typesense from    : company $SRC_COMPANY
  Nginx config      : $NGINX_CONF  (anchor: $ANCHOR)
  Certificate       : $CERT_NAME  (expand)
  DB                : $PGUSER@$PGHOST:$PGPORT/$PGDATABASE
  Log               : $LOG
EOF
read -r -p "Proceed? (yes/no): " OK
[[ "$OK" == "yes" ]] || die "Aborted."

# ------------------------------------------------------------------ nginx --
step "Nginx: add $DOMAIN to server_name"
BACKUP="$NGINX_CONF.backup_$(date +%Y%m%d_%H%M%S)"
run cp "$NGINX_CONF" "$BACKUP"
echo "Backup: $BACKUP"

TMP=$(mktemp)
python3 - "$NGINX_CONF" "$ANCHOR" "$DOMAIN" "$TMP" <<'PY'
import re, sys
path, anchor, domain, out = sys.argv[1:5]
text = open(path).read()
pat = re.compile(r'(server_name\b)([^;]*);')
changed = already = 0
def repl(m):
    global changed, already
    names = m.group(2).split()
    if anchor not in names:
        return m.group(0)
    if domain in names:
        already += 1
        return m.group(0)
    changed += 1
    body = m.group(2).rstrip()
    last = body.splitlines()[-1] if '\n' in body else ''
    indent = re.match(r'\s*', last).group(0) if last.strip() else ' '
    sep = '\n' + indent if '\n' in body else ' '
    return f"{m.group(1)}{body}{sep}{domain};"
new = pat.sub(repl, text)
# certbot-style HTTP->HTTPS redirect: copy "if ($host = anchor) {...}" for the new domain
redir = re.compile(r'([ \t]*)if \(\$host = ' + re.escape(anchor) + r'\) \{[^}]*\}[^\n]*\n')
if f'if ($host = {domain})' not in new:
    new = redir.sub(lambda m: m.group(0) + m.group(0).replace(anchor, domain), new)
open(out, 'w').write(new)
print(f"server_name lists updated: {changed}, already present: {already}")
if changed + already == 0:
    sys.exit(f"anchor '{anchor}' not found in any server_name")
PY

if (( DRY_RUN )); then
  diff -u "$NGINX_CONF" "$TMP" || true
else
  cp "$TMP" "$NGINX_CONF"
  if ! nginx -t; then
    red "nginx -t failed — restoring backup."
    cp "$BACKUP" "$NGINX_CONF"
    exit 1
  fi
  systemctl reload nginx
  green "nginx reloaded."
fi
rm -f "$TMP"

# ------------------------------------------------------------------- cert --
step "SSL: expand certificate $CERT_NAME"
EXISTING=$(certbot certificates --cert-name "$CERT_NAME" 2>/dev/null | awk -F'Domains: ' '/Domains:/{print $2; exit}')
[[ -n "$EXISTING" ]] || die "Certificate '$CERT_NAME' not found (see: certbot certificates)."
echo "Current domains: $EXISTING"
if [[ " $EXISTING " == *" $DOMAIN "* ]]; then
  green "$DOMAIN already on the certificate — skipping."
else
  D_ARGS=()
  for d in $EXISTING "$DOMAIN"; do D_ARGS+=(-d "$d"); done
  run certbot certonly --nginx --cert-name "$CERT_NAME" --expand "${D_ARGS[@]}"
  if (( ! DRY_RUN )); then
    nginx -t && systemctl reload nginx
    certbot certificates --cert-name "$CERT_NAME" | grep -q "$DOMAIN" \
      || die "Certificate does not contain $DOMAIN after expand."
    green "Certificate now covers $DOMAIN."
  fi
fi

# --------------------------------------------------------------------- DB --
step "DB: activate company $COMPANY_ID"
SQL_FILE=$(mktemp)
cat > "$SQL_FILE" <<'SQL'
begin;

update user_front
set verification_required = 0,
    mfa_verified          = 1,
    status                = 'active',
    validity_days         = :vdays,
    accounting_type       = :acct,
    domain_name = case
        when coalesce(domain_name,'') = ''          then 'localhost,app.dukaansarthi,' || :'domain' || ','
        when domain_name like '%' || :'domain' || '%' then domain_name
        when right(domain_name,1) = ','              then domain_name || :'domain' || ','
        else domain_name || ',' || :'domain' || ','
    end
where user_front_id = :cid and company_id = :cid;

insert into user_front_subscription (company_id, outlet_limit, user_limit)
select :cid, :outlets, :users
where not exists (select 1 from user_front_subscription where company_id = :cid);

update user_front_subscription
set outlet_limit = :outlets, user_limit = :users
where company_id = :cid;

insert into company_setting (company_id, type, value, add_value, branch_id, user_id)
select :cid, s.type, s.value, s.add_value, :cid, :cid
from company_setting s
where s.company_id = :src
  and s.type in ('allowTypesense', 'allowContactTypesense')
  and not exists (select 1 from company_setting t
                  where t.company_id = :cid and t.type = s.type);

\x on
select user_front_id, domain_name, status, verification_required, mfa_verified,
       validity_days, accounting_type
from user_front where user_front_id = :cid;
\x off
select * from user_front_subscription where company_id = :cid;
select company_setting_id, type, value, branch_id, user_id
from company_setting where company_id = :cid and type ilike '%typesense%';
SQL

PSQL_VARS=(-v cid="$COMPANY_ID" -v src="$SRC_COMPANY" -v domain="$DOMAIN"
           -v vdays="$VALIDITY_DAYS" -v acct="$ACCOUNTING_TYPE"
           -v outlets="$OUTLET_LIMIT" -v users="$USER_LIMIT")
if (( DRY_RUN )); then
  { cat "$SQL_FILE"; echo "rollback;"; } | "${PSQL[@]}" -X -v ON_ERROR_STOP=1 "${PSQL_VARS[@]}"
  echo "[dry-run] DB changes rolled back."
else
  { cat "$SQL_FILE"; echo "commit;"; } | "${PSQL[@]}" -X -v ON_ERROR_STOP=1 "${PSQL_VARS[@]}"
  green "DB committed."
fi
rm -f "$SQL_FILE"

# ----------------------------------------------------------------- verify --
step "Verify"
if (( ! DRY_RUN )); then
  curl -sSI --max-time 15 "https://$DOMAIN" | head -n 5 || red "curl failed — check manually."
fi

echo
green "Done: https://$DOMAIN/login"
cat <<EOF
Next (manual):
  1. Open https://$DOMAIN/login, enter store address, sign in with the signup credentials.
  2. Fill "Let's Setup Your Business" — State is REQUIRED (else "state value null").
  3. Confirm dashboard menu loads (POS, Inventory, Accounting …).
Rollback nginx: cp $BACKUP $NGINX_CONF && nginx -t && systemctl reload nginx
EOF
