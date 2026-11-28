# Deploying and running GuardLine on Fly.io

GuardLine runs as ONE always-on Fly machine with a 1 GB volume holding the SQLite database. Never scale it to two machines (SQLite has one writer and a volume attaches to one machine). You need accounts at Fly.io (a card is required), Twilio (upgraded from trial, with one number) and OpenAI (with some credit). The script works on macOS and Linux; on Windows, use WSL.

## 1. Deploy with the script

```bash
git clone https://github.com/RyanFDing/NJX-hacks26 && cd NJX-hacks26 && git checkout finish
npm install            # only needed to run `npm run`; or call the script directly (below)
fly auth login         # once; the script checks this for you
npm run deploy:fly     # same as: bash scripts/deploy-fly.sh
```

It asks for an app name, a region (default `iad`), your Twilio Account SID and Auth Token, and your OpenAI key (hidden as you type). To skip questions, set `APP_NAME`, `FLY_REGION`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `OPENAI_API_KEY` in the environment first.

It then creates the app and the volume `guardline_data` if they are missing, makes an admin password (first run only), sets `PUBLIC_BASE_URL`, saves the secrets, deploys, waits for `/health`, and prints:

- the dashboard address,
- the admin password (first run only: write it down, it is not shown again),
- the Twilio voice address `https://<app>.fly.dev/voice/incoming`,
- "Next: open the dashboard and follow the 9 setup steps."

It never prints your Twilio token or OpenAI key, and it never edits the committed `fly.toml` (it uses a temporary copy with your app name). Running it again is safe: it rebuilds and redeploys and leaves your secrets and password alone. Lost the admin password? Set a new one: `fly secrets set ADMIN_SECRET='at least 12 characters' --app <app>`.

## 2. Deploy by hand

```bash
# 1. put your app name in fly.toml (app = "..."), then:
fly launch --no-deploy --copy-config
fly volumes create guardline_data --size 1 --region iad
fly secrets set --stage \
  ADMIN_SECRET="$(openssl rand -base64 18)" \
  PUBLIC_BASE_URL=https://<your-app>.fly.dev \
  TWILIO_ACCOUNT_SID=AC... TWILIO_AUTH_TOKEN=... OPENAI_API_KEY=sk-...
fly deploy
curl https://<your-app>.fly.dev/health     # should answer {"status":"ok", ...}
```

`PUBLIC_BASE_URL` must be exactly `https://<your-app>.fly.dev`, with no trailing slash and no typo (see section 7). The admin password is whatever you set as `ADMIN_SECRET`; read it back from your own notes, Fly will not show it.

## 3. Updating to a new version

```bash
git pull && npm run deploy:fly
```

The database upgrades itself on start (new columns are added, nothing is dropped). To roll back, check out the older version with git and run it again.

## 4. Backups

- **Volume snapshots (Fly does these automatically).** List them: `fly volumes snapshots list <volume-id> --app <app>` (get the id from `fly volumes list --app <app>`). # uncertain: argument form; and how many days Fly keeps them, check Fly's current docs. Take one now: `fly volumes snapshots create <volume-id>` # uncertain: subcommand name.
- **Download a backup.** In the dashboard, the admin sees a "Download a backup" button (it calls `GET /api/backup`, admin only). Save the file somewhere safe. It contains call transcripts and personal facts: treat it like a password.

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

**Twilio balance.** If your Twilio balance runs out, calls stop being screened and may fail to reach her at all, and the Twilio-hosted fallback stops too. In the Twilio console, open Billing and turn on **auto-recharge**, and keep the card current.

**OpenAI credit.** If your OpenAI credit runs out (or the key is wrong or revoked), GuardLine fails open: calls ring through to her unscreened, and the family gets a push alert, "screening service is not answering". If you get that alert, add credit at platform.openai.com and make a test call. Consider turning on OpenAI's auto-recharge too.

**Wrong `PUBLIC_BASE_URL`.** Twilio signs every webhook with the exact address it called. If `PUBLIC_BASE_URL` does not match (typo, `http` instead of `https`, old app name, trailing slash), every call fails the signature check and is not screened. The server logs it: `Twilio signature check failed for ... PUBLIC_BASE_URL must be exactly the address set in Twilio.` See it with `fly logs --app <app>`. Fix:

```bash
fly secrets set PUBLIC_BASE_URL=https://<your-app>.fly.dev --app <app>
```

and make sure the number's voice URL in Twilio is `https://<your-app>.fly.dev/voice/incoming`. Re-running `npm run deploy:fly` with the same app name also resets it.

## Other useful commands

`fly logs --app <app>` (live log), `fly status --app <app>`, `fly secrets list --app <app>` (names only, values are never shown), `fly ssh console --app <app>`.
