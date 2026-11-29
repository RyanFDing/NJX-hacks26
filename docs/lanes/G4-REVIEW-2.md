# G4 review 2: fixes after the first code review (e10480f, 3ce86ef, a4c69aa, 7a6b0ba, dd26dab)

Reviewed by Claude Opus 5.5, 2026-11-28. The four test files pass (29 tests). Experiments are in /tmp/claude-0/g4r2/. This review does not repeat findings from G4-CODE-REVIEW.md.

These fixes are correct: the `|| fail` lookups (they do not fire the ERR trap twice under `set -Eeuo pipefail`), the stop when the registry or storage lookup is empty on an upgrade, the password printed right after `containerapp create`, `KEY_RE` (it rejects `"`, `\` and whitespace), the HEALTHCHECK following PORT, and ignoring `chmod` failures. The restore never deletes the old database or the backup. The log filter keeps SIDs (`CA` + 32 hex), `[CA..]`, ISO timestamps, ports and `1.0.0+abc1234` unchanged.

## BLOCKER
1. **On Azure, re-running an upgrade on the same commit leaves the server with no running version.** `scripts/deploy-azure.sh:346-356`.
   - The image tag is `guardline:<short sha>`. On the same commit, `containerapp update` gets an identical template, and Container Apps makes a new revision only when the template changes. But the old revision was just deactivated, so nothing runs.
   - Reached by the script's own advice after a slow start ("run this command again; it is safe"), or by a re-run only to change a key. /health never answers, every later re-run does the same, and calls ring through unchecked until someone re-activates the revision by hand.
   - Not run on Azure. This comes from how revisions behave; the fake `az` cannot show it.
   - Fix: pass `--revision-suffix "d$(date +%s)"` to `containerapp update` so every run makes a new revision.

## MAJOR
1. **A new version that starts but never passes /health leaves her with no server, and the script does not say so.** `deploy-azure.sh:353-368`.
   - Before 7a6b0ba, Single mode kept the old revision serving until the new one was ready. Now the old one is already off.
   - The rollback runs only if `update` itself exits non-zero. A crash-looping image, or a failed mount, gets the generic timeout text "run again; it is safe".
   - Fix: when the upgrade's health wait times out and OLD_REV is set, run `revision activate "$OLD_REV"` and say that the old version is back on.
2. **If Azure refuses `revision deactivate`, every Azure upgrade stops at that line, with the generic on_error text.** `deploy-azure.sh:350`.
   - The script marks this step "check: deactivating the only revision in Single mode". Azure is expected to refuse to deactivate the latest revision in this mode. Not verified.
   - Fix: run the step once on the throwaway app. If Azure refuses, `fail` with the portal steps instead of relying on the ERR trap.

## MINOR
1. **The failure text can claim the old version was switched back on when it was not.** `deploy-azure.sh:354-355`. The `activate` runs with `|| true`, then the text says "The old version was switched back on". Fix: set a flag only when `activate` succeeds, and pick the message from it.
2. **CR stripping covers only the lookups.** `deploy-azure.sh:179,180,196,210,233`.
   - `ACR_SERVER`, `ACR_PASSWORD`, `STORAGE_KEY`, `ENV_DOMAIN` and `ENV_ID` keep a trailing `\r` from `az.exe`. On an upgrade, `env storage set` would then replace a working storage key with a broken one, before the old revision is stopped. `GROUP_EXISTS` is still not checked to be exactly `true` or `false`.
   - Fix: one wrapper, `azq() { local o; o="$("$AZ" "$@")" || return; printf '%s' "${o//$'\r'/}"; }`, used for every `-o tsv` call.
3. **The admin password text contradicts itself.** `deploy-azure.sh:324,384`. Line 324 says "It is shown again at the end", and the end says "This is the only time it is shown". Fix: drop the second sentence on a first run.
4. **A failed restore can still start the server on an empty database.** `src/restore.ts:92-96`.
   - If a rename back fails ("best effort"), the old DB stays at `.before-restore-*`, `index.ts` opens a new empty DB, and the log says "still running on the data it had before". An `rmSync` that throws in line 93 skips the whole rollback.
   - The moves are undone in reverse order. If the main file fails to move back after `-wal` and `-shm` did, the old `-wal` sits next to a new empty DB, and SQLite may replay it into that DB.
   - Fix: wrap each rollback step in its own try, move the main file back first, and stop at the first failure. If the rollback is incomplete, throw a distinct error naming the `.before-restore-*` path, and have index.ts exit 1 instead of opening a new DB (calls still ring through by Twilio's fallback).
5. **Cutting before matching can leak part of an email or phone number, and the count can go negative.** `src/log-hygiene.ts:21-30`.
   - The text is cut at character 800 before the patterns run. If emails earlier in the line shrink to `[email]`, a token cut at 800 moves into the 600 characters kept. Seen: `... grandson. … [-504 characters cut]` (local part leaked, count negative). A number cut to 6 digits or fewer would leak the same way.
   - Fix: `text = text.slice(0, 800).replace(/\S*$/, '')`. Compute the count as `originalLength - 600`.
6. **Encoded spaces still hide a number from the log filter.** `log-hygiene.ts:12`. `%2B1%20555%20867%205309` and form-encoded `%2B1+555+867+5309` are left unchanged. Fix: `[  ().\/-]` becomes `(?:[  ().\/+-]|%20)`.
7. **New false positives in the log filter.**
   - Masked now: `GIT_SHA=1234567` (`_` no longer protects), an all-digit short sha (about 4% of the time: `1.0.0+1234567` becomes `1.0.0+[number …67]`), 13-digit epoch milliseconds, `1234567 ms`, and byte counts of 1,000,000 or more.
   - The `DATE` exception also skips any 4-2-2(-2) digit group, for example `0612-34-56 78`. Fix: `^(?:19|20)\d\d-(?:0[1-9]|1[0-2])-\d\d`.
8. **The backup script accepts a lookalike host, and it exits 0 when the backup check fails.** `scripts/deploy-backup.sh:16,68-70`.
   - `http://localhost*` also accepts `http://localhost.evil.example`. When the check reports FAILED, the script still exits 0, so the cron job in OPERATIONS.md:69 never notices.
   - Fix: allow only `http://localhost`, `http://localhost:*`, `http://127.0.0.1` and `http://127.0.0.1:*`, and `exit 1` after the FAILED message.
9. **A missing APP_NAME with no terminal gives the generic error text.** `deploy-azure.sh:63` and `deploy-fly.sh:64`. Without a TTY, `read` hits EOF and fires the ERR trap's generic text, not "APP_NAME is not valid". Fix: add `[ -t 0 ] || fail "Set APP_NAME."` before the `read`.

## Tests that do not prove their claim
1. **One fix is not tested at all.** No test covers the restore rollback (`restore.ts:92-96`). Fix: inject a failure, for example a directory at `<prefix>-wal`, or an `initDb` that throws. Then assert that `guardline.db` and its rows are back.
2. **The deploy test misses three cases.** `tests/deploy-scripts.test.ts:195`:
   - The empty-registry branch is never run, despite the test's name. Nothing covers an `update` failure and the re-activate. The fake `az` returns no `\r` for `acr show` or `credential`, so the CR cases in MINOR 2 go unseen.
3. **The timing check may be flaky.** `tests/ops.test.ts:158` expects under 200 ms of wall time and may fail on a slow CI runner. Allow 1000 ms.
