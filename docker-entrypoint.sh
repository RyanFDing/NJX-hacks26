#!/bin/sh
# A fresh Fly.io volume is mounted over /data owned by root. Make it writable for the
# unprivileged `node` user, then drop root and start GuardLine.
set -e
DATA_DIR="$(dirname "${DB_PATH:-/data/guardline.db}")"
mkdir -p "$DATA_DIR"
if [ "$(id -u)" = "0" ]; then
  chown -R node:node "$DATA_DIR"
  exec setpriv --reuid=node --regid=node --init-groups -- "$@"
fi
exec "$@"
