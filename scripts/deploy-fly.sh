#!/usr/bin/env bash
# GuardLine: one-command deploy to Fly.io. Safe to re-run: a re-run is an upgrade
# (rebuild and redeploy; existing secrets, the volume and the admin password are left alone).
#
# Run from anywhere:   npm run deploy:fly     (or: bash scripts/deploy-fly.sh)
# macOS or Linux. On Windows, run it inside WSL.
#
# Optional environment variables, to skip the questions:
#   APP_NAME  FLY_REGION  TWILIO_ACCOUNT_SID  TWILIO_AUTH_TOKEN  OPENAI_API_KEY
#
# Written without access to Fly.io: every flag marked "# check:" is from memory of flyctl.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

say()  { printf '%s\n' "$*"; }
fail() { printf '\nSTOP: %s\n' "$*" >&2; exit 1; }

# 1. flyctl installed and logged in -------------------------------------------------
if command -v flyctl >/dev/null 2>&1; then
  FLY=flyctl
elif command -v fly >/dev/null 2>&1; then
  FLY=fly
else
  fail "Fly's helper program (flyctl) is not installed.
  Install it: https://fly.io/docs/flyctl/install/
    macOS:  brew install flyctl
    Linux:  curl -L https://fly.io/install.sh | sh
  Then run this command again."
fi

if ! "$FLY" auth whoami >/dev/null 2>&1; then # check: exits non-zero when logged out
  fail "You are not logged in to Fly.io.
  Run:  $FLY auth login      (it opens a browser; a Fly account needs a card)
  Then run this command again."
fi
command -v curl >/dev/null 2>&1 || fail "curl is not installed. Install it and run this again."
command -v openssl >/dev/null 2>&1 || fail "openssl is not installed. Install it and run this again."

# 2. questions ------------------------------------------------------------------------
APP_NAME="${APP_NAME:-}"
while :; do
  if [ -z "$APP_NAME" ]; then
    read -r -p "Name for your GuardLine server (lowercase letters, digits, dashes; e.g. guardline-smith): " APP_NAME
  fi
  if [[ "$APP_NAME" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]] && [ "${#APP_NAME}" -le 30 ]; then
    break
  fi
  say "That name will not work. Use only lowercase letters, digits and dashes, up to 30 characters."
  APP_NAME=""
  [ -t 0 ] || fail "APP_NAME is not valid."
done

FLY_REGION="${FLY_REGION:-}"
if [ -z "$FLY_REGION" ]; then
  read -r -p "Region [iad = Virginia; press Enter to accept]: " FLY_REGION || true
  FLY_REGION="${FLY_REGION:-iad}"
fi
[[ "$FLY_REGION" =~ ^[a-z]{3}$ ]] || fail "The region should be three lowercase letters, like iad."

BASE_URL="https://${APP_NAME}.fly.dev"

app_exists() { "$FLY" status --app "$APP_NAME" >/dev/null 2>&1; } # check: non-zero when the app is missing
APP_FOUND=0
if app_exists; then APP_FOUND=1; fi

SECRETS_JSON=""
if [ "$APP_FOUND" = 1 ]; then
  SECRETS_JSON="$("$FLY" secrets list --app "$APP_NAME" --json 2>/dev/null || true)" # check: --json on secrets list
fi
has_secret() { printf '%s' "$SECRETS_JSON" | grep -q "\"$1\""; }

ask_secret() { # name, prompt: prompts only when the value is missing from both env and Fly
  local name="$1" prompt="$2" value="${!1:-}"
  if [ -z "$value" ] && ! has_secret "$name"; then
    [ -t 0 ] || fail "$name is needed. Set it in the environment and run again."
    read -r -s -p "$prompt (typing is hidden): " value
    printf '\n'
    [ -n "$value" ] || fail "$name cannot be empty."
  fi
  printf -v "$name" '%s' "$value"
}
ask_secret TWILIO_ACCOUNT_SID "Twilio Account SID (starts with AC)"
ask_secret TWILIO_AUTH_TOKEN  "Twilio Auth Token"
ask_secret OPENAI_API_KEY     "OpenAI API key (starts with sk-)"
[ -z "$TWILIO_ACCOUNT_SID" ] || [[ "$TWILIO_ACCOUNT_SID" =~ ^AC[0-9a-fA-F]{32}$ ]] || fail "That Twilio Account SID does not look right. It is AC followed by 32 letters and digits."
[ -z "$OPENAI_API_KEY" ] || [[ "$OPENAI_API_KEY" == sk-* ]] || fail "That OpenAI key does not look right. It starts with sk-."

# 3. temporary copy of fly.toml with the app name (the committed file is not edited) ----
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
FLY_TOML="$WORK/fly.toml"
sed -e "s|^app = .*|app = \"${APP_NAME}\"|" -e "s|^primary_region = .*|primary_region = \"${FLY_REGION}\"|" fly.toml > "$FLY_TOML"
grep -q "^app = \"${APP_NAME}\"" "$FLY_TOML" || fail "Could not write the app name into the config copy."

# 4. app and volume ---------------------------------------------------------------------
if [ "$APP_FOUND" = 0 ]; then
  say "Creating the app ${APP_NAME} ..."
  "$FLY" apps create "$APP_NAME" || fail "Could not create the app. The name may be taken; try another."
fi

VOLUMES_JSON="$("$FLY" volumes list --app "$APP_NAME" --json 2>/dev/null || true)" # check: --json on volumes list
if ! printf '%s' "$VOLUMES_JSON" | grep -q '"guardline_data"'; then
  say "Creating the storage volume (1 GB) ..."
  "$FLY" volumes create guardline_data --app "$APP_NAME" --region "$FLY_REGION" --size 1 --yes # check: --yes skips the prompt
fi

# 5. secrets: staged, never printed ---------------------------------------------------------
FIRST_RUN=0
ADMIN_SECRET_NEW=""
if ! has_secret ADMIN_SECRET; then
  FIRST_RUN=1
  ADMIN_SECRET_NEW="$(openssl rand -base64 18)"
fi

# shortcut: values go on the command line, so another user on this computer could see them in
# `ps` for a moment; upgrade to `fly secrets import --stage` reading stdin if that matters.
SET_ARGS=("PUBLIC_BASE_URL=${BASE_URL}")
[ -z "$TWILIO_ACCOUNT_SID" ] || SET_ARGS+=("TWILIO_ACCOUNT_SID=${TWILIO_ACCOUNT_SID}")
[ -z "$TWILIO_AUTH_TOKEN" ]  || SET_ARGS+=("TWILIO_AUTH_TOKEN=${TWILIO_AUTH_TOKEN}")
[ -z "$OPENAI_API_KEY" ]     || SET_ARGS+=("OPENAI_API_KEY=${OPENAI_API_KEY}")
[ "$FIRST_RUN" = 0 ]         || SET_ARGS+=("ADMIN_SECRET=${ADMIN_SECRET_NEW}")

say "Saving settings (they are not shown) ..."
"$FLY" secrets set --stage --app "$APP_NAME" "${SET_ARGS[@]}" >/dev/null # check: --stage is accepted by secrets set

# 6. deploy -------------------------------------------------------------------------------
GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
say "Building and deploying. This takes a few minutes ..."
# check: --config path outside the repo, --dockerfile absolute path, --build-arg
"$FLY" deploy --app "$APP_NAME" --config "$FLY_TOML" --dockerfile "$ROOT/Dockerfile" --build-arg "GIT_SHA=${GIT_SHA}" "$ROOT"

# 7. wait for /health -----------------------------------------------------------------------------
say "Waiting for ${BASE_URL}/health ..."
OK=0
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 "${BASE_URL}/health" 2>/dev/null | grep -q 'ok'; then OK=1; break; fi
  sleep 4
done
[ "$OK" = 1 ] || fail "The server did not answer at ${BASE_URL}/health within two minutes.
  Look at the log:  $FLY logs --app ${APP_NAME}
  Then run this command again (it is safe)."

# 8. plain-words finish ---------------------------------------------------------------------------------
say ""
say "GuardLine is running."
say ""
say "Dashboard:         ${BASE_URL}"
if [ "$FIRST_RUN" = 1 ]; then
  say "Admin password:    ${ADMIN_SECRET_NEW}"
  say "                   Write this down; it is not shown again."
else
  say "Admin password:    unchanged (this was an upgrade)."
fi
say "Twilio voice URL:  ${BASE_URL}/voice/incoming"
say ""
say "Next: open the dashboard and follow the 9 setup steps."
