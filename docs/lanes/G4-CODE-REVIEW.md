# G4 code review: deploy and operations (4c7b8ce, 7000df3)

Reviewed by Claude Opus 5.5, 2026-11-28. Line numbers are from 7000df3. Where the working tree has changed since then (someone was editing in parallel), that is noted. The four test files pass (27 tests), and `tsc --noEmit` and `bash -n` are clean. Experiments were run in /tmp/claude-0/g4/.

No BLOCKER found. Shutdown fails open correctly. The order is: refuse new streams, put calls through, close, close the database once, exit. The 15 s force exit is inside Fly's kill_timeout of 20 s. If the process dies with a stream still open, Twilio runs the fallback `<Dial>` that follows `<Connect>`.

## MAJOR

1. **An Azure upgrade can switch the server to a new, empty data share.** `scripts/deploy-azure.sh:141,154`.
   - In 7000df3, `acr list` and `storage account list` end in `|| true`. A failed lookup on an upgrade therefore creates a new registry and a new storage account. `env storage set` then points `guardlinedata` at the new empty share, and `containerapp update` starts the new revision on an empty DB.
   - Her settings vanish from the dashboard. Calls get a 503 and ring straight through, so screening is silently off.
   - Verified with the test's own fake `az`. In the upgrade test, `storage account list` prints nothing, and the script ran `acr create`, `storage account create` and `env storage set ... glguardlinetes<new>`. The test still passed.
   - The working tree now ends these lookups in `|| fail` (lines 158, 173). An empty answer on an upgrade still creates new resources, and the test still does not notice.
   - Fix: `[ "$APP_FOUND" = 1 ] && [ -z "$STORAGE_NAME" ] && fail ...` (the same for ACR). Have the fake return names, and assert there is no `storage account create` or `acr create` on an upgrade.

2. **Two copies of the server can write the Azure database at once, including during a restore.** `deploy-azure.sh:277`, `src/restore.ts:172-180`.
   - In single-revision mode, Container Apps starts the new revision before it stops the old one. With `nobrl`, SQLite's locks protect nothing between the two copies, so both can write: the startup sweep and weekly summaries run in each, and the DB may be corrupted.
   - On a restore, the new copy renames `guardline.db*` aside while the old copy still holds them open. The old copy keeps writing into `.before-restore-*`, or, on SMB, a rename may fail midway (see MINOR 1).
   - OPERATIONS.md section 6 mentions the overlap for upgrades, but not for restores.
   - Fix: on Azure, deactivate the old revision before switching (`az containerapp revision deactivate`). Have the restore docs say to stop the app (scale to 0, or deactivate) before uploading, then start it again.

## MINOR

1. **A failed restore can claim it kept the current DB when it did not.** `src/restore.ts:172-185,200-205`. Nothing is rolled back after the first rename.
   - If renaming `-wal`/`-shm` (or `staging -> dbPath`) throws after `guardline.db` has been moved, the log says "Kept the current database". index.ts then creates a new empty DB, with the old `-wal` possibly still beside it.
   - If `initDb` or `rmSync(pending)` (line 200) throws after the swap, the log reports "Did NOT restore" although the backup is now live.
   - Fix: on any error after the first rename, rename the moved files back. Move `rmSync(pending)` out of the try.

2. **`chmodSync` may fail on Azure Files.** `src/restore.ts:169`. The share is mounted with fixed `file_mode`, and a chmod error would reject every Azure restore. Unverified (no Azure here). Fix: `try { chmodSync } catch {}`.

3. **Phone numbers that slip past the log filter.** `src/log-hygiene.ts:56`. Verified false negatives:
   - URL-encoded numbers: `From=%2B15551234567` and `tel%3A%2B1555...` (the `B` blocks the lookbehind).
   - `to_15551234567`.
   - `555/123/4567`.
   - Non-breaking-space separators.

   Fix: before matching, decode `%2B`, `%20`, `%28`, `%29` and ` `; allow `_` and `/` before or between digit groups.

4. **Things the log filter changes that it should not.**
   - `2026-11-28 17:21:40` becomes `[number …17]:21:40`, an IPv4 address becomes `[number …00]`, and a UUID whose last group is all digits gets masked.
   - Every `console.error('...', err)` with a full stack (index.ts:158-159) is cut at 600 characters, which removes the frames that matter.
   - Fix: skip a match followed by `:\d\d`. Apply the 600-character cap per line, or exempt the stack frames of an `Error` argument.

5. **The log filter's regexes are quadratic, so a long log line can block the server.** `src/log-hygiene.ts:57,56`.
   - The cap is applied after the regexes, which take quadratic time on long runs of letters or digits: 10 KB takes 47 ms, 20 KB 185 ms, 40 KB 780 ms, so 400 KB would block for about 75 s.
   - A long provider error (for example base64 in a message) would block the event loop while calls are being screened.
   - Fix: `text = text.slice(0, MAX_LOG_LINE * 2)` before the replacements, then cap again afterwards.

6. **Some output bypasses the log filter.** Uncaught exceptions and unhandled rejections are printed by Node itself, not through `console`. So is anything logged at import time, because ESM imports run before `installLogHygiene()` in `main()`. A Twilio error quoting a number in an unhandled rejection reaches the logs raw. Fix: add `process.on('uncaughtException'|'unhandledRejection')` handlers that log through `console.error` (then exit 1 for uncaught exceptions).

7. **The Azure admin password can be lost on a slow first start, or replaced by a misread lookup.** `deploy-azure.sh:309,320`.
   - On a first run the password is printed only after `/health` answers within 2 minutes. A first Container Apps start with an Azure Files mount can take longer. The script then stops, the password is never shown, and the next run says "unchanged". Fix: print it right after `containerapp create` succeeds.
   - Related: `GROUP_EXISTS` is compared only against `true`. Any other output (for example `true\r` from a Windows `az` called from WSL) leads to `containerapp create`, which may overwrite the existing app with a new admin-secret. Fix: fail unless the output is exactly `true` or `false`, and run `containerapp show` right before `create`.

8. **The OpenAI key check is too strict, and too loose for the YAML.** `deploy-azure.sh:127`.
   - `^sk-` rejects Azure OpenAI keys (32 hex characters), although the header advertises Azure OpenAI.
   - `[^[:space:]]+` lets `"` and `\` through into a double-quoted YAML value (line 228), which breaks the YAML. Only the operator types this value, so it is not a security issue.
   - Fix: `^[A-Za-z0-9_-]{20,}$`.

9. **Restore copies are left behind with nothing to say they hold her data.** `src/restore.ts:178`. If only `-wal`/`-shm` existed, they are moved to `before-restore-*-wal` and `previous` is set to null, so nobody is told about them. Before the working-tree change, `.restore-rejected-*` files were not mentioned either. Both are copies of her data that "Delete everything" never reaches. `.before-restore-*` and `.restoring` are also not matched by `.dockerignore` (`*.db`, `*.db-*`), so a local restore leaves them in the build context that `acr build` and `fly deploy` upload. Fix: add `*.db.*` to `.dockerignore`, and log the stray `-wal`/`-shm` names.

10. **The backup script would send the admin password over plain http.** `scripts/deploy-backup.sh:7-38`. An `http://` value of `GUARDLINE_URL` is accepted, and the Bearer admin password then travels in clear text. Fix: refuse anything that is not `https://`, except localhost.

## Tests that do not prove their claim

1. **The stream-refusal test would pass with the feature removed.** `tests/ops.test.ts:110-123` ("refuses a new media stream once shutdown has begun"). `server.close()` runs synchronously before the client connects, so the connection is refused at TCP. The test accepts `'refused'`, so it passes with `stopAcceptingStreams()` deleted. Fix: open the socket first, then shut down, then send `start`, and expect `'closed'` with no flow created.

2. **The upgrade test misses the empty-share switch.** `tests/deploy-scripts.test.ts`, "existing app ...". The fake returns nothing for the `acr`/`storage account` lists, so the test exercises the MAJOR 1 path and passes. Nothing tests a failing `group exists` or `containerapp list`.

3. **The restore tests skip the realistic cases.** `tests/restore-at-start.test.ts:16-22` always checkpoints with TRUNCATE, so a live DB that still has data in its `-wal` (the server was killed) is never tested. `index.ts` calling `applyPendingRestore` before the open is not tested either.

4. **Partial uploads were checked by hand only.** Experiment: all 266 page-boundary truncations of a 1 MB backup were rejected by `verifyBackup`, so a partial upload is set aside, not swapped in. No test covers this.
