VERDICT: CHANGES (7)
Reviewed: new user-facing lines only. Persona: the daughter who ran the script at night, and her mother whose calls pass through. Every "ring through" claim was checked: true only if setup step 4 is done (twilio.ts:75-81 returns 503 so Twilio's fallback rings her; with no fallback set, nothing rings). Labels: all findings are my inference from the code.

MAJOR 1. deploy-azure.sh:153 and :360, the upgrade warning and "Stopping the running version"
She feels: "her calls ring through ... without being checked" is stated flat. If step 4 is not done, the line is false and scary. Fly line 179 already has the condition; Azure lacks it. "Late evening is the quietest time" gives no reason, so she may think it is a rule.
Fix 153: "This will stop the running server and start a new version. It takes a minute or two. During that time, if you finished setup step 4, her calls ring through to her without being checked. Late evening is the quietest time, because fewer calls come in."
Fix 360: "Stopping the running version (if you finished setup step 4, her calls ring through to her meanwhile) ..."
Test: 3 people read it; ask "what happens to Mom's phone?" Predict at least 2 of 3 say "it rings, nothing is checked for a minute".

MAJOR 2. deploy-azure.sh:370 and :376/:391, switch_back "could NOT be switched back on"
She is told to use the portal, then the next line (fail) says "Run this command again". Two next steps, no order. "Revisions/activate" is engineer language. "unchecked (setup step 4)" is cryptic.
Fix 370: "The old version could NOT be switched back on. If you finished setup step 4, her calls still ring through to her, just not checked. Easiest fix: run this same command again; it is safe and starts a fresh copy. If it fails again, send the last 20 lines above to whoever is helping you."
Fix 376 (replace fail text): "The new version could not be started. Run this command again; it is safe."  (keep) but drop the portal sentence from 370 so there is one path.
Fix 391 (replace): "The new version did not answer within two minutes. Run this command again in a few minutes; it is safe. If it fails again, send the last 20 lines of:  az containerapp logs show ..."  Remove "later" ambiguity: say "in a few minutes".
Backfires for: someone with no help to ask; test: first-run person reaches a finished state without the portal.

MAJOR 3. deploy-azure.sh:361, "Azure would not stop the running version, so nothing was changed and it is still running"
Not proven: a failed deactivate can leave it half-done, and secrets were already saved at :340 (so "nothing was changed" is false). A false calm is worse than a hedge.
Fix: "Azure would not stop the running version. It is most likely still running as before. Run this command again; it is safe. If it fails again, open the Azure portal, open the app, and send a screenshot of its Revisions page to whoever is helping you."

MAJOR 4. deploy-fly.sh:25 and deploy-azure.sh:37, on_error upgrade branch
"If it loads, the old version is still running" has no step for "it does not load", the moment she is most scared. It can also be the new version.
Fix: "Something stopped, and the upgrade did not finish. Open your dashboard address. If it loads, GuardLine is running. If it does not load, wait two minutes and try again; if you finished setup step 4, her calls ring through to her meanwhile. Then run this command again; it is safe. If it stops at the same place, copy the last 20 lines above and send them to whoever is helping you."

MAJOR 5. deploy-azure.sh:169 and :191, "listed no image registry" / "listed no data storage"
Jargon and a variable name she never set. She cannot "check AZ_RESOURCE_GROUP". The most reassuring fact (the running server was not touched; these checks run before the stop) is missing.
Fix 169: "STOP: The server ${APP_NAME} exists, but Azure shows no place for its program files in ${AZ_RESOURCE_GROUP}. Nothing was changed and the running server was not touched. This usually means the wrong resource group. Run it again with the one you used the first time:  AZ_RESOURCE_GROUP=<that name> APP_NAME=${APP_NAME} npm run deploy:azure  . If you do not remember it, send this message to whoever is helping you."
Fix 191: same, with "no place for its saved calls" and "Your saved calls were not touched."
Test: give the message to someone who did not write it; can they say the next command?

MAJOR 6. src/restore.ts:106 and :133, RestoreIncompleteError and "starting WITHOUT its data"
Claim "WITHOUT its data" is not always true: if undo failed at rmSync (:99), the half-restored file may be in place. Message tells a non-engineer to "rename ... -wal and -shm files". "Her calls still ring through" is true only with step 4 (fallback). Also, if she keeps using it, new data fills the fresh database and the rename overwrites it.
Fix 106 tail: "The old data could not be put back, but it is safe: it is kept as ${prefix}. Do not delete it. Send this message to whoever is helping you; they can put it back."
Fix 133: `Did NOT restore from X. GuardLine may be running without her saved calls and settings. They are kept, not lost. Send this message to whoever is helping you. If setup step 4 is finished, her calls still ring through to her.` (Keep the file-rename steps, in the full ${err.message}, for the helper in the server log only.)
Backfires for: nobody; test: helper can act from the log alone.

MINOR 7. deploy-backup.sh:17, https refusal; deploy-azure.sh:91-94, group-exists fails; deploy-azure.sh:329 password block
- Backup: "travel unencrypted" is jargon and gives no example. Fix: "The address must start with https:// , for example https://your-app.fly.dev . Check it for a typo and run this again. (With http:// the admin password could be read by others on the network.)"
- :91/:94 "the admin password was not touched" frightens someone on a first run who has none. Fix: "Nothing was changed." only.
- :329 add why: "Admin password: ... You need it to open the dashboard. Save it in your password manager or write it on paper now. It is shown again at the end of this run, but not after that."
- deploy-fly.sh:179 "(not yet timed)" leaks team state; replace with "up to about a minute", and add before it: "Building (next) changes nothing; only the last minute matters." Also its :150 "Nothing was changed" holds only on an upgrade; on a first run the app was just made at :145, so say "Nothing else was changed."
