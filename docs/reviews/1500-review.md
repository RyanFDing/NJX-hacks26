FOR THE MAIN SESSION: read this and fix the BLOCKER and MAJOR findings.

# Relay review 1500: the tired judge and final QA

2026-11-28, 15:05-15:15 PST, branch `finish` at b813c38. The main session's last commit was 93 minutes old, so the relay took over (see HANDOFF Progress) and fixes these itself. Two passes, both verified by running things: a claims audit of every number in the pitch material against the repo (tests, `scripts/redteam-report.ts`, costs arithmetic, links), and a headless-browser walk of the static site, sample dashboard, deck and real server dashboard at 390x844, 1280x800 and 1920x1080.

Totals: 0 BLOCKER, 7 MAJOR (4 claims, 3 UI), about 17 MINOR.

## Part A: claims audit

## Verified correct (no action)
- `npm test`: 17 files / 219 tests pass. No pitch doc quotes a test count (only stale ones in HANDOFF/AUDIT, below).
- `npx tsx scripts/redteam-report.ts` reproduces REDTEAM headline exactly: 37/40 scams cautioned (93%), 34/37 without emergency word, 1/17 false cautions, 6/6 emergency held, 0/60 blocked, median 3 questions / 40 s. Deck slide 9 ("0 of 20", "37 of 40", "~40 s"), QA #8, VERDICT, README all match.
- Fail-open numbers match code: screener 8 s (`src/core/decision.ts:13`), 75 s deadline (`:15`), 3 follow-ups (`:12`), voice session 5 s (`src/ws-handler.ts:32`), voice drop -> held (`src/call-flow.ts:177-181`). Block needs conf <= 0.15 and a named flag (`decision.ts`), emergency never blocked (`applyGates`).
- Features exist: weekly summary (`src/alerts.ts` buildSummary, `weekly-summary.ts`), strictness presets (`PRESETS`, `public/app.js:799`), delete-everything (`public/app.js:931`), ntfy token (`alerts.ts:87`), random ntfy topic (`db.ts:192`), fridge card, "Server check", 9 setup steps, family code, retention default 30 d (`db.ts:39`), alerts carry no caller name/number. No QR code claimed anywhere and none exists (the only "qr" hit is an alphabet string).
- Cost arithmetic in COSTS.md checks out ($0.038 stopped, $0.105 forwarded, $4.99 fixed, $15.19 mix, $21.49 worst, ~$181/10 people). Cost links present on site and in COSTS.md; all marked "estimate, unverified".
- Every demo-script beat reproduced by running the real scenarios through `simulateCall`: grandson -> stopped, pharmacy -> put through (39 s), Medicare -> caution, hospital -> caution via `emergency_claim`. Deck warning-signs line matches the flags.
- Relative links in README, launch/*.md, docs/*.md: no broken ones. Backtick paths cited in launch/ and README all exist. Site `launch/`, `dashboard/` links resolve after `npm run build:site`; checked-in `site/launch` has no diff vs `launch/`.
- No TODO/lorem/"coming soon" in README, launch, site or dashboard. Team-name placeholder was removed from the deck.
- Slide numbers cited in DEMO.md (2,3,4,6,8,10,12) match the deck (title is slide 1).

## BLOCKER
None found. The material is unusually hedged; every unverified item I checked carries an "estimate / not tested" label.

## MAJOR

1. **Opening hook stat is unverified and spoken/shown as fact.** `launch/deck/index.html:~89` ($3,000 card, caption "as reported in press coverage"), `launch/DEMO.md:12` (spoken "...as the FTC reported it"). `DEMO.md:61` itself says "open the PDF before quoting as fact". Only source in repo is a search-summary line (`docs/research/MARKET-CARRIERS-LEGAL.md:99`). A judge who googles it and finds a different number will discount everything after it.
   Fix: open the FTC PDF and cite exact table/page, or soften. DEMO.md:12: replace `lose a median of three thousand dollars, as the FTC reported it.` with `lose thousands of dollars per victim, by the FTC's own figures.` and deck caption: `Source: FTC Consumer Sentinel older-adults report (Dec 2025); press-reported figure, not yet checked against the PDF.`

2. **"Deploy with one command" is presented as working, but it has never been run.** `README.md` "Protect someone" ("Deploy with one command ..."). `docs/DECISIONS.md:50-51` says `npm run deploy:fly` was never run, the Docker image was never built, flyctl flags are "from memory". `fly.toml` also has `app = "guardline-CHANGE-ME"` and "check: key name from memory" comments. A tester following the README is the first to find out.
   Fix: add one line above the code block in README: `Not yet run end to end: the deploy script and Docker image have not been tested against a real Fly.io account. Expect to fix a flag or two.`

3. **VERDICT math is wrong.** `launch/VERDICT.md` ("So the cost alone is three to five times the paid carrier tiers"). $15-21 against $3-4 is about 4-7x (3.75x to 7x), and against AT&T's $7 it is 2-3x.
   Fix: replace `three to five times the paid carrier tiers` with `roughly four to seven times the $3 to $4 carrier tiers`.

4. **Hackathon win is asserted five times but is not provable from the repo.** `README.md:16`, `site/index.html:349`, `launch/deck/index.html:76`, `launch/VERDICT.md:7`, HANDOFF.md:33 ("per Ryan's resume"). `docs/DECISIONS.md:54` admits it is still unconfirmed whether the April build took a real call on stage. Judges at this event may know the real result.
   Fix: keep it only if Ryan confirms; otherwise drop the sentence. Cheap alternative: `GuardLine started at the NJX × 1435 Capital hackathon (April 2026).`

## MINOR

5. **Time-to-connect understated at the tail.** `README.md` "Three polite questions" ("about 40 seconds") and `DEMO.md:7`. Medians are 40 s, but the shipped sample "delivery" run is 55 s, "real grandson" 53 s, and four of the 20 red-team legit calls need a 4th question (50-51 s). README is labelled an estimate, so this is fine; a short qualifier helps.
   Fix, README: `in about 40 seconds (up to about 55 s when it asks one follow-up; an estimate, not yet timed on a real call)`.

6. **"Three questions" for legit callers is not always true.** Same as above: some scripted legit callers get a follow-up (README itself says "at most three follow-ups"). `DEMO.md:7` "Three questions, about forty seconds ... put through" is true only for the pharmacy sample. Low risk.

7. **COSTS lean worst case rounds oddly.** `docs/COSTS.md` lean case $13.50 + $4.99 = $18.49, written "about $19"; README.md and deck repeat "$19 to $21" for all-put-through.
   Fix: `about $18` in COSTS, or leave "19 to 21" in README as-is since it is a range (cosmetic).

8. **Stale internal numbers in docs a judge may open.** `docs/AUDIT.md:3` "66 tests" and "up to 5 follow-ups" (historical, describes the April build; the header says so by commit hash, fine). `HANDOFF.md:34` "about 67 tests" (current is 219). Fix HANDOFF to `219 tests`.

9. **Hard-coded GitHub links to `blob/finish/...`** (`site/index.html:234,285,294,357`, `launch/index.html:25-27`). They break if `finish` is merged and deleted (DECISIONS.md:57 plans a PR to `main`). Fix: switch to `main` at merge time, or do it in the same PR.

10. **Demo scripts and the public deck contradict each other on "fail open" only in tone.** README, deck slide 8 and site say "her phone rings"; the deck table says "put through *with a caution*" for model/voice failures. Actual code does that (held), but the caution whisper for a failed model is less meaningful than for a doubtful call. Consistent enough; no change needed.

11. **VERDICT.md is published on the public site** (`site/launch/` via build copy, linked from `launch/index.html:26`) and opens with "No, not as it stands" and "not yet a company". Honest, but it sits one click from a pitch deck that asks for pilot families and credits. Judge may read it as undermining the ask. Decide deliberately; if keeping, add one sentence to the top of `launch/index.html` card: `The verdict is our own skeptical review, kept public on purpose.`

12. **Competitor claims** (deck slide 4 table "AI-for-seniors startups: Some / No / Not found") rest on search summaries; the deck caption says so. Fine.

13. **Demo URL not checked.** `https://www.rding.dev/NJX-hacks26/` could not be fetched from this sandbox (proxy). DECISIONS.md:56 says GitHub Pages and the custom domain must be enabled by Ryan. Open it on a phone before presenting; the deck's last slide and README both lead with it.

## Top 5 for the caller
1. $3,000 FTC statistic is the hook and is unverified (deck, DEMO.md:12).
2. README "one command" deploy was never run; `fly.toml` still has `guardline-CHANGE-ME` and from-memory flags.
3. VERDICT "three to five times" carrier tiers is arithmetically wrong (4-7x).
4. "Won first place" repeated in 5 places, source is Ryan's resume only.
5. Time-to-connect "about 40 s" hides 50-55 s cases; HANDOFF test count stale (67 vs 219). Also confirm the live demo URL loads.

Counts: 0 blocker, 4 major, 9 minor (incl. 3 no-action notes).

## Part B: UI walk

Clean: no horizontal scroll anywhere, no failed requests on the static site, all 11 internal URLs return 200, all 10 scenarios give sensible, correctly labelled results, loads under 1 s. No BLOCKERs found.

Counts: BLOCKER 0, MAJOR 3, MINOR 8.

## MAJOR
1. Deck is not a projector deck. site/launch/deck/index.html:24-30, 58, 266-273. Slides are 16:9 cards, capped at 1100px wide and about 619px tall. At 1280x800 and 1920x1080 the previous and next slides show above and below, and the fixed "arrows" pill overlaps the next card (deck-1280-04.png). At 1920 the arrow jump skips the layout and the last 2 slides cannot centre. Smallest fix: make the cards full-viewport and scroll-snap them (`.slide{min-height:100vh;width:100%;border-radius:0}` plus `html{scroll-snap-type:y mandatory}` and `.slide{scroll-snap-align:center}`), or at least `block:'start'` in go().
2. Server down on the real dashboard looks like "wrong password". public/app.js:308 (and :117 network ApiError). With the API unreachable on page load, the family sees the Sign in form and the "could not reach" alert is cleared, so they retype the password. Fix: on a non-401 error from /me, render the "Something went wrong / Try again" page or keep the alert visible on the login view.
3. Sample dashboard call list is out of time order. site/dashboard-src/mock-api.js:33-34 (c2 at 300 min is listed before c10 at 200 min). Today shows 10:14 PM, 6:14 PM, 7:54 PM, 8:14 AM (sd-1280-3.png). Fix: swap those two entries, or sort by created_at descending in the list handler. Rebuild site.

## MINOR
4. "GuardLine won first place at the NJX x 1435 Capital hackathon in April 2026". site/index.html:349 (also README.md:16). I cannot verify it. Keep it only if it is true and presentable to judges.
5. The deck's final slide URL "rding.dev/NJX-hacks26" is plain text and not a link (deck/index.html:237), and og:image/og:url point to www.rding.dev (site/index.html:11-12). I could not check the live domain from here. Check the deployed site serves og.png and the deck before you present. Make the URL an `<a href="https://www.rding.dev/NJX-hacks26/">`.
6. Every external doc link points at the `finish` branch (site/index.html:234, 285, 294, 349-357, launch/index.html). They break if the branch is renamed or deleted. Use `main` or a permalink at merge time. Also site/launch/*.md are built but not linked, because the launch page links to GitHub instead.
7. Real dashboard logs a red "401 /api/me" console error on every cold load while signed out (public/app.js:308). Expected, but it is noise if a judge opens DevTools. The fix is to return 200 `{role:null}` from /api/me, or leave it as is.
8. Real dashboard, `public/app.js:608-609`: "Mom chose: you see the details of stopped calls..." shows even when Mom has not been asked and has not said yes (Settings says "Dad has not said yes or no yet"). That wording claims a choice nobody made. Use "By default," when consent_at is null.
9. A wrong or unreachable OpenAI key in "Type your own" (live mode) ends as "Put through with a caution, screener did not answer". It is honest but does not say the key may be wrong, and the console shows a red error. Add "check your key" to that result line (site/app.js, the live-judge catch).
10. scripts/seed-demo.ts:19 sets caller_name to the full reply `transcript[3].text` ("It's me, your grandson."), so the local seeded dashboard shows "Call from It's me, your grandson." Use the name slot or null. This only matters for local screenshots.
11. Login lockout (public/app.js, src/auth.ts:142): 8 or more wrong tries locks out even the correct password for 15 minutes ("Too many tries. Wait 15 minutes."). The message is clear. Mention it in the demo notes so you do not lock yourself out on stage.
