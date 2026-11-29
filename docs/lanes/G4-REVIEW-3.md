# G4 review 3: deploy and operations, as of 1a38986

Reviewed by Claude Opus 5.5, 2026-11-28. The four test files pass (37 tests). Experiments are in /tmp/claude-0/g4r3/. This review leaves out what G4-CODE-REVIEW.md and G4-REVIEW-2.md already raised, and what G4.md says was left on purpose.

These review 2 fixes hold:
- the `--revision-suffix` on every Azure upgrade;
- the `|| fail` when Azure will not stop the old revision;
- the switch-back after a failed update or a /health timeout, which is tested;
- the main-file-first restore rollback and the `RestoreIncompleteError` text;
- the cut at a space before matching, and the count, which can no longer go negative;
- the exact `localhost` match, and `exit 1` when the backup check fails.

The 7b check is safe under `set -Eeuo pipefail`. `status_of` runs inside `$(...)` with `|| true`, so a curl that cannot connect does not fire `on_error`. Tested with no server listening: the script exits 0.

If the restore cannot put the old data back, the server opens a new, empty database. Calls still fail open there: a call to a number with no protected person gets a 503, so Twilio's fallback rings her (`src/twilio.ts:75-80`).

## BLOCKER
None.

## MAJOR
1. **Switching back can leave two copies on one database file, and the script says all is well.** `scripts/deploy-azure.sh:368-372`.
   - `switch_back` stops the new revision with `|| true`, then starts the old one whether or not the stop worked.
   - If Azure refuses to stop the new revision (review 2 already doubted that Single mode allows deactivating the latest one), both copies run on the SMB share with `nobrl`. That is the two-writer case the stop-first design exists to prevent, and it can corrupt her database.
   - Seen with the fake `az` (deactivate of `--d*` fails, /health times out): `revision activate ... rev1` still runs, and it prints "The old version was switched back on."
   - Fix: `if ! "$AZ" containerapp revision deactivate ... "$NEW_REV" ...; then say "The new version could not be stopped, so the old one was left off. ..."; return 0; fi`. Treat "revision not found" from a failed `update` as stopped: check first with `revision show`, or match the error text. Add a test with the fake that refuses to stop `--d*`.

## MINOR
1. **"no answer" is never shown.** `deploy-fly.sh:206,212`, `deploy-azure.sh:403,409`. `curl -w '%{http_code}'` prints `000` when it cannot connect, so `${API_CODE:-no answer}` shows "000" to a non-technical reader. Fix: `[ "$API_CODE" = 000 ] && API_CODE="no answer"`, or `${API_CODE/#000/no answer}`.
2. **With nothing to go back to, a slow start is switched off.** `deploy-azure.sh:369-370,392-394`.
   - When `OLD_REV` is empty on an upgrade, `switch_back` still stops the new revision. A new revision that only needed more than two minutes (cold image pull, an SMB mount, a restore at start) is turned off. Nothing is left running, and every re-run can end the same way.
   - This happens on the re-run that the "could NOT be switched back on" text tells the user to do. Calls still ring through by the fallback.
   - Fix: in the /health-timeout path, call `switch_back` only when `OLD_REV` is set.
3. **An upgrade without the original `AZ_LOCATION` stops at once.** `deploy-azure.sh:160`. `az group create --location eastus` fails on an existing group that is in another region (InvalidResourceGroupLocation, from memory of az, not tried). The user gets the generic text, and every re-run stops the same way. Nothing is changed. Fix: run `group create` only when `GROUP_EXISTS` is `false`.
4. **The build upload can carry her data.** `.dockerignore:9-14`.
   - `*.db`, `*.db-*`, `*.db.*` and `.env` match only at the root of the build context. `npm run backup -- backups` writes `backups/guardline-backup-*.db` inside the repository. That file, and a `.env.local`, are uploaded to Fly's remote builder or to `az acr build`. They are not copied into the image.
   - Fix: add `**/*.db`, `**/*.db-*`, `**/*.db.*` and `**/.env*`.
5. **Two doc claims do not match the code.**
   - `docs/OPERATIONS.md:17` says "A failing server is restarted by the host". On Fly, `[[http_service.checks]]` only stop traffic being routed to the machine; as far as I know they do not restart it (not checked: fly.io docs not reachable). Azure's liveness probe does restart. Say "Fly stops sending traffic to it; Azure restarts it", and let the uptime monitor cover the rest.
   - `OPERATIONS.md:104` lists only two log outcomes. It leaves out the third: "Did NOT restore ... may be running without her saved calls" (`src/restore.ts:268`). In that case the steps should be to stop and send the log, not to check the call list.
