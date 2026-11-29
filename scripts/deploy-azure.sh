#!/usr/bin/env bash
# GuardLine: one-command deploy to Azure Container Apps. Safe to re-run: a re-run is an upgrade
# (rebuild the image and switch to it; existing secrets, the data share and the admin password
# are left alone).
#
# Run from anywhere:   npm run deploy:azure     (or: bash scripts/deploy-azure.sh)
# macOS or Linux. On Windows, run it inside WSL.
#
# Optional environment variables, to skip the questions:
#   APP_NAME  AZ_LOCATION (default eastus)  AZ_RESOURCE_GROUP (default <APP_NAME>-rg)
#   TWILIO_ACCOUNT_SID  TWILIO_AUTH_TOKEN  OPENAI_API_KEY
#   OPENAI_BASE_URL  SCREENER_MODEL   (both optional, for an OpenAI-compatible endpoint such as Azure OpenAI)
#
# Written without access to Azure, apart from the manual test deploy of 2026-11-28 (docs/DEPLOY.md
# section 8). That test used az acr build and a plain `az containerapp create` without a volume.
# Everything else here, above all the volume and YAML parts, is from memory of the az CLI:
# every flag or YAML key marked "# check:" is unverified. Run it once with a throwaway app first.
#
# shortcut: SQLite on Azure Files (SMB) is not proven. WAL mode needs working shared memory and
# file locks, and SMB is a weak fit for both. Test it (place test calls, restart the app, check
# the dashboard still shows the data) before a family relies on this. On Fly.io the database sits
# on a local disk, the normal place for SQLite.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

AZ="${AZ_BIN:-az}"

say()  { printf '%s\n' "$*"; }
fail() { printf '\nSTOP: %s\n' "$*" >&2; exit 1; }
# Any unexpected az or shell error lands here, in plain words (stderr).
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

# 1. az installed and logged in ---------------------------------------------------------
command -v "$AZ" >/dev/null 2>&1 || fail "Azure's helper program (az) is not installed.
  Install it: https://learn.microsoft.com/cli/azure/install-azure-cli
    macOS:  brew install azure-cli
  Then run this command again."
if ! "$AZ" account show >/dev/null 2>&1; then # check: exits non-zero when logged out
  fail "You are not logged in to Azure.
  Run:  az login      (it opens a browser; an Azure account needs a card)
  Then run this command again."
fi
command -v curl >/dev/null 2>&1 || fail "curl is not installed. Install it and run this again."
command -v openssl >/dev/null 2>&1 || fail "openssl is not installed. Install it and run this again."
# The Container Apps commands live in an az extension. check: command and flags
"$AZ" extension add --name containerapp --upgrade --only-show-errors >/dev/null 2>&1 || true

# 2. questions ------------------------------------------------------------------------------
APP_NAME="${APP_NAME:-}"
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

AZ_LOCATION="${AZ_LOCATION:-eastus}"
[[ "$AZ_LOCATION" =~ ^[a-z0-9]{3,30}$ ]] || fail "The location should be lowercase letters and digits, like eastus."
AZ_RESOURCE_GROUP="${AZ_RESOURCE_GROUP:-${APP_NAME}-rg}"
[[ "$AZ_RESOURCE_GROUP" =~ ^[A-Za-z0-9._()-]{1,90}$ ]] || fail "The resource group name has characters Azure does not allow."

OPENAI_BASE_URL="${OPENAI_BASE_URL:-}"
SCREENER_MODEL="${SCREENER_MODEL:-}"
# These two go into a YAML file as plain text: keep them free of quotes, spaces and newlines.
[ -z "$OPENAI_BASE_URL" ] || [[ "$OPENAI_BASE_URL" =~ ^https://[A-Za-z0-9._~:/?\&=%+-]+$ ]] || fail "OPENAI_BASE_URL should be a web address starting with https:// and without spaces or quotes."
[ -z "$SCREENER_MODEL" ]   || [[ "$SCREENER_MODEL" =~ ^[A-Za-z0-9._:/-]+$ ]] || fail "SCREENER_MODEL has characters that are not allowed (letters, digits and . _ : / - only)."

ENV_NAME="${APP_NAME}-env"
APP_SLUG="$(printf '%s' "$APP_NAME" | tr -d '-')"

# 3. does the app already exist? Decide BEFORE creating or changing anything. -----------------
APP_FOUND=0
SECRET_NAMES=""
GROUP_EXISTS="$("$AZ" group exists --name "$AZ_RESOURCE_GROUP" 2>/dev/null)" || fail "Could not ask Azure about the resource group ${AZ_RESOURCE_GROUP}.
  Nothing was changed, and the admin password was not touched. Check your internet connection and that you are logged in (az account show), then run this command again." # check: prints true or false
GROUP_EXISTS="${GROUP_EXISTS//$'\r'/}" # az.exe from WSL ends lines with CR
[ "$GROUP_EXISTS" = "true" ] || [ "$GROUP_EXISTS" = "false" ] || fail "Azure gave an answer this script does not understand about ${AZ_RESOURCE_GROUP}. Nothing was changed, and the admin password was not touched. Run this command again."
if [ "$GROUP_EXISTS" = "true" ]; then
  FOUND_NAMES="$("$AZ" containerapp list --resource-group "$AZ_RESOURCE_GROUP" --query "[].name" -o tsv 2>/dev/null)" || fail "Could not read the list of servers in ${AZ_RESOURCE_GROUP} from Azure.
  Nothing was changed, and the admin password was not touched. Check your internet connection and that you are logged in (az account show), then run this command again."
  FOUND_NAMES="${FOUND_NAMES//$'\r'/}"
  if printf '%s\n' "$FOUND_NAMES" | grep -qx "$APP_NAME"; then APP_FOUND=1; fi
fi
if [ "$APP_FOUND" = 1 ]; then
  # If this fails we cannot tell whether an admin password exists: stop rather than set a new one.
  SECRET_NAMES="$("$AZ" containerapp secret list --name "$APP_NAME" --resource-group "$AZ_RESOURCE_GROUP" --query "[].name" -o tsv 2>/dev/null)" || fail "Could not read the settings of the existing server ${APP_NAME} from Azure (az containerapp secret list failed).
  Nothing was changed, and the admin password was not touched. Check your internet connection and that you are logged in (az account show), then run this command again."
fi
SECRET_NAMES="${SECRET_NAMES//$'\r'/}"
has_secret() { printf '%s\n' "$SECRET_NAMES" | grep -qx "$1"; }

# ask_secret VARNAME AZURE-SECRET-NAME "prompt" REGEX "what to say when the shape is wrong"
# Prompts only when the value is missing from both the environment and Azure. Trims spaces,
# re-asks that one value on a wrong shape, and never prints the value.
ask_secret() {
  local name="$1" secret="$2" prompt="$3" re="$4" bad="$5" value="${!1:-}"
  value="${value#"${value%%[![:space:]]*}"}"; value="${value%"${value##*[![:space:]]}"}"
  if [ -z "$value" ] && has_secret "$secret"; then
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
ask_secret TWILIO_ACCOUNT_SID twilio-account-sid "Twilio Account SID" '^AC[0-9a-fA-F]{32}$' \
  "That does not look like a Twilio Account SID. It starts with AC and is 34 characters long. Copy it again from the first page of the Twilio Console and paste it here."
ask_secret TWILIO_AUTH_TOKEN twilio-auth-token "Twilio Auth Token" '^[0-9a-zA-Z]{20,64}$' \
  "That does not look like a Twilio Auth Token. Copy it again from the first page of the Twilio Console (click Show) and paste it here."
KEY_RE='^sk-[^[:space:]"\\]+$'
[ -z "$OPENAI_BASE_URL" ] || KEY_RE='^[^[:space:]"\\]{20,}$' # another provider (for example Azure OpenAI): its keys do not start with sk-
ask_secret OPENAI_API_KEY openai-api-key "OpenAI API key" "$KEY_RE" \
  "That does not look like an OpenAI key. It starts with sk-. Make a new one at platform.openai.com and paste it here."

if [ "$APP_FOUND" = 0 ] && [ -t 0 ]; then
  say ""
  say "There is no server called ${APP_NAME} in your Azure account. This will make a NEW, empty server. If you meant to upgrade the one you made earlier, press Ctrl-C now and check the name."
  read -r -p "Press Enter to make a new server, or Ctrl-C to stop. " _
fi

if [ "$APP_FOUND" = 1 ] && [ -t 0 ]; then
  say ""
  say "This will stop the running server and start a new version. It takes a minute or two. During that time, if you finished setup step 4, her calls ring through to her without being checked. Late evening is the quietest time, because fewer calls come in."
  say "If you have not made a backup this week, do it first:  GUARDLINE_URL=<your dashboard address> npm run backup"
  read -r -p "Press Enter to upgrade now, or Ctrl-C to stop. " _
fi

# 4. Azure resources (each is created only if missing) --------------------------------------------
say "Preparing the resource group ${AZ_RESOURCE_GROUP} ..."
# Only when missing: an existing group may be in another region than today's AZ_LOCATION.
[ "$GROUP_EXISTS" = "true" ] || "$AZ" group create --name "$AZ_RESOURCE_GROUP" --location "$AZ_LOCATION" >/dev/null

# Container registry: find the one already in this group; only a first run invents a name.
# A failed lookup must stop the script, not invent a new registry or storage: a new, empty data share
# linked in place of the old one would start the server on no data and hide every saved call.
ACR_NAME="$("$AZ" acr list --resource-group "$AZ_RESOURCE_GROUP" --query "[0].name" -o tsv 2>/dev/null)" || fail "Could not read the image registry in ${AZ_RESOURCE_GROUP} from Azure.
  Nothing else was changed. Check your internet connection and that you are logged in (az account show), then run this command again."
ACR_NAME="${ACR_NAME//$'\r'/}"
if [ -z "$ACR_NAME" ] && [ "$APP_FOUND" = 1 ]; then
  fail "The server ${APP_NAME} exists, but Azure shows no place for its program files in ${AZ_RESOURCE_GROUP}.
  Nothing was changed and the running server was not touched. This usually means the wrong resource group. Run it again with the one you used the first time:
    AZ_RESOURCE_GROUP=<that name> APP_NAME=${APP_NAME} npm run deploy:azure
  If you do not remember it, send this message to whoever is helping you."
fi
if [ -z "$ACR_NAME" ]; then
  ACR_NAME="gl${APP_SLUG:0:20}$(openssl rand -hex 3)" # 5-50 letters and digits, globally unique
  say "Creating the image registry ${ACR_NAME} ..."
  "$AZ" acr create --name "$ACR_NAME" --resource-group "$AZ_RESOURCE_GROUP" --location "$AZ_LOCATION" --sku Basic >/dev/null
fi
# shortcut: registry login by the registry's admin user and password (stored as an app secret).
# Upgrade: a managed identity with the AcrPull role, so no password exists at all.
"$AZ" acr update --name "$ACR_NAME" --admin-enabled true >/dev/null # check: --admin-enabled
ACR_SERVER="$("$AZ" acr show --name "$ACR_NAME" --query loginServer -o tsv)"
ACR_SERVER="${ACR_SERVER//$'\r'/}"
ACR_PASSWORD="$("$AZ" acr credential show --name "$ACR_NAME" --query "passwords[0].value" -o tsv)" # check: query path
ACR_PASSWORD="${ACR_PASSWORD//$'\r'/}"

# Storage account and Azure Files share for /data.
STORAGE_NAME="$("$AZ" storage account list --resource-group "$AZ_RESOURCE_GROUP" --query "[0].name" -o tsv 2>/dev/null)" || fail "Could not read the data storage in ${AZ_RESOURCE_GROUP} from Azure.
  Your saved calls were not touched. Check your internet connection and that you are logged in (az account show), then run this command again."
STORAGE_NAME="${STORAGE_NAME//$'\r'/}"
if [ -z "$STORAGE_NAME" ] && [ "$APP_FOUND" = 1 ]; then
  # A new, empty share linked in place of hers would start the server with no data.
  fail "The server ${APP_NAME} exists, but Azure shows no place for its saved calls in ${AZ_RESOURCE_GROUP}.
  Your saved calls were not touched and the running server was not touched. This usually means the wrong resource group. Run it again with the one you used the first time:
    AZ_RESOURCE_GROUP=<that name> APP_NAME=${APP_NAME} npm run deploy:azure
  If you do not remember it, send this message to whoever is helping you."
fi
if [ -z "$STORAGE_NAME" ]; then
  STORAGE_NAME="gl${APP_SLUG:0:12}$(openssl rand -hex 3)" # 3-24 lowercase letters and digits, globally unique
  say "Creating the storage account ${STORAGE_NAME} ..."
  "$AZ" storage account create --name "$STORAGE_NAME" --resource-group "$AZ_RESOURCE_GROUP" --location "$AZ_LOCATION" --sku Standard_LRS --kind StorageV2 >/dev/null
fi
STORAGE_KEY="$("$AZ" storage account keys list --account-name "$STORAGE_NAME" --resource-group "$AZ_RESOURCE_GROUP" --query "[0].value" -o tsv)" # check: flags
STORAGE_KEY="${STORAGE_KEY//$'\r'/}"
say "Preparing the data share (1 GB) ..."
"$AZ" storage share-rm create --resource-group "$AZ_RESOURCE_GROUP" --storage-account "$STORAGE_NAME" --name guardline-data --quota 1 >/dev/null # --quota is in GiB (checked in azure-cli storage _params.py)

# Container Apps environment and the link to the share.
if ! "$AZ" containerapp env show --name "$ENV_NAME" --resource-group "$AZ_RESOURCE_GROUP" >/dev/null 2>&1; then
  say "Creating the hosting environment (this can take a few minutes) ..."
  "$AZ" containerapp env create --name "$ENV_NAME" --resource-group "$AZ_RESOURCE_GROUP" --location "$AZ_LOCATION" >/dev/null
fi
"$AZ" containerapp env storage set --name "$ENV_NAME" --resource-group "$AZ_RESOURCE_GROUP" \
  --storage-name guardlinedata --azure-file-account-name "$STORAGE_NAME" --azure-file-account-key "$STORAGE_KEY" \
  --azure-file-share-name guardline-data --access-mode ReadWrite >/dev/null # flags checked in azure-cli _params.py
unset STORAGE_KEY

ENV_DOMAIN="$("$AZ" containerapp env show --name "$ENV_NAME" --resource-group "$AZ_RESOURCE_GROUP" --query properties.defaultDomain -o tsv)"
ENV_DOMAIN="${ENV_DOMAIN//$'\r'/}"
[ -n "$ENV_DOMAIN" ] || fail "Azure did not give an address for the hosting environment. Run this command again."
BASE_URL="https://${APP_NAME}.${ENV_DOMAIN}"

# 5. build the image in Azure's cloud builder ----------------------------------------------------------
GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
IMAGE="${ACR_SERVER}/guardline:${GIT_SHA}"
say "Building the image in Azure. A lot of technical text will scroll past; that is normal. This usually takes 1 to 5 minutes; keep this window open."
"$AZ" acr build --registry "$ACR_NAME" --image "guardline:${GIT_SHA}" --build-arg "GIT_SHA=${GIT_SHA}" "$ROOT"

# 6. create or upgrade the app ---------------------------------------------------------------------------
FIRST_RUN=0
ADMIN_SECRET_NEW=""
if [ "$APP_FOUND" = 0 ]; then
  FIRST_RUN=1
  ADMIN_SECRET_NEW="$(openssl rand -hex 12)"

  WORK="$(mktemp -d)"
  trap 'rm -rf "$WORK"' EXIT
  chmod 700 "$WORK"
  YAML="$WORK/app.yaml"
  ( umask 077; : > "$YAML" ) # the file holds secret values: owner only
  chmod 600 "$YAML"
  ENV_ID="$("$AZ" containerapp env show --name "$ENV_NAME" --resource-group "$AZ_RESOURCE_GROUP" --query id -o tsv)"
  ENV_ID="${ENV_ID//$'\r'/}"

  EXTRA_ENV=""
  [ -z "$OPENAI_BASE_URL" ] || EXTRA_ENV+="
        - name: OPENAI_BASE_URL
          value: \"${OPENAI_BASE_URL}\""
  [ -z "$SCREENER_MODEL" ] || EXTRA_ENV+="
        - name: SCREENER_MODEL
          value: \"${SCREENER_MODEL}\""

  # Every key below was checked against azure-cli's containerapp SDK models (dev branch, API
  # 2026-07-01) on 2026-11-28; the docs site was not reachable from the build session.
  cat > "$YAML" <<YAMLEOF
location: ${AZ_LOCATION}
properties:
  managedEnvironmentId: ${ENV_ID}
  configuration:
    activeRevisionsMode: Single
    ingress:
      external: true
      targetPort: 8080
      transport: auto
    registries:
    - server: ${ACR_SERVER}
      username: ${ACR_NAME}
      passwordSecretRef: registry-password
    secrets:
    - name: twilio-account-sid
      value: "${TWILIO_ACCOUNT_SID}"
    - name: twilio-auth-token
      value: "${TWILIO_AUTH_TOKEN}"
    - name: openai-api-key
      value: "${OPENAI_API_KEY}"
    - name: admin-secret
      value: "${ADMIN_SECRET_NEW}"
    - name: registry-password
      value: "${ACR_PASSWORD}"
  template:
    terminationGracePeriodSeconds: 20
    containers:
    - name: guardline
      image: ${IMAGE}
      resources:
        cpu: 0.25
        memory: 0.5Gi
      env:
        - name: TWILIO_ACCOUNT_SID
          secretRef: twilio-account-sid
        - name: TWILIO_AUTH_TOKEN
          secretRef: twilio-auth-token
        - name: OPENAI_API_KEY
          secretRef: openai-api-key
        - name: ADMIN_SECRET
          secretRef: admin-secret
        - name: TRUST_PROXY
          value: "1"
        - name: PORT
          value: "8080"
        - name: DB_PATH
          value: /data/guardline.db
        - name: PUBLIC_BASE_URL
          value: "${BASE_URL}"${EXTRA_ENV}
      volumeMounts:
      - volumeName: data
        mountPath: /data
      probes:
      - type: Liveness
        httpGet:
          path: /health
          port: 8080
      - type: Readiness
        httpGet:
          path: /health
          port: 8080
    scale:
      minReplicas: 1
      maxReplicas: 1
    volumes:
    - name: data
      storageType: AzureFile
      storageName: guardlinedata
      mountOptions: uid=1000,gid=1000,dir_mode=0750,file_mode=0640,nobrl,mfsymlinks,cache=none
YAMLEOF
  # minReplicas and maxReplicas 1: SQLite has one writer, and a sleeping app would miss calls.
  # uid/gid 1000 is the node user; nobrl because SQLite byte-range locks fail on SMB.
  say "Creating the app ${APP_NAME} ..."
  "$AZ" containerapp create --name "$APP_NAME" --resource-group "$AZ_RESOURCE_GROUP" --yaml "$YAML" >/dev/null # check: --yaml with a volume
  # Shown now as well as at the end: if the first start is slow and this script stops, a re-run
  # would only say "unchanged" (code review G4 minor 7).
  say ""
  say "Admin password:   ${ADMIN_SECRET_NEW}"
  say "                  You need it to open the dashboard. Save it in your password manager or write it on paper now."
  say ""
else
  SET_ARGS=("registry-password=${ACR_PASSWORD}")
  [ -z "$TWILIO_ACCOUNT_SID" ] || SET_ARGS+=("twilio-account-sid=${TWILIO_ACCOUNT_SID}")
  [ -z "$TWILIO_AUTH_TOKEN" ]  || SET_ARGS+=("twilio-auth-token=${TWILIO_AUTH_TOKEN}")
  [ -z "$OPENAI_API_KEY" ]     || SET_ARGS+=("openai-api-key=${OPENAI_API_KEY}")
  # admin-secret is never in this list: an existing admin password is never replaced.
  # shortcut: values go on the command line, so another user on this computer could see them in
  # `ps` for a moment.
  say "Saving settings (they are not shown) ..."
  "$AZ" containerapp secret set --name "$APP_NAME" --resource-group "$AZ_RESOURCE_GROUP" --secrets "${SET_ARGS[@]}" >/dev/null # --secrets takes a list (checked in _params.py); names are at most 20 characters
  UPDATE_ARGS=(--name "$APP_NAME" --resource-group "$AZ_RESOURCE_GROUP" --image "$IMAGE")
  # One --set-env-vars with several values: the flag takes a list, and a repeated flag would keep
  # only the last one (checked in azure-cli's containerapp _params.py, nargs='*').
  ENV_VARS=("PUBLIC_BASE_URL=${BASE_URL}")
  [ -z "$OPENAI_BASE_URL" ] || ENV_VARS+=("OPENAI_BASE_URL=${OPENAI_BASE_URL}")
  [ -z "$SCREENER_MODEL" ]  || ENV_VARS+=("SCREENER_MODEL=${SCREENER_MODEL}")
  UPDATE_ARGS+=(--set-env-vars "${ENV_VARS[@]}")
  # Container Apps starts the new revision before it stops the old one, and with nobrl SQLite's locks
  # do nothing between them: stop the old copy first. Calls in progress are put through by the
  # server's shutdown; new calls ring through by Twilio's fallback until the new copy answers.
  OLD_REV="$("$AZ" containerapp revision list --name "$APP_NAME" --resource-group "$AZ_RESOURCE_GROUP" --query "[?properties.active].name | [0]" -o tsv)" # check: query
  OLD_REV="${OLD_REV//$'\r'/}"
  # A new suffix every run, so a re-run on the same commit (same image tag) still makes a new
  # revision instead of leaving the old one switched off and nothing running (review 2 BLOCKER).
  REV_SUFFIX="d$(date +%s)"
  NEW_REV="${APP_NAME}--${REV_SUFFIX}"
  UPDATE_ARGS+=(--revision-suffix "$REV_SUFFIX")
  if [ -n "$OLD_REV" ]; then
    say "Stopping the running version (if you finished setup step 4, her calls ring through to her meanwhile) ..."
    "$AZ" containerapp revision deactivate --name "$APP_NAME" --resource-group "$AZ_RESOURCE_GROUP" --revision "$OLD_REV" >/dev/null || fail "Azure would not stop the running version. It is most likely still running as before. Run this command again; it is safe. If it fails again, send the last 20 lines above to whoever is helping you." # check: deactivating the only revision in Single mode
  fi
  # switch_back: stop the new revision and turn the old one on again; says truthfully whether that worked.
  switch_back() {
    # Never turn the old copy on while the new one may still run: two copies on one database file
    # can damage her data (review 3 MAJOR). A revision that was never created counts as stopped.
    if "$AZ" containerapp revision show --name "$APP_NAME" --resource-group "$AZ_RESOURCE_GROUP" --revision "$NEW_REV" >/dev/null 2>&1; then # check: show fails for a missing revision
      if ! "$AZ" containerapp revision deactivate --name "$APP_NAME" --resource-group "$AZ_RESOURCE_GROUP" --revision "$NEW_REV" >/dev/null 2>&1; then
        say "The new version could not be stopped, so the old one was left off to protect her saved calls. If you finished setup step 4, her calls still ring through to her, just not checked. Run this same command again in a few minutes; it is safe. If it fails again, send the last 20 lines above to whoever is helping you."
        return 0
      fi
    fi
    [ -n "$OLD_REV" ] || return 0 # nothing was running before, so there is nothing to switch back on
    if "$AZ" containerapp revision activate --name "$APP_NAME" --resource-group "$AZ_RESOURCE_GROUP" --revision "$OLD_REV" >/dev/null 2>&1; then
      say "The old version was switched back on."
    else
      say "The old version could NOT be switched back on. If you finished setup step 4, her calls still ring through to her, just not checked. Easiest fix: run this same command again; it is safe and starts a fresh copy. If it fails again, send the last 20 lines above to whoever is helping you."
    fi
  }
  say "Switching the server to the new version ..."
  if ! "$AZ" containerapp update "${UPDATE_ARGS[@]}" >/dev/null; then # check: update keeps volumes, probes and scale
    switch_back
    fail "The new version could not be started. Run this command again; it is safe."
  fi
fi
unset ACR_PASSWORD

# 7. wait for /health -----------------------------------------------------------------------------------------
say "Waiting for the server to start (up to two minutes) ..."
OK=0
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 "${BASE_URL}/health" 2>/dev/null | grep -q 'ok'; then OK=1; break; fi
  sleep 4
done
if [ "$OK" != 1 ] && [ "$APP_FOUND" = 1 ] && [ -n "${OLD_REV:-}" ]; then
  # The new version started but does not answer: go back to the one that worked (review 2 MAJOR 1).
  switch_back
  fail "The new version did not answer at ${BASE_URL}/health within two minutes.
  Run this command again in a few minutes; it is safe. If it fails again, send the last 20 lines of:  az containerapp logs show --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP}"
fi
[ "$OK" = 1 ] || fail "The server did not answer at ${BASE_URL}/health within two minutes.
  Wait one minute and run this command again; it is safe. If it stops again, send the last 20 lines of:  az containerapp logs show --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP}"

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

# 8. plain-words finish ---------------------------------------------------------------------------------------
say ""
if [ "$APP_FOUND" = 1 ]; then
  say "The server has been upgraded and is running. The setup you already finished in the dashboard has not changed."
else
  say "The server is running. It is not protecting anyone yet: no calls have been changed."
  say "Nothing happens to anyone's phone until you finish the setup steps in the dashboard."
fi
say ""
say "Dashboard:        ${BASE_URL}"
say "Twilio voice URL: ${BASE_URL}/voice/incoming"
if [ "$FIRST_RUN" = 1 ]; then
  say "Admin password:   ${ADMIN_SECRET_NEW}"
  say "                  Save it in your password manager or write it on paper now."
  say "                  It is not shown again after this run."
  say "                  If you lose it, you can make a new one with:"
  say "                    az containerapp secret set --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP} --secrets admin-secret='at least 12 characters'"
  say "                  Then restart the app so it picks up the new password:"
  say "                    az containerapp revision restart --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP} --revision \"\$(az containerapp revision list --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP} --query '[?properties.active].name | [0]' -o tsv)\""
  say "                  (Not yet tried on Azure. If it fails, the Azure portal's page for this app has a Restart button.)"
else
  say "Admin password:   unchanged (kept from the first run)."
  say "                  If this is your first successful deploy and you never saw the password, make a new one:"
  say "                    az containerapp secret set --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP} --secrets admin-secret='at least 12 characters'"
  say "                  Then restart the app so it picks up the new password:"
  say "                    az containerapp revision restart --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP} --revision \"\$(az containerapp revision list --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP} --query '[?properties.active].name | [0]' -o tsv)\""
  say "                  (Not yet tried on Azure. If it fails, the Azure portal's page for this app has a Restart button.)"
fi
say ""
say "Next: open the dashboard on your phone or computer and follow the 9 setup steps."
say "To upgrade this server later, run:  APP_NAME=${APP_NAME} npm run deploy:azure"
say "Before you rely on this server: place two test calls, restart the app, and check both calls are still in the dashboard."
say "If they are gone, the history is lost but her calls still ring through. If that happens, use Fly.io instead (docs/DEPLOY.md)."
