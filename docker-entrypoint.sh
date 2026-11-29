#!/bin/sh
# A fresh Fly.io volume is mounted over /data owned by root. Make it writable for the
# unprivileged `node` user, then drop root and start GuardLine.
# On Azure Files (SMB) chown is not supported; the share is mounted with uid=1000,gid=1000
# instead (scripts/deploy-azure.sh), so a failed chown is not fatal there.
set -e
DATA_DIR="$(dirname "${DB_PATH:-/data/guardline.db}")"
mkdir -p "$DATA_DIR"
if [ "$(id -u)" = "0" ]; then
  chown -R node:node "$DATA_DIR" 2>/dev/null || echo "Note: could not change the owner of $DATA_DIR (normal on Azure Files); starting anyway."
  exec setpriv --reuid=node --regid=node --init-groups -- "$@"
fi
exec "$@"
