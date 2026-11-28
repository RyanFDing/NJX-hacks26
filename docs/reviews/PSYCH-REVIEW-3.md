VERDICT: CHANGES (15)

# Psychologist review 3: server-check, alerts, deploy script, DEPLOY.md, sample dashboard

Scope: only text added since PSYCH-SPEC-AUDIT, PSYCH-LAUNCH-REVIEW and PSYCH-DASHBOARD-REVIEW. Not repeated from them. Read: `src/alerts.ts`, `src/doctor.ts`, `src/core/lines.ts`, `public/app.js` (Server check, service notice, missed), `scripts/deploy-fly.sh`, `docs/DEPLOY.md`, and `site/dashboard/` built with `npm run build:site` and clicked through at 390x844 (`node scripts/check-site.mjs` passes, no console errors; screenshots in the scratchpad `psych3/`). Written 2026-11-28 before the 19:00 PST deadline.

People
- **Dana**, 40s, not an engineer. She runs the script at night in a terminal she opened because a guide told her to. She is tired and wants to be told "done, she is safe". In week two she comes back to upgrade, or because a push arrived, and has forgotten what she typed.
- **Margaret**, 78, on the phone, hears one line once, cannot scroll back.
- **A friend** from a group chat, 30 seconds, phone, curious whether this is real.

Evidence labels: measured, reported, my inference. I have no new measured data here; the strongest support is the code itself (what the screen will truthfully say), which I mark "from the code".

---

## BLOCKER

None. No fix here raises a number by working against the person. The two closest calls (finding 4, a green check while credit may be out; finding 1, a second server by accident) are MAJOR because Margaret's calls still ring through in both.

---

## MAJOR

### 1. Deploy script, week-two re-run: a changed or mistyped name silently builds a second server
- **Where.** `scripts/deploy-fly.sh` section 2 (name prompt) and section 4 ("Creating the app ...").
- **What Dana experiences.** In week two she runs `npm run deploy:fly` to upgrade. The script asks "Name for your GuardLine server" again. She does not remember it ("guardline-something"). She types a new one. The script says "Creating the app ..." and "Creating the storage volume", builds, and ends with "GuardLine is running." and a NEW password. She believes she upgraded. Margaret's phone and Twilio still point at the old server, the new one has an empty database, and Dana now pays for two. She finds out in week three, if at all.
- **Evidence.** From the code: `APP_FOUND=0` takes the create path with no pause and no wording that says "new". My inference that a person who typed a name once will not recall it a week later; the prompt gives no list to choose from.
- **Fix, exact words.**
  - Before the name prompt, if `fly apps list` shows any app whose name starts with `guardline`, print: `You already have: <names>. To upgrade one, type its name. To make a new, separate server, type a new name.`
  - When `APP_FOUND=0` and the run is interactive, print and wait for Enter: `There is no server called ${APP_NAME} on your Fly account. This will make a NEW, empty server. If you meant to upgrade the one you made earlier, press Ctrl-C now and run:  fly apps list`
  - On the last screen add: `To upgrade later, run:  APP_NAME=${APP_NAME} npm run deploy:fly`
- **Test.** Run it twice on a test Fly account, the second time typing a wrong name. Pass: the second run stops at the NEW warning and nobody reaches "GuardLine is running" without having seen the word NEW. Number to watch: apps created per person (should be 1).
- **Backfires for.** Someone who really wants a second server (a second family). Enter continues, so it costs one keypress.

### 2. Deploy script: two dead ends with no next step
- **Where.** `deploy-fly.sh` section 2 secret checks (`fail "That Twilio Account SID does not look right..."`, `fail "That OpenAI key does not look right..."`), `fail "Could not create the app. The name may be taken; try another."`, and any failing `flyctl` line under `set -euo pipefail`.
- **What Dana experiences.** She pastes three hidden values (she cannot see what she pasted). A trailing space or a copied "SID:" label fails the pattern after all three prompts. The script prints `STOP: That Twilio Account SID does not look right...` and ends. She has to start over and re-paste all three. It does not say "run it again". If `flyctl` itself fails (card missing, quota, network), `set -e` ends the script with flyctl's own English and nothing from GuardLine: no "your mother's calls are not affected" and no "run again, it is safe". At night, alone, that reads as "I broke it".
- **Evidence.** From the code. My inference on the feeling: a hidden paste plus a hard stop is the case where people blame themselves. Not measured.
- **Fix, exact words.**
  - Trim whitespace from each pasted value before checking, and re-ask that one value instead of exiting: `That does not look like a Twilio Account SID. It starts with AC and is 34 characters long. Copy it again from the first page of the Twilio Console and paste it here.`
  - OpenAI: `That does not look like an OpenAI key. It starts with sk-. Make a new one at platform.openai.com and paste it here.`
  - App name taken: `That name is already used by someone on Fly. Run this again and choose another name.`
  - Add `trap 'say ""; say "Something stopped. Nothing is connected to a real phone yet, so no one is affected. Run this command again; it is safe. If it stops at the same place, copy the last 20 lines above and send them to whoever is helping you."' ERR` (stderr, before exit).
- **Test.** Paste a SID with a trailing space; unplug the network during the deploy. Pass: first case continues, second prints the "Something stopped" lines.
- **Backfires for.** Nobody I can find. Printing a pasted secret is not needed: keep the prompts hidden.

### 3. Deploy script, last screen: "GuardLine is running" is read as "she is protected", and the password is hard to keep
- **Where.** `deploy-fly.sh` section 8, and `ADMIN_SECRET_NEW="$(openssl rand -base64 18)"`.
- **What Dana experiences.** After several minutes of scrolling build text she sees "GuardLine is running." She relaxes. She has not connected Margaret's phone yet, and nothing in the last screen says calls are unchanged. The password is 24 characters of base64 with `+`, `/` and `=`; double-clicking it in a terminal selects only part of it, she copies half, and logging in on her phone from the terminal text is a typing job. It is "not shown again", and the script does not say how to get a new one. The "Twilio voice URL" line looks like a to-do she has to do in Twilio now; she does not, the dashboard step 4 does it.
- **Evidence.** From the code (`rand -base64`, step 4 "Connect this number" in `app.js`). My inference on the relief and the half-copy.
- **Fix, exact words.** Generate with `openssl rand -hex 12` (24 characters, letters and digits only). Final screen:
  ```
  The server is running. It is not protecting anyone yet: no calls have been changed.
  Nothing happens to Margaret's phone until you finish the setup steps in the dashboard.

  Dashboard:        https://NAME.fly.dev
  Admin password:   XXXXXXXXXXXX
                    Save it in your password manager or write it on paper now.
                    This is the only time it is shown.
                    If you lose it, you can make a new one with:
                      fly secrets set ADMIN_SECRET='at least 12 characters' --app NAME

  Next: open the dashboard on your phone or computer and follow the 9 setup steps. They take about <measured minutes> minutes.
  To upgrade this server later, run:  APP_NAME=NAME npm run deploy:fly
  ```
  Delete the `Twilio voice URL` line from the printed screen (keep it in DEPLOY.md). Fill the minutes from a timed run, not a guess.
- **Test.** Five non-engineers run it on a test app and then answer without looking back: "Is your mother protected now?" Pass: 5 of 5 say no / not yet. Second check: can they log in on the dashboard within 1 minute using only what they copied.
- **Backfires for.** A person on a shared screen: the password appears either way. No change.

### 4. Server check says "working" without looking at credit, the thing most likely to break
- **Where.** `src/doctor.ts` model-provider branch (`checks.push(ok('Model provider', 'The key works and the models are available.'))`) and the summary in `public/app.js` ("Everything checked is working.").
- **What Dana experiences.** Margaret's screening has stopped; the red notice and the push both name "the OpenAI account's credit and key". Dana opens Settings, presses "Check everything", and gets a green OK on "Model provider: The key works" and "Everything checked is working." She concludes the alert was a glitch, leaves Margaret unscreened, and next week it happens again.
- **Evidence.** From the code: the check only lists models (`GET /models`). My inference that a key with no credit still lists models; I have not tested it against OpenAI today, so label this unverified until someone runs it with an empty-credit key. The same goes for Twilio ("Upgraded (not a trial)" says nothing about balance).
- **Fix, exact words.**
  - OK detail: `The key is accepted and the models exist. This check cannot see how much credit is left. Look at your balance at platform.openai.com.`
  - Twilio OK detail: `Upgraded (not a trial). This check cannot see your balance: open Billing in the Twilio Console and turn on auto-recharge.`
  - Summary when nothing is wrong: `Everything we can check looks right. We cannot see your OpenAI or Twilio balance, so look at those two too.`
- **Test.** Run the check with a key on an account at zero credit. Pass if it either reports it or says it cannot. Also five people: "Can you tell from this screen if there is money left?" Pass: 5 of 5 say no.
- **Backfires for.** Someone who wants a plain green screen. The extra sentence is the honest cost.

### 5. "Screening is not working": wrong instruction for Dana, an unclear end, and the docs quote different words
- **Where.** `public/app.js` `drawServiceNotice`; `src/alerts.ts` `service_down`; `docs/DEPLOY.md` section 7.
- **What Dana experiences.** The red notice says "Ask whoever set up GuardLine to check the OpenAI account's credit and key." Dana is whoever set it up; the notice sends her to ask herself. Its link, "Open the server check (in Settings)", leads to the check in finding 4. After she adds credit, the red banner stays until the next call is screened, and nothing tells her that or how to clear it. Family members who are not admins get the same "ask whoever" line, correctly. The push body says "has not answered for the last few calls": "answered" again (see finding 7). `DEPLOY.md` promises the alert reads "screening service is not answering"; it reads "GuardLine: screening is not working".
- **Evidence.** From the code (the banner clears only after a success, `service-health.ts`). My inference on Dana's loop.
- **Fix, exact words.**
  - Admin banner: `Screening has stopped working. Calls to <Mom> still ring through, with a caution, but GuardLine is not checking them. Most often the OpenAI account has run out of credit: add credit at platform.openai.com. Then press "Send a test alert" or make a test call (setup step 8). This message goes away after the next call is checked.` Link: `Make a test call (setup step 8)`. Drop the link to the server check from this banner.
  - Non-admin banner (keep current plus): `Tell <Dana> (the person who set up GuardLine).` using the family name if known, else "the person who set up GuardLine".
  - Push body: `GuardLine could not check the last few calls to ${who}. Those calls still ring through, with a caution. Most often the OpenAI account is out of credit. Open to see.`
  - `DEPLOY.md`: replace `"screening service is not answering"` with `"GuardLine: screening is not working"`.
- **Test.** Five people shown the banner and asked "what do you do next, in order?" Pass: 4 of 5 say add credit then make a test call.
- **Backfires for.** An admin whose real problem is a revoked key rather than credit: the sentence says "most often", so they still open the check.

### 6. Server check wording is written for an engineer; Dana sees variable names and no way to act on them
- **Where.** `src/doctor.ts`, every `detail` and `fix`; the card text in `app.js` ("Checks the address, the database, Twilio, the model provider and ntfy.").
- **What Dana experiences.** She reads: "PUBLIC_BASE_URL is http://..., not https", "TRUST_PROXY is off on Fly.io", "Set DB_PATH=/data/guardline.db", "these models are not available to it: ...", "Set SCREENER_MODEL, REALTIME_MODEL or TRANSCRIBE_MODEL", "Twilio signature check", "Alerts (ntfy)", "the /data volume". She has no place to "set" these in the dashboard; the real action is a `fly secrets set` line in a terminal she may have closed. Each red item without a command is a stop sign with no road. "Proxy setting" is a warning she can do nothing with.
- **Evidence.** From the code. My inference on non-engineer comprehension; reported in prior reviews that this audience reads error text literally.
- **Fix, exact words** (name, detail, fix; replace the ones listed, keep the rest).
  - Card line: `Checks that GuardLine can reach its address, its saved history, your Twilio phone account, the OpenAI account that listens to callers, and the alert service. It changes nothing.`
  - Name `Model provider` becomes `OpenAI account`; `Alerts (ntfy)` becomes `Alerts to your phone`; `Public address` becomes `GuardLine's web address`.
  - Address fail: `GuardLine's address starts with http, not https.` / `Twilio and browsers need https. In the terminal, run:  fly secrets set PUBLIC_BASE_URL=https://<app>.fly.dev --app <app>`
  - Address warn: `The address GuardLine uses is <x>, but this server is <app>.fly.dev.` / `If you did not set up your own web address, calls will not be checked. Run:  fly secrets set PUBLIC_BASE_URL=https://<app>.fly.dev --app <app>`
  - Proxy warn: remove from the family screen (log it to the server log instead), or say `Ask the person who maintains the server. Nothing to do for the family.`
  - Database fail: `The history is saved in the wrong place, so it would be lost the next time you upgrade.` / `Run:  fly secrets set DB_PATH=/data/guardline.db --app <app>`
  - Database fail 2: `GuardLine cannot save its history.` / `Restart the server:  fly machine restart --app <app>. If it happens again, send the last 20 lines of  fly logs --app <app>  to whoever is helping you.`
  - Twilio trial: `This is a Twilio trial account.` / `Upgrade it in the Twilio Console (Billing). On a trial, callers hear a trial message and GuardLine cannot ring <label>.` (use the person's label, not "her").
  - Twilio no answer: `Twilio did not answer.` / `The Twilio Account SID or Auth Token may be wrong, or the account is closed. Check them in the Twilio Console.`
  - Number checks: say `${label}` consistently and quote the real button, e.g. `Open setup step 4 and press "Make sure calls reach Mom if GuardLine stops working".` The code says "her" while the button says "Mom".
  - OpenAI 401: `OpenAI did not accept the key.` / `Make a new key at platform.openai.com, then run:  fly secrets set OPENAI_API_KEY=sk-... --app <app>`
  - Models missing: `The key works, but your OpenAI account cannot use: <list>.` / `Ask whoever set up the server to choose models your account has (see .env.example).`
  - ntfy: `Could not reach <s>.` / `Check the alert address in Settings, then press "Send a test alert".`
- **Test.** Five non-engineers read three red items on a mock-up and say what they would type or click. Pass: 4 of 5 for each. Watch: "I would ask someone" counts as a pass for the model-list item only.
- **Backfires for.** An engineer who likes the exact variable name. Keep it in the server log line, not on Dana's card.

### 7. "Not answered" mixes three meanings of "answered", and a real one would show GuardLine's own number as the caller
- **Where.** `app.js` outcome label `missed: 'Not answered'`, call card ("The call was not answered. The caller was offered a voice message."), detail ("The call was not answered, so GuardLine did not screen it."); person card "Mom has not answered yet."; weekly "GuardLine has not answered any calls this week."; `twilio.ts` loop-guard branch.
- **What Dana experiences.** On one screen "answered" means: Mom did not pick up (the call row), Mom has not yet pressed 1 or 2 (the person card), and GuardLine did not take calls (the week line). A friend in the sample sees "Mom has not answered yet." on the first screen and thinks it is about a missed call. Dana reading "so GuardLine did not screen it" fears a stranger's call went through unchecked; in fact GuardLine had put the call through already and this is the carrier handing the unanswered call back. In the real server, the loop branch is entered only when `from === r.guardline_number`, and `logCall` stores `from`, so the card would show GuardLine's own number as "the caller". The sample (`mock-api.js` c10, 555-0210) shows a number the real product would not.
- **Evidence.** From the code (`twilio.ts` lines 52-70); screenshot of the sample at 390 wide shows the row. My inference on the three meanings. The caller-number point is from the code only: please run one loop call on a test server to confirm.
- **Fix, exact words.**
  - Outcome label: `Mom did not pick up`.
  - Call card, line under it: `GuardLine had already put this call through. Mom did not pick up, so the caller was offered a voice message.`
  - Detail, "Why": `Mom did not pick up a call GuardLine had put through. The caller was offered a voice message. GuardLine did not check this call a second time.`
  - Caller line for this outcome: show `Caller not shown` (and the voicemail transcript if there is one) instead of the number; in the sample, set `caller_number` to the GuardLine number as the real data would, so the sample matches.
  - Person card, awaiting consent: `Mom has not said yes or no yet.` Setup/summary line: `GuardLine has not checked any calls this week.` Everywhere: reserve "pick up" for people, "check" for GuardLine.
  - `GuardLine has not checked any calls this week. Last working check: no call yet.`
- **Test.** Five readers on the call list: "What happened to this call? Is it a risk?" Pass: 4 of 5 say Mom did not pick up and a message was offered, none say it went through unchecked.
- **Backfires for.** Someone who wants the missing caller number for a call-back; the voicemail transcript and recording are still there.

### 8. Margaret's "press 2" path and the push to Dana: what happens next is not said, and "they" mixes up the person
- **Where.** `WHISPER.consentNo` (spoken), `alerts.ts` `declined`, and the matching app text ("Grandpa pressed 2: ...").
- **What Margaret experiences.** She presses 2. She hears: "Thank you. GuardLine will stop answering your calls, and Dana will be told." Her question is "Will my calls still ring? Will it ring this time? Is the person on the line waiting?" Nothing answers it, and "stop answering your calls" can sound as if her phone stops. She hears it once.
- **What Dana experiences.** High-priority push "Mom pressed 2: they do not want GuardLine answering their calls. GuardLine has stopped." The plural "they" for one old person reads oddly in a push; there is no verb for Dana ("talk to her"); the dashboard has it ("Talk with Grandpa before turning it back on"), the push stops short.
- **Evidence.** From the code (`twilio.ts` declined branch rings her directly with no record). My inference on the question she asks. No measured data.
- **Fix, exact words.**
  - `consentNo`: `Thank you. GuardLine will stop answering your calls. Your phone will ring as it always did, and ${family} will be told.`
  - `declined` push title `GuardLine: turned off`; body: `${who} pressed 2 to say no. GuardLine has stopped and ${who}'s calls ring through as before. Please talk with ${who}. Open to see.`
- **Test.** Five older adults hear the spoken line and answer "what will your phone do now?" Pass: 5 of 5 say "ring as usual". Dana: "What do you do next?" Pass: 4 of 5 say talk to her.
- **Backfires for.** A family that wanted to keep going without asking: the line is honest and that is the cost.

---

## MINOR

### 9. DEPLOY.md assumes tools and knowledge Dana lacks, and says so in the wrong order
- **Where.** `docs/DEPLOY.md` section 1 and the first paragraph.
- **Experience.** `npm install  # only needed to run npm run; or call the script directly (below)`: "below" shows no direct call, and a person without Node has no `npm`. "Never scale it to two machines (SQLite has one writer...)" opens the page with an engineer's warning. `git checkout finish` appears without explaining the branch. Nothing says how long the deploy takes or what it costs, or that everything is hers to throw away. The script header says its Fly flags are "from memory" (untested); a non-engineer is the first tester and the doc never says that an error may be the script's fault.
- **Fix, exact words.** Replace the first paragraph with: `This takes about <timed> minutes. Have these ready before you start: a Fly.io account (it asks for a card), a Twilio account that has been upgraded from the free trial and has one phone number, and an OpenAI account with some credit. You will paste three secret values. Nothing is connected to a real phone until you finish the dashboard steps, so if something stops, nobody's calls are affected.` Then: `If you do not have Node installed, run only:  bash scripts/deploy-fly.sh`. Move the two-machines warning down to "Other useful commands". Add under it: `This script has not yet been run by many people. If a message makes no sense, stop and ask: it is not you.`
- **Test.** One person who has never opened a terminal follows only the page, on a test account, with someone silent beside them. Count stalls.

### 10. Name prompt suggests a surname that becomes a public web address
- **Where.** `deploy-fly.sh`: `e.g. guardline-smith`.
- **Experience.** The server address, and so a family's name tied to a service for scam-prone parents, ends up in the Fly hostname (`guardline-smith.fly.dev`), visible in the Twilio config, push click links and DNS. Dana copies the example.
- **Fix.** `Name for your GuardLine server. Letters, digits and dashes. It becomes part of its web address, so do not use your family name. Example: guardline-k7q2`
- **Test.** Read-aloud: "what would you type?" Pass: no one types a surname.

### 11. Secret prompts give no feedback after a hidden paste
- **Where.** `ask_secret`: `Twilio Auth Token (typing is hidden): `.
- **Experience.** She pastes; nothing appears; she presses Enter. No sign it worked. People paste twice or give up.
- **Fix.** `... (nothing will appear as you paste; press Enter when you have pasted it): ` and after Enter `  got it (<n> characters).`
- **Test.** Five people; count pastes done twice.

### 12. Long silent and noisy stretches in the middle of the deploy
- **Where.** `deploy-fly.sh` section 6, and the `/health` wait.
- **Experience.** flyctl prints several screens of build text. Dana does not know whether to wait or worry.
- **Fix.** `Building and deploying. A lot of technical text will scroll past; that is normal. This takes about <timed> minutes.` And `Waiting for the server to start (up to two minutes) ...`. The failure message: replace `Look at the log:  fly logs ...` with `Wait one minute and run this command again; it is safe. If it stops again, send the last 20 lines of:  fly logs --app NAME`.
- **Test.** Count people who press Ctrl-C during the build (target 0 of 5).

### 13. "Backup" names two different things on one screen
- **Where.** `doctor.ts` (`Connected, with a backup.`, `no backup if this server is down`), `app.js` (`Backup`, `Download a backup`, `Backup text to paste`, `The backup is set`, `Backup if GuardLine stops`).
- **Experience.** In the Server check, a warning "no backup" sits above the heading "Backup: A copy of every person's calls..." Dana presses Download a backup, the warning stays, and she is unsure whether it is fixed.
- **Fix.** Name the safety net a "safety line": doctor `Connected, with a safety line: if this server is down, calls ring straight through.` / warn `Connected, but if this server is down, calls will not reach <label>.`; button stays `Make sure calls reach <label> if GuardLine stops working`; the summary line `The safety line is set. If GuardLine ever stops working, calls ring straight through to <label>.`; `Backup` stays for the download only.
- **Test.** Five people: "Which one is a copy of your data?" Pass: 5 of 5.

### 14. Screen-reader and live-region grammar
- **Where.** `app.js` `announce(\`${bad} checks need attention\`)`.
- **Experience.** One failing check is read aloud as "1 checks need attention" (the visible line uses `plural`). Seen in the page text of the sample.
- **Fix.** Use the same `plural(bad, 'check needs', 'checks need')` string with "attention".
- **Test.** Unit string check with bad=1.

### 15. Sample dashboard: first impression and one dead end
- **Where.** `site/dashboard/` and `mock-api.js`.
- **Experience (friend, 390 wide).** The banner and "Sample: any password works" note are clear and every number is 555; I found no layout overflow and no console error. Two small things. The first screen opens on "Mom has not answered yet." (finding 7) with no sentence on what GuardLine does; the friend must guess from names. "Download a backup" is a plain link to a static host: in the sample it will not download (the mock's "Sample: there is no real database to download." message is only seen if code, not a link, handles it; I did not confirm in a browser what the link does). The doctor sample's names are good ("Sample: ...", "Nothing was tested").
- **Fix, exact words.** Add to the sample banner `This is how a family sees calls that GuardLine screened for a parent. Tap Mom or Dad to look around.` In sample mode, make the backup control a button that shows `Sample: there is no real backup to download here.`
- **Test.** Five friends, 30 seconds, then "What is this for?" Pass: 4 of 5 say screening scam calls for a parent.

---

## Words that I checked and leave alone
- `WHISPER.held` and `WHISPER.emergency` ("Careful. ... hang up and call Dana or the hospital yourself"). Plain, tells her what to do, no accusation. Keep.
- `LINES.notAvailable` is fine for a caller; the "They" is neutral by design. If a caller known to Margaret hears "They aren't able to answer", it reads a little cold; optional: `Sorry, no one can come to the phone right now.`
- `alerts.ts` held, voicemail, blocked, hung_up, test: no name, number or reasoning, as intended.
- Deploy script: "Saving settings (they are not shown) ..." and the idempotence promise are good; keep.
