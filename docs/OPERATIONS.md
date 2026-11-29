# Running GuardLine day to day

This page is for whoever looks after the GuardLine server: the family member who set it up, or a friend helping them. Setting it up is in `docs/DEPLOY.md`. Every command here was run on a test copy unless it is marked "not yet tried on Fly/Azure".

The rule behind all of it: if GuardLine is down, slow or unsure, her calls still ring through to her. Nothing on this page can stop a call reaching her. The worst case is a call that rings through without being checked.

## 1. Know when it is down

There are three layers. Set up all three. Together they take about 10 minutes.

| What fails | What happens to her calls | Who is told |
|---|---|---|
| The model provider (OpenAI credit, a bad key, an outage) | They ring through with a spoken caution | The family gets the push alert "GuardLine: screening is not working" |
| The whole server (crash, host outage, restart) | Twilio cannot reach the server, so it uses the number's fallback and rings her directly (setup step 4) | Nobody, unless you set up the uptime monitor below |
| Twilio itself, or the Twilio balance running out | Calls may not reach her at all | Twilio's own emails, if you turn them on |

**Health address.** `GET https://<your server>/health` answers `{"status":"ok","version":"..."}` and also reads the database. A lost or read-only data volume answers 503. Fly.io checks it every 15 s (`fly.toml`), and Azure checks it with liveness and readiness probes (`scripts/deploy-azure.sh`). A failing server is restarted by the host.

**Uptime monitor (do this).** Any free uptime-monitoring service that checks a web address every few minutes will do (check its current free limits yourself). Give it the health address, ask for an alert after 2 failures in a row, and send the alert to the family member's email or phone, not to her.

**Twilio alerts.** In the Twilio Console, turn on auto-recharge under Billing. Under Monitor, set an email alert for webhook failures (error 11200, "HTTP retrieval failure"). Not yet tried: the menu names are from memory of the Twilio Console.

## 2. Logs

Where to read them:
- Fly.io: `fly logs --app <app>`.
- Azure: `az containerapp logs show --name <app> --resource-group <group> --follow`.

**What is in them:**
- Start-up lines.
- One line per call: the Twilio call id, the outcome and why (for example `forwarded (rules)`), and the caller's number shortened to its last 4 digits.
- Failures, in plain words.

**What is never in them:**
- Full phone numbers.
- Email addresses.
- What anyone said on a call.
- Saved facts.
- Passwords and keys.

`src/log-hygiene.ts` checks every log line before it is written, including error messages from Twilio or the model provider, which sometimes repeat a phone number. It masks anything that looks like a phone number or an email (`[number …09]`, `[email]`) and cuts any line longer than 600 characters. `tests/ops.test.ts` runs a whole call that goes wrong in every way and proves that none of those reach the log.

The known limit: if a provider's error message ever quoted call text word for word, a short piece of it could get through before the 600-character cut. GuardLine's own log lines never include call text.

The host keeps logs on its own schedule, apart from GuardLine's retention setting. Check how long your host keeps them.

## 3. Restarts and upgrades with a call in progress

When the host stops the server (an upgrade, a restart, a machine move), it sends a stop signal. GuardLine then does these things in order (`src/shutdown.ts`):
1. It takes no new calls.
2. Every call it is still checking is rung straight through to her within about 5 seconds, with no caution. The call list records it as "put through without a check" because GuardLine was restarting.
3. It waits for open connections to finish.
4. It closes the database cleanly and exits.

If something hangs, it stops itself after 15 seconds. The host's own limit is 20 seconds (`kill_timeout` in `fly.toml`, `terminationGracePeriodSeconds` on Azure). A call that arrives while the server is down goes to Twilio's fallback and rings her directly.

`tests/ops.test.ts` proves this with a call in the middle of its questions.

So: upgrade when few calls come in, for example in the evening, and expect a minute without screening.

## 4. Backups

The backup is one file holding every call record, transcript, saved fact and setting. It does not hold the sign-in key, so everyone signs in again after a restore. Treat it like a password: do not email it or put it in a shared folder.

**Make one (from your own computer).**
```bash
GUARDLINE_URL=https://<your server> npm run backup                # asks for the admin password
GUARDLINE_URL=https://<your server> npm run backup -- ~/guardline-backups
```

It saves `guardline-backup-<date and time>.db`, readable only by you, and checks it (the file header, a full database integrity check, and the row counts). The admin password is sent in a header read from a private temporary file, never on a command line. The dashboard's Settings page has the same download ("Download a copy of all GuardLine data").

**How often.** Weekly is enough for one family. On a computer that is always on, for example:
```
# crontab -e   (Sunday 20:00; the password comes from a file only you can read)
0 20 * * 0  cd ~/NJX-hacks26 && GUARDLINE_URL=https://<your server> ADMIN_SECRET="$(cat ~/.guardline-admin)" npm run backup -- ~/guardline-backups
```

Old backups are not deleted for you. Delete the ones you no longer need, because each one keeps calls that GuardLine's own retention setting has already deleted.

**Check a backup** at any time: `npm run restore -- --verify <file>`.

Fly.io also keeps daily snapshots of the volume for 14 days (`snapshot_retention` in `fly.toml`). Those snapshots are a second safety net, not a copy you hold yourself.

## 5. Restore

Restore only when the database is lost or damaged. The server swaps the backup in on its next start, before it opens the database, so you never edit the database while it is in use. The old database is kept beside it as `guardline.db.before-restore-<date>`.

1. Check the file: `npm run restore -- --verify guardline-backup-....db`.
2. Upload it next to the database as **`guardline.db.restore`**:
   - **Fly.io** (not yet tried on Fly):
     ```bash
     fly ssh sftp shell --app <app>
     #   sftp> put guardline-backup-....db /data/guardline.db.restore
     ```
   - **Azure** (not yet tried on Azure):
     ```bash
     az storage file upload --account-name <storage account> --share-name guardline-data \
       --source guardline-backup-....db --path guardline.db.restore
     ```
     (`--account-key` or `--auth-mode login` may be needed.)
3. Restart the server:
   - Fly: `fly apps restart <app>` (not yet tried on Fly).
   - Azure: `az containerapp revision restart --name <app> --resource-group <group> --revision <active revision>` (not yet tried on Azure).
4. Read the log. It says either "Restored the database from guardline.db.restore" or "Did NOT restore ... Kept the current database". A damaged file is renamed `guardline.db.restore-rejected-<date>`, and GuardLine keeps running on the data it had.
5. Open the dashboard, sign in again and check the call list.
6. Once it looks right, delete the old copy. Use `fly ssh console --app <app>` then `rm /data/guardline.db.before-restore-*`, or delete it from the share in the Azure portal. Until then it is a second copy of her data that "Delete everything" does not reach.

**On your own computer or a plain Docker host**, stop the server and run:
```bash
npm run restore -- guardline-backup-....db --db /path/to/guardline.db --yes-server-is-stopped
```

Tested: `tests/deploy-restore.test.ts` and `tests/restore-at-start.test.ts` run a full round trip:
- a backup taken through the real backup route;
- a restore into an empty place and over an existing database;
- damaged files refused with the live data left unchanged;
- the server starting on the restored data.

By hand, the real server was started with a `.restore` file beside its database. It swapped the file in and answered `/health`.

## 6. Running exactly one copy

GuardLine keeps everything in one SQLite file, so exactly one server may run.
- Fly.io: `fly deploy --ha=false`, and `fly scale count 1 --app <app>` if a second machine ever appears.
- Azure: `minReplicas: 1` and `maxReplicas: 1`.

An Azure upgrade starts the new copy before it stops the old one, so for a few seconds two copies can have the database open. On Azure, upgrade when no call is likely. Also make a backup first: SQLite on an Azure Files share has not been proven (see the note at the top of `scripts/deploy-azure.sh`).

## 7. When something is wrong

| You see | Do this |
|---|---|
| Push alert "GuardLine: screening is not working" | Add credit, or replace the key, at your model provider. Then make a test call. |
| Uptime monitor says down | Fly: `fly status --app <app>`, then `fly logs --app <app>`. Azure: `az containerapp logs show ...`. Re-running the deploy script is safe. |
| Every call shows as not checked, and the log says "Twilio signature check failed" | `PUBLIC_BASE_URL` does not match the address set in Twilio (`docs/DEPLOY.md`, section 7). |
| `/health` answers "database unavailable" | The data volume is missing or full. Fly: `fly volumes list --app <app>`. Restore from a backup if the data is gone. |
| Lost the admin password | Set a new one: `fly secrets set ADMIN_SECRET=...`, or on Azure `az containerapp secret set ... admin-secret=...` then restart. |
