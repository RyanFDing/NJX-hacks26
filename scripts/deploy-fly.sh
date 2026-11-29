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
# Written without access to Fly.io: every flag marked "# check:" is from memory of flyctl. Flags marked
# "verified" were checked against flyctl's source (github.com/superfly/flyctl, master) on 2026-11-28.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

say()  { printf '%s\n' "$*"; }
fail() { printf '\nSTOP: %s\n' "$*" >&2; exit 1; }
# Any unexpected flyctl or shell error lands here, in plain words (stderr).
# On an upgrade (APP_FOUND=1) her calls may already go through this server, so say what that means.
on_error() {
  say "" >&2
  if [ "${APP_FOUND:-0}" = 1 ]; then
    say "Something stopped, and the upgrade did not finish. Open your dashboard address. If it loads, GuardLine is running. If it does not load, wait two minutes and try again; if you finished setup step 4, her calls ring through to her meanwhile. Then run this command again; it is safe. If it stops at the same place, copy the last 20 lines above and send them to whoever is helping you." >&2
  else
    say "Something stopped. Nothing is connected to a real phone yet, so no one is affected. Run this command again; it is safe. If it stops at the same place, copy the last 20 lines above and send them to whoever is helping you." >&2
  fi
}
trap on_error ERR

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
if [ -z "$APP_NAME" ]; then
  # check: --json output of apps list has a "Name" field
  EXISTING="$("$FLY" apps list --json 2>/dev/null | grep -o '"[Nn]ame": *"guardline[^"]*"' | sed 's/.*"\(guardline[^"]*\)"$/\1/' | paste -sd, - | sed 's/,/, /g' || true)"
  if [ -n "$EXISTING" ]; then
    say "You already have: ${EXISTING}. To upgrade one, type its name. To make a new, separate server, type a new name."
  fi
fi
while :; do
  if [ -z "$APP_NAME" ]; then
    read -r -p "Name for your GuardLine server. Letters, digits and dashes. It becomes part of its web address, so do not use your family name. Example: guardline-k7q2
> " APP_NAME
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
  # If this fails we cannot tell whether an admin password exists: stop rather than set a new one.
  SECRETS_JSON="$("$FLY" secrets list --app "$APP_NAME" --json 2>/dev/null)" || fail "Could not read the settings of the existing server ${APP_NAME} from Fly (fly secrets list failed).
  Nothing was changed, and the admin password was not touched. Check your internet connection and that you are logged in ($FLY auth whoami), then run this command again." # verified: --json; staged secrets are listed too (status Staged)
fi
has_secret() { printf '%s' "$SECRETS_JSON" | grep -q "\"$1\""; }

# ask_secret NAME "prompt" REGEX "what to say when the shape is wrong"
# Prompts only when the value is missing from both the environment and Fly. Trims spaces,
# re-asks that one value on a wrong shape, and never prints the value.
ask_secret() {
  local name="$1" prompt="$2" re="$3" bad="$4" value="${!1:-}"
  value="${value#"${value%%[![:space:]]*}"}"; value="${value%"${value##*[![:space:]]}"}"
  if [ -z "$value" ] && has_secret "$name"; then
    printf -v "$name" '%s' ""
    return 0
  fi
  while :; do
    if [ -z "$value" ]; then
      [ -t 0 ] || fail "$name is needed. Set it in the environment and run again."
      read -r -s -p "${prompt} (nothing will appear as you paste; press Enter when you have pasted it): " value
      printf '\n'
      value="${value#"${value%%[![:space:]]*}"}"; value="${value%"${value##*[![:space:]]}"}"
    fi
    if [ -n "$value" ] && [[ "$value" =~ $re ]]; then
      say "  Got it (${#value} characters)."
      break
    fi
    say "$bad"
    [ -t 0 ] || fail "$name has the wrong shape."
    value=""
  done
  printf -v "$name" '%s' "$value"
}
ask_secret TWILIO_ACCOUNT_SID "Twilio Account SID" '^AC[0-9a-fA-F]{32}$' \
  "That does not look like a Twilio Account SID. It starts with AC and is 34 characters long. Copy it again from the first page of the Twilio Console and paste it here."
ask_secret TWILIO_AUTH_TOKEN "Twilio Auth Token" '^[0-9a-zA-Z]{20,64}$' \
  "That does not look like a Twilio Auth Token. Copy it again from the first page of the Twilio Console (click Show) and paste it here."
ask_secret OPENAI_API_KEY "OpenAI API key" '^sk-[^[:space:]]+$' \
  "That does not look like an OpenAI key. It starts with sk-. Make a new one at platform.openai.com and paste it here."

# 3. temporary copy of fly.toml with the app name (the committed file is not edited) ----
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
FLY_TOML="$WORK/fly.toml"
sed -e "s|^app = .*|app = \"${APP_NAME}\"|" -e "s|^primary_region = .*|primary_region = \"${FLY_REGION}\"|" fly.toml > "$FLY_TOML"
grep -q "^app = \"${APP_NAME}\"" "$FLY_TOML" || fail "Could not write the app name into the config copy."

# 4. app and volume ---------------------------------------------------------------------
if [ "$APP_FOUND" = 0 ]; then
  if [ -t 0 ]; then
    say ""
    say "There is no server called ${APP_NAME} on your Fly account. This will make a NEW, empty server. If you meant to upgrade the one you made earlier, press Ctrl-C now and run:  fly apps list"
    read -r -p "Press Enter to make a new server, or Ctrl-C to stop. " _
  fi
  say "Creating the app ${APP_NAME} ..."
  "$FLY" apps create "$APP_NAME" || fail "That name is already used by someone on Fly. Run this again and choose another name."
fi

# If this fails we cannot tell whether her data volume exists. Making a second, empty one could start
# the server on it and hide every saved call: stop instead.
VOLUMES_JSON="$("$FLY" volumes list --app "$APP_NAME" --json 2>/dev/null)" || fail "Could not read the storage of the server ${APP_NAME} from Fly (fly volumes list failed).
  Nothing was changed. Check your internet connection and that you are logged in ($FLY auth whoami), then run this command again." # check: --json on volumes list
if ! printf '%s' "$VOLUMES_JSON" | grep -q '"guardline_data"'; then
  say "Creating the storage volume (1 GB) ..."
  "$FLY" volumes create guardline_data --app "$APP_NAME" --region "$FLY_REGION" --size 1 --yes # verified: --yes skips the single-host warning
fi

# 5. secrets: staged, never printed ---------------------------------------------------------
FIRST_RUN=0
ADMIN_SECRET_NEW=""
if ! has_secret ADMIN_SECRET; then
  FIRST_RUN=1
  ADMIN_SECRET_NEW="$(openssl rand -hex 12)"
fi

# shortcut: values go on the command line, so another user on this computer could see them in
# `ps` for a moment; upgrade to `fly secrets import --stage` reading stdin if that matters.
SET_ARGS=("PUBLIC_BASE_URL=${BASE_URL}")
[ -z "$TWILIO_ACCOUNT_SID" ] || SET_ARGS+=("TWILIO_ACCOUNT_SID=${TWILIO_ACCOUNT_SID}")
[ -z "$TWILIO_AUTH_TOKEN" ]  || SET_ARGS+=("TWILIO_AUTH_TOKEN=${TWILIO_AUTH_TOKEN}")
[ -z "$OPENAI_API_KEY" ]     || SET_ARGS+=("OPENAI_API_KEY=${OPENAI_API_KEY}")
[ "$FIRST_RUN" = 0 ]         || SET_ARGS+=("ADMIN_SECRET=${ADMIN_SECRET_NEW}")

say "Saving settings (they are not shown) ..."
"$FLY" secrets set --stage --app "$APP_NAME" "${SET_ARGS[@]}" >/dev/null # verified: --stage saves without updating machines
if [ "$FIRST_RUN" = 1 ]; then
  # Shown now as well as at the end: if the build or the first start fails, a re-run only says
  # "unchanged" (DOCS-WALKTHROUGH 5, code review G4 minor 7).
  say ""
  say "Admin password:   ${ADMIN_SECRET_NEW}"
  say "                  You need it to open the dashboard. Save it in your password manager or write it on paper now."
  say ""
fi

# 6. deploy -------------------------------------------------------------------------------
GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
if [ "$APP_FOUND" = 1 ]; then
  say "Upgrading: while the new version starts (up to about a minute), her calls ring through to her without being checked, as long as setup step 4 was finished."
fi
say "Building and deploying. A lot of technical text will scroll past; that is normal. This takes a few minutes (not yet timed)."
# check: --config path outside the repo, --dockerfile absolute path, --build-arg
# --ha=false: exactly one machine (SQLite has one writer). verified: --ha flag in flyctl deploy.
"$FLY" deploy --ha=false --app "$APP_NAME" --config "$FLY_TOML" --dockerfile "$ROOT/Dockerfile" --build-arg "GIT_SHA=${GIT_SHA}" "$ROOT"

# 7. wait for /health -----------------------------------------------------------------------------
say "Waiting for the server to start (up to two minutes) ..."
OK=0
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 "${BASE_URL}/health" 2>/dev/null | grep -q 'ok'; then OK=1; break; fi
  sleep 4
done
[ "$OK" = 1 ] || fail "The server did not answer at ${BASE_URL}/health within two minutes.
  Wait one minute and run this command again; it is safe. If it stops again, send the last 20 lines of:  $FLY logs --app ${APP_NAME}"

# 7b. check that the locks are on, as in the 2026-11-28 Azure test (no login: 401; a call webhook
# not signed by Twilio: 403). A warning only: nothing is connected to her number by this script.
status_of() { local c; c="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -X "$1" "${BASE_URL}$2" 2>/dev/null || true)"; [ "$c" = 000 ] || printf '%s' "$c"; } # 000: no answer
API_CODE="$(status_of GET /api/recipients)"
VOICE_CODE="$(status_of POST /voice/incoming)"
if [ "$API_CODE" = 401 ] && [ "$VOICE_CODE" = 403 ]; then
  say "Checked: the dashboard needs your password, and calls that do not come from Twilio are refused."
else
  say "Warning: one safety check after the deploy did not pass (dashboard data without the password: ${API_CODE:-no answer}; a call not from Twilio: ${VOICE_CODE:-no answer})."
  if [ "$APP_FOUND" = 1 ]; then
    say "Run this same command again in a minute. If this warning comes back, send this whole message to whoever is helping you before relying on the calls."
  else
    say "Do not connect her number yet. Run this same command again in a minute. If this warning comes back, send this whole message to whoever is helping you."
  fi
fi

# 8. plain-words finish ---------------------------------------------------------------------------------
say ""
if [ "$APP_FOUND" = 1 ]; then
  say "The server has been upgraded and is running. The setup you already finished in the dashboard has not changed."
else
  say "The server is running. It is not protecting anyone yet: no calls have been changed."
  say "Nothing happens to anyone's phone until you finish the setup steps in the dashboard."
fi
say ""
say "Dashboard:        ${BASE_URL}"
if [ "$FIRST_RUN" = 1 ]; then
  say "Admin password:   ${ADMIN_SECRET_NEW}"
  say "                  Save it in your password manager or write it on paper now."
  say "                  It is not shown again after this run."
  say "                  If you lose it, you can make a new one with:"
  say "                    fly secrets set ADMIN_SECRET='at least 12 characters' --app ${APP_NAME}"
else
  say "Admin password:   unchanged (kept from the first run)."
  say "                  If this is your first successful deploy and you never saw the password, make a new one:"
  say "                    fly secrets set ADMIN_SECRET='at least 12 characters' --app ${APP_NAME}"
fi
say ""
say "Next: open the dashboard on your phone or computer and follow the 9 setup steps."
say "To upgrade this server later, run:  APP_NAME=${APP_NAME} npm run deploy:fly"
