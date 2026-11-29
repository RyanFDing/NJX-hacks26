#!/usr/bin/env bash
# Download a backup of GuardLine from the running server.
#   GUARDLINE_URL=https://your-app.fly.dev ADMIN_SECRET=... npm run backup [-- out-dir]
set -euo pipefail
umask 077

URL="${GUARDLINE_URL:-}"
OUT_DIR="${1:-.}"
if [ -z "$URL" ]; then
  echo "Please set GUARDLINE_URL to your GuardLine address, for example:" >&2
  echo "  GUARDLINE_URL=https://your-app.fly.dev npm run backup" >&2
  exit 1
fi
URL="${URL%/}"
case "$URL" in
  https://*|http://127.0.0.1|http://127.0.0.1:*|http://127.0.0.1/*|http://localhost|http://localhost:*|http://localhost/*) ;;
  *) echo "The address must start with https:// , for example https://your-app.fly.dev . Check it for a typo and run this again. (With http:// the admin password could be read by others on the network.)" >&2; exit 1 ;;
esac

if [ -z "${ADMIN_SECRET:-}" ]; then
  if [ -t 0 ]; then
    read -r -s -p "Admin password (typing is hidden): " ADMIN_SECRET
    echo
  else
    echo "Please set ADMIN_SECRET (the admin password)." >&2
    exit 1
  fi
fi
[ -n "$ADMIN_SECRET" ] || { echo "No password given." >&2; exit 1; }

mkdir -p "$OUT_DIR"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
# The password goes into a private temporary file, never onto a command line.
printf 'Authorization: Bearer %s\n' "$ADMIN_SECRET" > "$TMP/header"
chmod 600 "$TMP/header"
unset ADMIN_SECRET

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$OUT_DIR/guardline-backup-$STAMP.db"

CODE="$(curl -sS --max-time 120 -H @"$TMP/header" -o "$TMP/body" -w '%{http_code}' "$URL/api/backup")" || {
  echo "Could not reach $URL. Check the address and your internet connection." >&2
  exit 1
}
case "$CODE" in
  200) ;;
  401|403) echo "The server did not accept the password. Check it and try again." >&2; exit 1 ;;
  429) echo "Too many wrong tries. Wait 15 minutes and try again." >&2; exit 1 ;;
  *) echo "The server could not make a backup (code $CODE). Try again in a minute." >&2; exit 1 ;;
esac

if [ "$(head -c 16 "$TMP/body" | od -An -c | tr -d ' \n')" != 'SQLiteformat3\0' ]; then
  echo "What came back is not a database file, so nothing was saved." >&2
  exit 1
fi

mv "$TMP/body" "$OUT"
echo "Saved: $OUT"

if command -v node >/dev/null 2>&1; then
  HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  # A bad file prints "Backup check FAILED"; any other failure means the check could not run here.
  set +e
  node --import tsx "$HERE/deploy-restore.ts" --verify "$OUT" 2>"$TMP/verify.err"
  RC=$?
  set -e
  if [ "$RC" = 1 ] && grep -q 'Backup check FAILED' "$TMP/verify.err"; then
    cat "$TMP/verify.err" >&2
    echo "The file was saved, but the check found a problem with it. Do not rely on it: make another backup now." >&2
    exit 1 # so a scheduled backup notices
  elif [ "$RC" != 0 ]; then
    echo "The file was saved but could not be checked here (run  npm install  then  npm run restore -- --verify $OUT  )." >&2
  fi
else
  echo "The file was saved but NOT checked, because Node is not installed on this computer." >&2
fi

echo
echo "Keep this file private. It holds call transcripts and personal facts. Treat it like a password:"
echo "do not email it or put it in a shared folder."
