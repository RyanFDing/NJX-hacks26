# G4 psychologist review: deploy and operations text (Azure script, backup/restore, shutdown, OPERATIONS, DEPLOY 4/5/6/8)

VERDICT: CHANGES (9 BLOCKER/MAJOR, 8 MINOR)

Mode: review. Read: deploy-azure.sh, deploy-backup.sh, deploy-restore.ts, src/restore.ts, src/shutdown.ts, src/log-hygiene.ts, src/call-flow.ts (failOpenForShutdown), docs/OPERATIONS.md, docs/DEPLOY.md. Not repeated: findings settled in PSYCH-REVIEW-3 (Fly script wording, "NEW, empty server" prompt, password-shown-once text). Evidence labels: code (read in this repo), my inference.

People: Margaret, 80s, protected. Dana, 40s, not an engineer, anxious, following a guide at night, back in week two to upgrade or when something breaks. The innocent caller, who only meets this text as a few seconds of silence or a hand-off.

## BLOCKER

### B1. OPERATIONS.md, second paragraph (top of page)
Dana reads "Nothing on this page can stop a call reaching her. The worst case is a call that rings through without being checked." and relaxes. The page's own table says a Twilio balance running out means "Calls may not reach her at all", and DEPLOY section 7 says the fallback stops too. A server outage only rings her through if setup step 4 (the fallback) was finished (DEPLOY section 6 says so; this page does not). Evidence: code and docs, contradiction on the same page. Dana ends up believing the worst case is harmless. The worst case is Margaret's phone not ringing, or a scam call not screened. Replace with:
`If GuardLine is down, slow or unsure, her calls should still ring through to her, as long as you finished setup step 4 (the Twilio fallback) and your Twilio balance is not empty. The usual worst case is a call that rings through without being checked. The one case where calls may not reach her at all is Twilio itself failing or its balance running out, so turn on auto-recharge (section 1).`

### B2. deploy-azure.sh, ERR trap (line 33) on a re-run
The trap says "Nothing is connected to a real phone yet, so no one is affected." That is true on a first run. On an upgrade (the week-two case) Margaret's calls are already going through this server, and the failure may have hit mid-switch. Dana is told nothing is at stake when something is, and, worse, if the old server is still fine she is not told that. Evidence: code (trap is unconditional; APP_FOUND is known by then on any upgrade). Replace the trap text with a branch on `${APP_FOUND:-0}`:
- first run (unchanged): `Something stopped. Nothing is connected to a real phone yet, so no one is affected. Run this command again; it is safe. If it stops at the same place, copy the last 20 lines above and send them to whoever is helping you.`
- upgrade: `Something stopped, and the upgrade did not finish. Open your dashboard address: if it loads, the version that was running before is still running. Run this command again; it is safe. If it stops at the same place, copy the last 20 lines above and send them to whoever is helping you.`
Fly's trap in deploy-fly.sh has the same flaw and should get the same branch.

## MAJOR

### M1. OPERATIONS.md section 2, "What is never in them"
The list says never: call text, saved facts, passwords and keys, then "log-hygiene.ts checks every log line". The code (src/log-hygiene.ts) masks only phone-number-shaped digit runs and email addresses, and cuts lines over 600 characters. It does not mask names, addresses, API keys or tokens, so a provider error that quoted a key or "Margaret Smith, 12 Oak St" would pass. The "known limit" paragraph admits only call text. Dana tells a worried sibling "her data is never in the logs". Evidence: code. Replace the two bullets lists and the limit paragraph with:
`GuardLine's own log lines hold only: start-up lines, one line per call (call id, outcome and why, caller's number shortened to its last 4 digits), and failures in plain words. As a backstop, every line is checked: phone numbers and email addresses are masked and lines over 600 characters are cut. That backstop does not catch names, street addresses or keys. If a provider's error message ever quoted one of those, it could appear in the log. GuardLine's own lines never include call text, passwords or keys, and nobody should paste logs anywhere public.`
(Also soften "proves" for tests/ops.test.ts: "checks that a call that goes wrong in many ways leaves no number, email or call text in the log".)

### M2. "restart the app (az containerapp revision restart ...)" is not a command
Places: deploy-azure.sh lines 325 and 330 (printed to Dana, with literal "..."), OPERATIONS section 5 step 3 and section 7 ("`--revision <active revision>`"). Dana, at night after losing the password or needing a restore, has no way to learn what an "active revision" is. Dead end. Evidence: code/docs; command shape itself is a `# check:` item. Replace the printed line with:
`Then restart the app so it picks up the new password:  az containerapp revision restart --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP} --revision "$(az containerapp revision list --name ${APP_NAME} --resource-group ${AZ_RESOURCE_GROUP} --query '[?properties.active].name | [0]' -o tsv)"`
and in OPERATIONS use the same full command. Add: `(Not yet tried on Azure. If it fails, the Azure portal's Container App page has a Restart button.)`

### M3. deploy-azure.sh final lines 314 to 315, on an upgrade
The finish text always says "It is not protecting anyone yet: no calls have been changed." After an upgrade of a live server this is false: Margaret was and is being screened. Dana may think the upgrade switched protection off and start re-doing setup. (Fly has the same text.) Evidence: code, lines unconditional. When `APP_FOUND=1`, replace the two lines with:
`The server has been upgraded and is running. The setup you already finished in the dashboard has not changed.`
Keep the first-run wording only when `APP_FOUND=0`.

### M4. Azure re-run gives no warning, yet OPERATIONS section 6 says it is risky
Section 6: an Azure upgrade runs two copies on one SQLite file for a few seconds; "upgrade when no call is likely; make a backup first". The script says none of this, and its error text says "Run this command again; it is safe." A guide-follower who runs the script on a Tuesday afternoon never sees section 6. Evidence: code vs docs. When `APP_FOUND=1` and the run is interactive, print before changing anything and wait for Enter:
`This will replace the running server with a new version. For a minute, a call may be put through to her without being checked. Late evening is the quietest time. If you have not made a backup this week, do it first:  GUARDLINE_URL=${BASE_URL} npm run backup   Press Enter to upgrade now, or Ctrl-C to stop.`

### M5. deploy-azure.sh last line, and DEPLOY title and section 8 lead
"Reminder: the database lives on an Azure Files share, which is not proven for SQLite. Test it before a family relies on it." Dana is the family. She gets an unproven warning with no test steps, after the password was shown, and she will either ignore it or conclude Margaret is unprotected. Likewise the DEPLOY title "on Fly.io (or Azure)" and section 8 "makes the same promises" present Azure as an equal. It is not (flags unverified, storage unproven). Evidence: code header lines 14 to 22. Replace the script line with:
`Before you rely on this server: place two test calls, restart the app, and check both calls are still in the dashboard. If they are gone, the history is lost but her calls still ring through. If that happens, use Fly.io instead (docs/DEPLOY.md).`
Replace the DEPLOY title with `# Deploying and running GuardLine (Fly.io is the tested way; Azure is experimental)`. Open section 8 with: `Use Fly.io unless you already have an Azure account and a reason to use it. This script has not been run end to end, and its database storage is not proven.` and delete "and makes the same promises".

### M6. OPERATIONS.md section 3, step 2
"Every call it is still checking is rung straight through to her within about 5 seconds." Code: failOpenAll swallows each error, and the shutdown waits at most 5 s (Promise.race), then closes the server regardless. "Every" is not guaranteed; a put-through that fails or is slow is simply cut. Evidence: code (src/shutdown.ts, call-flow.ts failOpenForShutdown). Replace step 2 with:
`2. It tries to ring every call it is still checking straight through to her, with no caution, and waits up to 5 seconds for that. The call list marks these "put through without a check". If Twilio is slow at that moment, a call in progress could be cut off, and she can ring the person back.`
(Same for the last sentence: "A call that arrives while the server is down goes to Twilio's fallback" should start "If you finished setup step 4,".)

### M7. restore.ts line "Did NOT restore ..." and the rejected file
The log line gives the reason and "Kept the current database" but no next step. If Dana was restoring because data was lost, GuardLine is now running on the empty or old data, and the rejected upload (with call transcripts) stays on the volume as `.restore-rejected-<date>`; OPERATIONS step 6 tells her to delete only the `before-restore` copy. Evidence: code (rename, never removed). Replace the log line with:
`Did NOT restore from ${name}: ${reason} GuardLine is still running on the data it had before. Make a fresh backup file and try again. The rejected file was kept as ${rejected-name} and holds her call records: delete it when you no longer need it.`
In OPERATIONS step 6 add `and guardline.db.restore-rejected-*` to the delete list.

### M8. deploy-backup.sh, the check message and the silent skip
`|| echo "The file was saved, but the check did not pass. Make another backup."` also fires when the check could not run (tsx or dependencies missing), and then a new backup fails the same way. If `node` is missing the check is skipped with no message, while OPERATIONS section 4 says it "checks it". Dana trusts an unchecked file. Evidence: code. Replace with:
- check ran and failed (use the exit status): `The file was saved, but the check found a problem with it. Do not rely on it: make another backup now.`
- check could not run: `The file was saved but could not be checked here (run  npm install  then  npm run restore -- --verify ${OUT}  ).`
- no node: `The file was saved but NOT checked, because Node is not installed on this computer.`

## MINOR

- m1. deploy-restore.ts `--verify` output prints table names ("security_context", "meta"). Dana cannot tell if "calls: 40" is good. Print: `Backup check passed. This file holds: 40 call records, 3 people, 12 trusted numbers.` and fail text `Backup check FAILED: <reason> This file cannot be used. Make a new backup from the running server.`
- m2. deploy-restore.ts refusal message: replace `On Fly.io or Azure, do not use this: upload...` first with `If your server is on Fly.io or Azure, do not use this command. Follow docs/OPERATIONS.md, "Restore".`; the engineer-first phrase "the computer where the database file is" is lost on Dana.
- m3. DEPLOY section 5 and OPERATIONS section 5: three "not yet tried on Fly" flags on a crisis procedure, and no safety line. Add first: `Nothing changes until step 3. If a step fails, stop: your current data is untouched. Ask whoever is helping you, and send them the error.` Also add: `A restore brings back calls you had deleted or that retention had already removed, and drops calls made after the backup. The old data is kept until you delete it.`
- m4. DEPLOY section 4 leads with a terminal command. For Dana the dashboard button ("Download a copy of all GuardLine data") is the easier first path; put it first, and say `Save the file somewhere only you can open, not in email or a shared folder.` The 14-day snapshot claim rests on a `# check:` key in fly.toml; say "should keep".
- m5. OPERATIONS section 1: the uptime-monitor paragraph ends without "when it alerts, go to section 7". Add that. Section 3 "upgrade when few calls come in": tell Dana how: `look at the call list for the quietest hours`.
- m6. DEPLOY section 8 "2026-11-28 test deploy" subsection is an engineer's log ("Ryan", commit hash, CSP, HSTS, 0.25 vCPU). Move under a heading `For engineers` so a family member does not read it as the instructions or as evidence the family path works.
- m7. shutdown.ts: `Could not close the database cleanly: <err>` and `Shutdown took too long; stopping now.` read as damage to Dana. Add nothing to code claims you cannot back; use `...stopping now. Her calls keep ringing through. Check the dashboard shows the call list.` only after confirming the database recovers on next start (my inference: SQLite WAL recovers; not tested here).
- m8. Caller: during a restart the caller gets no answer until Twilio's fallback fires (my inference: Twilio waits for its webhook timeout, about 15 s, from memory) so the caller hears silence before ringing. Nobody is told. Add to OPERATIONS section 3: `A caller may hear a few seconds of silence before the phone rings.` Also azure script says "56 seconds in the 2026-11-28 test": use `usually 1 to 5 minutes; keep this window open` (first builds may be slower).

## Tests (cheapest)
- B1, M1, M6: hand OPERATIONS section 1 to three non-engineers; ask "when might her phone not ring?" and "could her name end up in a log?". Pass if 3 of 3 answer correctly from the page.
- B2, M3, M4: run the Azure script against the fake `az` in tests/deploy-scripts.test.ts with an existing app; assert the upgrade text appears and the first-run text does not.
- M7, M8: unit test applyPendingRestore with a bad file (assert the rejected name is in the log line) and backup script with tsx absent (assert "could not be checked").
