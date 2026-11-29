# Deploying and running GuardLine on Fly.io

Once the three accounts exist, this takes about 10 to 20 minutes (estimate; not yet timed by a real person). Making the accounts first adds 20 to 30 minutes, and the setup screens about 15 more, which is why the README says about an hour in all. Have these ready before you start: a Fly.io account (it asks for a card), a Twilio account that has been upgraded from the free trial and has one phone number, and an OpenAI account with some credit. You will paste three secret values. Nothing is connected to a real phone until you finish the dashboard steps, so if something stops, nobody's calls are affected.

This script has not yet been run by many people. If a message makes no sense, stop and ask: it is not you.

The script works on macOS and Linux; on Windows, use WSL. You need Node and npm only for the `npm run` shortcut. If you do not have Node installed, run only:  `bash scripts/deploy-fly.sh`

## 1. Deploy with the script

```bash
git clone https://github.com/RyanFDing/NJX-hacks26 && cd NJX-hacks26 && git checkout finish   # "finish" is the branch with the finished version
fly auth login         # once; the script checks this for you
npm run deploy:fly     # same as: bash scripts/deploy-fly.sh
```

It asks for an app name (it becomes part of the web address, so do not use your family name; for example `guardline-mom-7f3`), a region (default `iad`), your Twilio Account SID and Auth Token, and your OpenAI key (hidden as you paste; it answers "Got it." after each). To skip questions, set `APP_NAME`, `FLY_REGION`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `OPENAI_API_KEY` in the environment first.

It then creates the app and the volume `guardline_data` if they are missing, makes an admin password (first run only), sets `PUBLIC_BASE_URL`, saves the secrets, deploys, waits for `/health`, and prints:

- the dashboard address,
- the admin password (first run only: save it in a password manager or write it on paper; it is not shown again),
- a reminder that the server is running but not protecting anyone yet,
- "Next: open the dashboard and follow the 9 setup steps."

It never prints your Twilio token or OpenAI key, and it never edits the committed `fly.toml` (it uses a temporary copy with your app name). A lot of technical text scrolls past during the build; that is normal. Running it again is safe: it rebuilds and redeploys and leaves your secrets and password alone. If the first run stopped before it printed the password, set a new one with the command at the end of this paragraph. To upgrade later it reminds you of the exact command (`APP_NAME=<app> npm run deploy:fly`). If you type a different name on a re-run it says it will make a NEW, empty server and waits for Enter; press Ctrl-C and run `fly apps list` if you meant to upgrade. Lost the admin password? Set a new one: `fly secrets set ADMIN_SECRET='at least 12 characters' --app <app>`.

## 2. Deploy by hand

```bash
# 1. put your app name in fly.toml (app = "..."), then:
fly launch --no-deploy --copy-config
fly volumes create guardline_data --size 1 --region iad
fly secrets set --stage \
  ADMIN_SECRET="$(openssl rand -base64 18)" \
  PUBLIC_BASE_URL=https://<your-app>.fly.dev \
  TWILIO_ACCOUNT_SID=AC... TWILIO_AUTH_TOKEN=... OPENAI_API_KEY=sk-...
fly deploy --ha=false   # one machine only; check: flag from memory of Fly docs
curl https://<your-app>.fly.dev/health     # should answer {"status":"ok", ...}
```

The Twilio voice address is `https://<your-app>.fly.dev/voice/incoming` (dashboard setup step 4 sets it for you). `PUBLIC_BASE_URL` must be exactly `https://<your-app>.fly.dev`, with no trailing slash and no typo (see section 7). The admin password is whatever you set as `ADMIN_SECRET`; read it back from your own notes, Fly will not show it.

## 3. Updating to a new version

```bash
git pull && npm run deploy:fly
```

The database upgrades itself on start (new columns are added, nothing is dropped). To roll back, check out the older version with git and run it again.

## 4. Backups

- **Volume snapshots (Fly does these automatically).** List them: `fly volumes snapshots list <volume-id> --app <app>` (get the id from `fly volumes list --app <app>`). # uncertain: argument form; and how many days Fly keeps them, check Fly's current docs. Take one now: `fly volumes snapshots create <volume-id>` # uncertain: subcommand name.
- **Download a backup.** In the dashboard, open Settings and press "Download a copy of all GuardLine data" (it calls `GET /api/backup`, admin only). Save the file somewhere safe. It contains call transcripts and personal facts: treat it like a password.

Do one real download after setup, so you know it works.

## 5. Restoring a backup

Restore only when the database is lost or damaged. Commands marked uncertain were written without access to Fly; run them once on a test app before you need them.

```bash
fly ssh sftp shell --app <app>               # uncertain: needs a running machine
#   sftp> rm /data/guardline.db-wal          (uncertain; ignore "not found")
#   sftp> rm /data/guardline.db-shm          (uncertain; ignore "not found")
#   sftp> put guardline-backup.db /data/guardline.db
fly machine restart <machine-id> --app <app> # restart so the server reopens the file. # uncertain
```

Fly's ssh needs a running machine, so "stop" here means: do the `put` and the restart straight away, and keep the family from relying on screening for those few minutes (calls fail open to her phone). If the shell cannot overwrite the file while the server holds it, stop the machine with `fly machine stop <machine-id>`, then `fly machine start <machine-id>`, then redo the `put` quickly (# uncertain). Check the dashboard afterwards.

A volume snapshot can be restored into a NEW volume: `fly volumes create guardline_data --snapshot-id <id> ...` # uncertain; then remove the old one.

## 6. Know when it is down: a free uptime monitor

The server answers `GET https://<app>.fly.dev/health` with `{"status":"ok"}`. Any free uptime-monitoring service that checks a web address every few minutes and emails or messages you on failure will do: give it that address and ask for an alert after two failures. (Check the service's current free limits yourself.) If the server is down, a call is rung straight through to her if you finished setup step 4 (the Twilio fallback), but nobody is told that screening stopped, so the monitor matters.

## 7. Warnings

**One install per family.** The admin password (`ADMIN_SECRET`) reads every person's calls, transcripts and saved facts on the install, can change any person's settings and can download the whole database. Run one install per family, with one trusted admin. Do not let unrelated families share an install; a family code is a narrower view, not a separate account.

**Twilio balance.** If your Twilio balance runs out, calls stop being screened and may fail to reach her at all, and the Twilio-hosted fallback stops too. In the Twilio console, open Billing and turn on **auto-recharge**, and keep the card current.

**OpenAI credit.** If your OpenAI credit runs out (or the key is wrong or revoked), GuardLine fails open: calls ring through to her without being screened, she hears a spoken caution first, and the family gets a push alert titled "GuardLine: screening is not working". If you get that alert, add credit at platform.openai.com and make a test call. Consider turning on OpenAI's auto-recharge too.

**Wrong `PUBLIC_BASE_URL`.** Twilio signs every webhook with the exact address it called. If `PUBLIC_BASE_URL` does not match (typo, `http` instead of `https`, old app name, trailing slash), every call fails the signature check and is not screened. The server logs it: `Twilio signature check failed for ... PUBLIC_BASE_URL must be exactly the address set in Twilio.` See it with `fly logs --app <app>`. Fix:

```bash
fly secrets set PUBLIC_BASE_URL=https://<your-app>.fly.dev --app <app>
```

and make sure the number's voice URL in Twilio is `https://<your-app>.fly.dev/voice/incoming`. Re-running `npm run deploy:fly` with the same app name also resets it.

## 8. Test deploy on Azure Container Apps (temporary, not for keeping data)

On 2026-11-28 Ryan ran a one-off test deploy on Azure, with no Twilio number connected, and then tore it down. It shows the image runs outside Fly.io. It is **not** a way to run GuardLine for a family: there was no volume, so the database lived on the container's own disk and is lost on every restart or redeploy.

What was done (commit `41ed87f`):
- The `Dockerfile` built first time in Azure's cloud builder (`az acr build`, 56 seconds).
- It ran on Azure Container Apps with 0.25 vCPU, 0.5 GiB, 1 replica, ingress on port 8080, `TRUST_PROXY=1` and `PUBLIC_BASE_URL` set to the app's address.
- The model settings pointed at an Azure OpenAI-compatible endpoint: `OPENAI_BASE_URL=https://<resource>.openai.azure.com/openai/v1` and `SCREENER_MODEL` set to an Azure deployment name. The server check accepted it.

What passed on the live address:
- `/health` 200 with the version.
- The dashboard page loaded. API requests without login got 401.
- Unsigned and wrongly signed `/voice/incoming` got 403.
- Admin login worked, and a fictional person could be created and listed. A bad phone number got 400.
- A foreign `Origin` got 403. Nine wrong passwords locked the address out.
- The security headers were present (CSP, HSTS, `nosniff`, `X-Frame-Options: DENY`).

Not tested there: a real call, the Twilio-hosted backup, the voice model through Azure, and backups. To keep data on Azure you would need a mounted volume (Azure Files) for `DB_PATH`, and exactly one replica.

Two fixes came out of it: the server check no longer sends you to platform.openai.com when `OPENAI_BASE_URL` is another provider, and the correct admin password is no longer refused while an address is locked out.

## Other useful commands

Never scale GuardLine to two machines: it keeps its history in a single database file on a single volume. Run exactly one machine.


`fly logs --app <app>` (live log), `fly status --app <app>`, `fly secrets list --app <app>` (names only, values are never shown), `fly ssh console --app <app>`.
