#!/bin/sh
set -eu

required_variables="APP_ENV APP_URL SUPABASE_PUBLIC_URL SUPABASE_PUBLISHABLE_KEY"
for variable_name in $required_variables; do
  eval "variable_value=\${$variable_name:-}"
  if [ -z "$variable_value" ]; then
    echo "Missing required runtime variable: $variable_name" >&2
    exit 1
  fi
done

case "$APP_ENV" in
  production) ;;
  *)
    echo "APP_ENV must be production in the container." >&2
    exit 1
    ;;
esac

case "$APP_URL $SUPABASE_PUBLIC_URL $SUPABASE_PUBLISHABLE_KEY" in
  *\'*|*\"*|*\`*|*\\*)
    echo "Runtime values contain unsupported characters." >&2
    exit 1
    ;;
esac

case "$APP_URL" in
  https://*) ;;
  *) echo "APP_URL must use HTTPS." >&2; exit 1 ;;
esac

validate_origin() {
  label=$1
  value=$2
  authority=${value#https://}
  case "$authority" in
    ''|*@*|*/*|*\?*|*\#*)
      echo "$label must be an HTTPS origin without credentials, path, query, or fragment." >&2
      exit 1
      ;;
  esac
}

validate_origin APP_URL "$APP_URL"
validate_origin SUPABASE_PUBLIC_URL "$SUPABASE_PUBLIC_URL"

case "$SUPABASE_PUBLIC_URL" in
  https://*) ;;
  *) echo "SUPABASE_PUBLIC_URL must use HTTPS." >&2; exit 1 ;;
esac

case "$SUPABASE_PUBLISHABLE_KEY" in
  sb_publishable_*) ;;
  eyJ*.*.*)
    encoded_payload=$(printf '%s' "$SUPABASE_PUBLISHABLE_KEY" | cut -d. -f2 | tr '_-' '/+')
    remainder=$((${#encoded_payload} % 4))
    if [ "$remainder" -eq 2 ]; then encoded_payload="${encoded_payload}=="; fi
    if [ "$remainder" -eq 3 ]; then encoded_payload="${encoded_payload}="; fi
    decoded_payload=$(printf '%s' "$encoded_payload" | base64 -d 2>/dev/null || true)
    printf '%s' "$decoded_payload" | grep -Eq '"role"[[:space:]]*:[[:space:]]*"anon"' || {
      echo "Legacy JWT must contain the anon role." >&2
      exit 1
    }
    ;;
  *) echo "SUPABASE_PUBLISHABLE_KEY must be browser-safe." >&2; exit 1 ;;
esac

SUPABASE_REALTIME_URL="${SUPABASE_REALTIME_URL:-$(printf '%s' "$SUPABASE_PUBLIC_URL" | sed 's#^https:#wss:#')}"
APP_RELEASE="${APP_RELEASE:-unknown}"

case "$SUPABASE_REALTIME_URL" in
  wss://*) ;;
  *) echo "SUPABASE_REALTIME_URL must use WSS." >&2; exit 1 ;;
esac
realtime_authority=${SUPABASE_REALTIME_URL#wss://}
case "$realtime_authority" in
  ''|*@*|*/*|*\?*|*\#*|*\'*|*\"*|*\`*|*\\*)
    echo "SUPABASE_REALTIME_URL must be a WSS origin without credentials, path, query, or fragment." >&2
    exit 1
    ;;
esac

case "$APP_RELEASE" in
  *[!A-Za-z0-9._-]*) echo "APP_RELEASE contains unsupported characters." >&2; exit 1 ;;
esac
# Optional Live error reporting. Empty turns it off. A value that is not a
# Sentry address is ignored with a warning (the site still starts, reporting
# stays off), so it can never stop the site or inject into runtime-config.js.
SENTRY_DSN_WEB=$(printf '%s' "${SENTRY_DSN_WEB:-}" | tr -d ' \t\r\n')
case "$SENTRY_DSN_WEB" in
  *[!A-Za-z0-9:/@._-]*) SENTRY_DSN_WEB='invalid' ;;
esac
if [ -n "$SENTRY_DSN_WEB" ] && ! printf '%s' "$SENTRY_DSN_WEB" | grep -Eqx 'https://[0-9a-f]{32}@o[0-9]+\.ingest(\.[a-z]{2})?\.sentry\.io/[0-9]+'; then
  echo "Warning: SENTRY_DSN_WEB is not a Sentry DSN; error reporting stays off." >&2
  SENTRY_DSN_WEB=''
fi
ROBOTS_HEADER='index, follow'
export SUPABASE_REALTIME_URL APP_RELEASE ROBOTS_HEADER SENTRY_DSN_WEB

envsubst '${APP_ENV} ${APP_URL} ${SUPABASE_PUBLIC_URL} ${SUPABASE_PUBLISHABLE_KEY} ${APP_RELEASE} ${SENTRY_DSN_WEB}' \
  < /opt/barber/runtime-config.js.template \
  > /usr/share/nginx/html/runtime-config.js

envsubst '${SUPABASE_PUBLIC_URL} ${SUPABASE_REALTIME_URL} ${ROBOTS_HEADER}' \
  < /opt/barber/nginx.conf.template \
  > /etc/nginx/conf.d/default.conf
