# G6 fact-check of the launch kit

Done 2026-11-28, about 17:12 to 17:20 PST. Files checked: `launch/deck/index.html`, `launch/DEMO.md`, `launch/VERDICT.md`, `launch/QA.md`, against `docs/COSTS.md`, `docs/DECISIONS.md`, HANDOFF rule 8, PRO-BAR Part 1 and the code. Test suite at the time: 23 files, 266 tests passing (`npx vitest run`); no launch file states a test count, so none was added. `npx tsx scripts/redteam-report.ts` rerun for the red-team figures. The deck was rendered with Playwright at 1280x800 and 390x844: 12 slides, no console errors, no horizontal scroll, no clipped slide, arrow keys move between slides, print to PDF works.

23 fixes in all: deck 8, DEMO 7, VERDICT 3, QA 5. The 90-second video table in DEMO.md was not changed (still 11 rows, about 245 words).

## Claims checked

| Claim | Source | Verdict |
|---|---|---|
| Stopped call about 3 to 4 cents, put through (3 min) about 9 to 11 cents | COSTS.md "One screened call" ($0.025 to $0.04; $0.09 to $0.11) | true (estimate, labelled) |
| $4.99 a month fixed | COSTS.md "A month for one person", fixed row | true |
| About $15 to $21 a month; $19 to $21 all put through | COSTS.md month table (60/40 mix $15, lean $19, cushioned $21) | true |
| Ten people on one install about $180, about $18 each, one family | COSTS.md "Several people in one family" | true |
| One install per family, no sharing between unrelated families | DECISIONS (security review 2, H2) | true: nothing in the four files says friends or several unrelated families share one install |
| "Roughly four to seven times" the $3 to $4 carrier tiers | $15/$4 = 3.75, $21/$3 = 7 | true |
| Competitor prices (Nomorobo, Hiya, RoboKiller, YouMail, AT&T $7, Protect & Assist $19.99/$49.99, Carefull/EverSafe $13 to $17) | `docs/research/MARKET-CARRIERS-LEGAL.md` lines 14 to 53 | true (search summaries, labelled unverified) |
| $3,000 median, phone-initiated scams, 60+, 2025 | MARKET-CARRIERS-LEGAL.md line 99, press coverage | hedged already (credited to press coverage of the FTC report) |
| Deck slide 11: phone scams "cost older people the most per victim" | MARKET-CARRIERS-LEGAL.md line 99 only compares phone ($3,000) with social media ($599) | fixed: "more per victim than ones that start on social media (press coverage of the FTC's 2025 figures)" |
| 11 to 12 all-party consent states; 15 lawyer questions | MARKET-CARRIERS-LEGAL.md line 115; `docs/LEGAL-NOTES.md` items 1 to 15 | true |
| Three questions; wording on deck slides 3 and 5 | `src/core/lines.ts` askWho/askName/askReason; `src/realtime.ts:120` | true |
| Deck slide 5: the line a stopped caller hears | `src/core/lines.ts` `LINES.block` ends ", and it will be passed on." | fixed (quote completed) |
| Whisper "Careful. GuardLine is not sure about this caller…call Dana." | `src/core/lines.ts` `WHISPER.held` | true |
| Stopping needs a near-certain score and a named reason | `src/core/decision.ts` `REJECT_MAX_CONFIDENCE = 0.15`, gate 4 | true |
| Emergency claim always put through with a warning | `src/core/decision.ts` applyGates first gate; `WHISPER.emergency` | true |
| Saved hospital and emergency numbers skip screening | `src/twilio.ts:130-161` (STIR-failed emergency numbers ring with a caution, never screened) | true |
| Screener timeout 8 s, 3 follow-ups, 75 s deadline, voice start within about 5 s | `src/core/decision.ts:12-15`; `src/ws-handler.ts:34` `SESSION_READY_MS = 5000` | true |
| Deck slide 8: screener "slow or down: put through with a caution after 8 s" | `src/call-flow.ts:127-137`: an error fails open at once, a slow screener at 8 s | fixed: "within 8 s" |
| Deck slide 8 other rows (voice drop, server crash, Twilio refusal, server down) | `src/call-flow.ts:181-185, 214-240`; B2 wording | true; server-down row uses B2 wording |
| Server-down wording everywhere | PRO-BAR B2 | true (deck 8, DEMO row 10 and 2:20, QA 7) |
| 0 of 20 real callers stopped; 37 of 40; 1 of 17; 60 calls; 6 of 6 emergencies | `scripts/redteam-report.ts` output today | true |
| "~40 s" to put a real caller through | redteam report: median 40 s; scripted follow-up cases 50 to 55 s; README says "about 55 when it asks a follow-up" | hedged: "median … (estimate; about 55 s with a follow-up)" |
| DEMO row 7 "about forty seconds by our estimate" (pharmacy) | redteam `l-pharmacy` 38 s | true |
| Setup: about an hour, 30 to 45 min + about 15 min, 9 steps, three accounts | `site/index.html:244`, `public/app.js:1105` ("Step N of 9"), README:30 | true |
| QA 11: "a test call that has to show up on screen" | `public/app.js:1468` lets the family skip the test call | fixed: "should show up on screen (the step can be skipped)" |
| She is asked first: setup call, 1 on / 2 off; fallback on first clean call | `src/core/lines.ts` `SETUP_CALL.consent`; `src/api.ts:500-509` go-live `without_consent`; `src/twilio.ts:238-247` | true |
| Default view: details only on stopped, warned, hung-up calls; retention default 30 days | `src/db.ts:37` visibility 'concerns', `:39` retention_days 30 | true |
| Delete-everything also removes Twilio voice messages | `src/api.ts:296-327` | true |
| Push alerts "never contain names" | `src/alerts.ts:40-63` uses the family's label for her (free text, e.g. "Mom") | fixed in QA 12 and VERDICT ("caller names") |
| VERDICT: "nobody else's database holds" the records | audio passes through Twilio and OpenAI; voice messages are in Twilio (PRO-BAR M6) | fixed |
| No check warns when forwarding stops | no such check in `src/`; the weekly summary (on by default, `src/db.ts:123`) says on a quiet week "If it seems wrong, make a test call" (`src/alerts.ts:25`) | fixed in QA 13 and VERDICT (mentions the quiet-week note) |
| Flood of scam calls and the bill (PRO-BAR M2) | no spending cap; `MAX_SCREENINGS` 20 / 3 per person ring the rest through (`src/config.ts:73-74`); `site/index.html:285` | added to QA 4 |
| Admin lockout | `src/auth.ts:168-170` (10 per address, 100 global, 15 min) | fixed in DEMO (adds the 100 global ceiling) |
| Model names | `src/config.ts:65-68`; `site/app.js` live demo default `gpt-4o-mini` | true; no model name appears in the four files |
| Preset names (M5) | `src/core/decision.ts` PRESETS | not mentioned in the four files |
| Public list of emergency words | QA 9 named "an accident" as what gets a caution | fixed: "says it's an emergency" |
| "Built by [team names]" | deck | absent, true |
| M1 "protect" framing | deck slide 4 heading, slide 12 "To protect someone", DEMO 2:05 "GuardLine protects her" | fixed (see wording below) |
| Deck slide 4: iPhone/Pixel give no warning | MARKET-CARRIERS-LEGAL.md line 9: Pixel Scam Detection alerts during a call | hedged: "No (Pixel warns during some calls)" |
| Deck slide 10: "Estimates from published list prices" | COSTS.md status: read from search summaries, pages not opened | fixed |
| DEMO slide references (1, 2, 3, 4, 6, 8, 10, 12) | deck order | true; slide 5 (the sample run) now listed as a backup slide |
| DEMO: button "Advanced: use the real screener with your own OpenAI key" | `site/index.html:166` says "…the real AI check…" | fixed |
| Demo strings ("Hear a scam call get stopped", "Read it aloud", "Type your own", "Demo with sample data.", "GuardLine decided", "The call did not ring…", "What happens when something breaks", scenario names) | `site/index.html`, `site/app.js`, `src/core/scenarios.ts` | true |
| Claims checklist file/function pointers | grep | true except `WHISPER.held` row (named `src/call-flow.ts`, spoken in `src/twiml.ts:86`): fixed; emergency and voice-message rows now name their files |
| Hackathon "first place", 11-12 April 2026 | HANDOFF:35 ("per Ryan's resume") | true per HANDOFF; still open for Ryan (DECISIONS) |

## For Ryan to decide

- The hackathon win line (deck slide 1, VERDICT): DECISIONS already asks whether to keep "Won first place" or soften it.
- The FTC $3,000 figure: open the FTC PDF and cite the page, or change it, before presenting.
- Deck slide 4 heading is now "Built-in screening is for the phone's owner. GuardLine is for her and her family." in place of "…protects the phone. GuardLine protects her." Revert if you prefer the stronger line; it was changed for PRO-BAR M1.
- The 90-second video table is about 245 spoken words (the lane owner's target is 240 or fewer); it was left unchanged because every line checked out.
- The "Pixel warns during some calls" cell comes from a search summary of Google's Scam Detection help page; confirm on the page.
