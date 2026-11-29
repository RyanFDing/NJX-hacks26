# Lessons: from hackathon build to product

What changed, what it cost, what broke. Written 2026-11-28 for Ryan and for anyone reading his portfolio. Numbers come from this repo; where a number is an estimate or could not be checked, it says so.

## Verdict

A day of work turned a one-person demo into something a non-engineer could, in principle, set up and a stranger could, in principle, trust. It has not yet been run on a real phone line or a real hosting account, and it has not taken a real call (`docs/REAL-CALL-TEST.md` is the script for the first ones). So the honest status is "built, reviewed and tested with fakes", not "proven". The hackathon build was a good demo of one idea. The product work was mostly not the idea: it was consent, failure behaviour, wording that is true, and data that really goes away. The reviews found far more in those areas than in the core screening logic, and that is the main lesson.

## What changed

| Hackathon build (`main`) | Product (`finish`) | Where |
|---|---|---|
| One recipient from `.env` (name, number, ntfy topic), all required at boot | Several protected people in the database; calls matched by the number dialled; migration from the old `.env` | `docs/AUDIT.md` (single-user table), `docs/SPEC.md` |
| No login; every `/api` route open, including adding yourself to the whitelist | One admin secret, optional per-person family code, lockouts, rate limits, origin check | `docs/AUDIT.md` S1, `docs/DECISIONS.md` (Auth v1) |
| Twilio webhook signature never checked; TwiML built from unescaped input | Signature verified; input escaped; forged-webhook and unauthenticated-request tests | `docs/AUDIT.md` S2, S5; HANDOFF progress 04:15 |
| Runs on a laptop behind ngrok | `Dockerfile`, `fly.toml`, one-command deploy script, `/health`, backup download | `docs/DEPLOY.md`, `docs/DECISIONS.md` (Host) |
| Server error or hang leaves the caller on a silent line (fail closed) | Fail open: the call rings through when the screener, voice session or server fails (with a caution, except when our server dies mid-call); 75 s whole-call deadline; Twilio fallback | `docs/AUDIT.md` F1 to F4, `docs/DECISIONS.md` (Spec defaults) |
| Seeded fake dashboard, not labelled as sample, transcripts did not even render | Public sample dashboard with fictional calls labelled as samples, plus a text "be the caller" simulator on GitHub Pages | `docs/AUDIT.md` (Product gaps), HANDOFF G2 |
| Setup needs a terminal, `.env` and ngrok | Guided setup in the dashboard, a setup call to the parent before her number goes live, carrier forwarding steps | HANDOFF G6, `docs/PRO-BAR.md` B1 |
| Alerts carried names, caller number and the model's reasoning to a guessable public topic | Alert text kept free of sensitive detail; ntfy access token supported | `docs/AUDIT.md` S6, HANDOFF G5 |
| Spoken rejection read the model's reasoning aloud to the caller | Generic rejection line; disclosure that an automated assistant is answering and that the call is transcribed | `docs/AUDIT.md` F7 to F9, F8 |
| Beta Realtime API, model names hard-coded | Models and API base URL from the environment; GA events accepted alongside beta | `docs/AUDIT.md` (Outdated APIs), `docs/DECISIONS.md` |
| No retention, no delete | Retention setting, delete-everything per person | `docs/AUDIT.md` S10, `docs/reviews/1100-review.md` |
| Dependencies: `cors` and several type packages | `cors` removed, no runtime dependency added, `engines` node 22 or newer | `git show main:package.json` against `package.json` |

## What it cost

**Money to build.** The repo records no spend for the AI sessions and I have not invented one.

**Money to run.** `docs/COSTS.md` estimates about $0.04 for a stopped call, about $0.11 for a put-through call, and about $15 to $21 a month for one person at five unknown calls a day, of which $4.99 is fixed (number, server, volume). It is an unverified estimate: the author's session could not open any provider pricing page, so every price comes from web-search summaries, and several inputs (audio tokens per minute, transcription and screener prices) are marked "from memory, unverified". The pricing-page links are in the file; confirm them before quoting a figure.

**Effort.**

| Measure (snapshot taken 17:11 to 17:30 PST; the branch kept moving) | Value | Source |
|---|---|---|
| Commits on `finish` not on `main` | 196 | `git log --oneline main..finish` |
| Diff size | 157 files, 18,419 insertions, 4,890 deletions | `git diff --stat main..finish` |
| Wall clock of the commits | 03:38 to 17:11 PST on 2026-11-28 | `git log` dates |
| Tests | 66 passing at the audit; 262 logged in HANDOFF at 17:01; 335 at 17:20 once the parallel lanes added red-team and launch-kit tests (counting `it(` lines undercounts, because parameterised tests expand) | `docs/AUDIT.md`, HANDOFF progress |
| `src/` size | about 1,540 lines at `main`, about 4,560 now (my `wc` of the git trees; HANDOFF's "about 3,000" at the start disagrees, so treat both loosely) | git |
| Review files | 36 in `docs/reviews/`: 8 QA passes, 4 code reviews plus one of the PRO-BAR diff, 2 security reviews and a verification, 2 accessibility reviews, about 10 psychologist reviews, a fail-open review, a claims audit, a docs walkthrough, a deck critic, a polish review, relay reviews at 07:00, 11:00 and 15:00 | `docs/reviews/` |

No human hours are recorded, so none are claimed.

## What broke, and what the reviews caught

Totals read from the top of each review file: the fail-open review had 2 blockers and 6 majors; the claims audit 2 blockers and 12 majors; the psychologist's dashboard review 2 blockers and 11 majors; the launch-kit psych review 3 blockers and 7 majors; the spec audit 3 blockers and 7 majors; the setup walk 2 blockers and 8 majors. The code and QA passes trended down to 0 blockers by midday and 0 majors by QA pass 8. These are the findings worth remembering.

1. **Fail-open that fails closed in a loop.** The automatic fallback dialled her with the caller's own number, which her phone silences on the recommended route, and her carrier sent it straight back. The caller would ring forever, with no record, exactly when the server was down. Same review: other loops on silenced numbers. Source: `docs/reviews/FAIL-OPEN-REVIEW.md` B1. A second case: a saved number that rang again within 90 seconds of an unanswered ring was sent to a voice-message prompt and never rang her (`CODE-REVIEW-2.md` B1).
2. **Consent promised before it was true.** Consent was asked on the first put-through call, after calls had already been screened, and the prompt had no "no" (`PSYCH-DASHBOARD-REVIEW.md` B1). The dashboard then labelled it "Confirmed by her". The fix was to take consent on a setup call before the number goes live (`docs/PRO-BAR.md` B1). A later walk found setup step 5 still changed her phone before she said yes, so a "no" left her callers cut off (`PSYCH-SETUP-WALK.md` B1); those steps moved to after her yes.
3. **The sample dashboard taught surveillance.** It showed transcripts for clean calls that the real default keeps nothing for. Fix: sample rows read "Put through. No details kept (her choice)", and widening needs her own key press (`docs/PRO-BAR.md` M3).
4. **An emergency word list is a recipe for scammers.** The public How-it-works page listed the words that are never stopped (`docs/PRO-BAR.md` minor). It came off the page, and on calls a visitor types into the demo the decision card no longer says whether an emergency was heard. The list still ships in the open-source core, which `docs/DECISIONS.md` says plainly.
5. **Caution push wording.** The push said she "took a call" and "heard a spoken caution" before her phone had rung, and a unit test pinned the wrong sentence (`CODE-REVIEW-4.md` M1). The test had been written to match the text, so it protected the error.
6. **Deleted data surviving in the DB file.** "Permanently deletes" was not true: deleted transcripts stayed readable in the SQLite file and in every later backup (`1100-review.md` M1). Fixed with `secure_delete`, a checkpoint and a test.
7. **A visitor's API key could go to any host.** The sample site's "API address" field let a key be sent anywhere (`SITE-CODE-REVIEW.md` blocker 1). It is now locked to `api.openai.com`, in the code and in the CSP.
8. **Promise lines nobody had tested.** "If anything breaks, her phone still rings" appeared in the README and demo scripts while the fallback had never run on a real account (`CLAIMS-AUDIT.md` B1). The deck also said the hackathon build took a real call on stage, which nothing in the repo supports (`PSYCH-LAUNCH-REVIEW.md` B1). Both were reworded.
9. **Trusting a flag the model sets.** A model-set "fact matched" flag could turn a hold into a clean put-through (`SECURITY-REVIEW-2.md` H1). A first fix was itself incomplete and the verification pass caught that (`SECURITY-REVIEW-2-VERIFY.md` MAJOR 1).
10. **Ordinary state bugs.** "Add another person" overwrote the last person because the wizard state was never reset (`DASHBOARD-CODE-REVIEW.md` blocker 1).

## What is still not proven

- No real call has been screened, blocked or forwarded. Nothing has been run on a real Twilio account or a real Fly.io account, and the Docker image and deploy script have not been exercised here (`docs/DECISIONS.md`, Needs Ryan; `docs/REAL-CALL-TEST.md`).
- The GA Realtime event names, the Twilio Studio fallback flow definition, and whether Twilio signs the Media Streams handshake were all written from search summaries and need one real call each.
- Prices and carrier forwarding codes are unverified against the provider pages (`docs/COSTS.md`).
- Model shutdown: the screener default `gpt-4o-mini` has a reported shutdown of 2027-01-14. A replacement was not switched in blind; `docs/DECISIONS.md` gives the command to test one before then.
- The catch rate is not known. The red-team set (208 scripted calls by 17:30, grown by a parallel lane from the first 60) runs against the rule layer with no real model (`docs/REDTEAM.md`), and its own file says it says nothing about the live catch rate.
- The hackathon-win wording and the $3,000 FTC figure are flagged for Ryan to confirm (`docs/DECISIONS.md`).
- One security recommendation (M4, screening saved numbers with weak caller-ID attestation) was not built because it conflicts with the rule that saved numbers always pass.

## Lessons that carry over

1. **Write down what must happen when it fails, then test that first.** The worst finding was a fallback that looped. In anything that sits between a person and something they need, "fail open or closed" is a design decision, not an error handler.
2. **Read your own promises as a skeptic.** Consent, deletion, "her phone still rings" and "no details kept" were each stated before they were true. Keep a list of every claim on screen, and tie each to a test or a label saying it is untested.
3. **A passing test can lock in a mistake.** The caution push test pinned the wrong sentence. Review the assertion, not just the green tick.
4. **Sample and demo data teaches.** A seeded dashboard shows users what the product is for. If the sample shows more than the real default would, you are teaching the wrong thing.
5. **Do not publish your detection rules.** A public list of "words that always get through" is an instruction manual for the other side.
6. **Treat model output as untrusted input.** A flag set by the model changed the decision. Anything a model can emit that lowers a safety gate needs a second condition it cannot control.
7. **Use independent reviewers of different kinds.** Security, fail-open, psychology, claims, accessibility and QA each found things the others did not. Fresh reviewers caught flaws in earlier fixes, so verify the fix as well as the finding.
8. **Setup is the product.** For a consumer app the first twenty minutes decide whether anyone gets there. Real setup still needs accounts, a card and a phone-carrier change, and nobody has watched a non-engineer do it. Test with a real person early.
9. **Be plain about money and about what is unproven.** Unit costs and "not yet run on a real line" belong in the README.
