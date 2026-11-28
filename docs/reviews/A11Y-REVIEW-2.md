A11y review 2: 15 findings (0 blocker, 4 major, 11 minor)

Reviewed 2026-11-28 on branch `finish`, WCAG 2.2 AA. Follow-up to `docs/reviews/A11Y-REVIEW.md`. Items fixed since that review are not repeated: M1 focus after async buttons, M2 auto-refresh, M3 step 8 status churn, M4 field borders (now `--field`), M5 voice message transcript, M6 to M9 demo items. All of those re-tested clean.

Tools and method. axe-core 4.x (installed with `npm i axe-core` in the scratchpad) was injected with Playwright Chromium into the public site (`npm run build:site`, served under `/NJX-hacks26/`) and the sample dashboard at `site/dashboard/`. The sample dashboard runs the same `public/app.js` and `public/style.css` as the real one (diffed: identical), so the dashboard findings hold for the real server. axe ran in light and dark at 1280 and 390 on every site route (home, how, calls, two call details, try, setup, stopped, a scripted call) and every dashboard route (home, 12 call details, contacts, facts, settings, people, card, setup 1 to 9). Also done: a Tab walk of every route with a check for lost focus, missing outline and focus hidden under fixed UI; the Menu sheets and every confirm dialog by keyboard; ARIA snapshots; live-region mutation logs for each action; computed contrast for every text node; target size; reflow at 320 and 390 wide, 200% text, 400% zoom (320x256) and WCAG 1.4.12 text spacing; reduced motion; a typed "Be the caller" call end to end. Scripts are in `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/a11y2/`. No repo files were edited. No Twilio or OpenAI call was made.

Result in one line: axe found no WCAG A/AA violation on the site except the items below, color contrast passes everywhere in both themes (except the three noted), and every dialog, the Menu sheets and the focus handling work by keyboard. What remains is mostly low-vision layout (fixed banner, text at 200%) and naming.

Not tested: a real screen reader (NVDA, VoiceOver, TalkBack), Windows forced-colors mode, iOS Safari. The real server was not started; the sample dashboard was used.

## Major

### M1. Sample dashboard: the fixed banner hides the focused Skip link and, at 400% zoom, half the page
- WCAG 2.4.11 Focus Not Obscured (AA), 1.4.10 Reflow (AA), 2.4.1 Bypass Blocks (A).
- Where: `site/dashboard/sample-banner.css:1` (`position: fixed; z-index: 1000`) and the `space()` helper in `site/dashboard/mock-api.js:201`. The Skip link (`public/style.css:51-52`) is `z-index: 10` at `top: 8px`, so the banner covers it.
- Reproduce: open `site/dashboard/#/p/r1`, press Tab once. The Skip link is focused but fully behind the yellow banner (at every size tested: 320, 390, 640, 844 wide). Then set the viewport to 320x256 (1280x1024 at 400% zoom): the banner is 119px of 256px (46% of the screen). Tabbing through the calls list left 27 focused controls partly under it, for example "Call Mom" at top 104 to 152 with the banner ending at 119.
- Fix: the dashboard header is not sticky, so the banner does not need to be either. In `sample-banner.css` use `position: static` (or `sticky` only under `@media (min-height: 700px)`) and delete the `body.style.paddingTop` line in `space()`.

### M2. "Always let this number through" and "Play voice message" have accessible names that do not contain their visible text
- WCAG 2.5.3 Label in Name (A). axe: `label-content-name-mismatch`, serious, 24 nodes across home and call details.
- Where: `public/app.js:471` (`aria-label: Always let ${callerText(call)} through`, visible "Always let this number through") and `public/app.js:488` (`aria-label: Play voice message from ${caller}${secs}`, visible "Play voice message (12 seconds)").
- Reproduce: open `#/p/r1`. With speech control (Dragon, Voice Control) say "click Always let this number through": it does not match the name "Always let (555) 555-0201 through". The same goes for "click Play voice message 12 seconds".
- Fix: start the label with the visible text. Trust button: `aria-label: label + ' for ' + callerText(call)` ("Always let this number through for (555) 555-0201"). Player: `` `Play voice message${secs} from ${callerText(call)}` ``. Or drop the `aria-label` and add `aria-describedby` to a hidden span with the caller.

### M3. Calls home scrolls sideways with larger text on a phone
- WCAG 1.4.4 Resize Text (AA), 1.4.10 Reflow (AA).
- Where: `public/style.css:126` (`.logmain .t1 .sure { white-space: nowrap }`).
- Reproduce: open `#/p/r1` at 390 wide and set the root font to 200% (or the phone's font size to large): `scrollWidth` is 428 against 390. At 320 wide it already happens at 150% (344). The "GuardLine was not sure" tag pushes the row wider than the screen, so the whole page pans. Home is the screen families use most.
- Fix: delete `white-space: nowrap` from `.sure` and make it `display: block; margin-left: 0` under 480px. Check that `.logmain` still has `minmax(0, 1fr)` (it does).

### M4. Site: the Menu button is pushed off screen at 200% text on phones 360 wide or less
- WCAG 1.4.4 Resize Text (AA), 1.4.10 Reflow (AA).
- Where: `site/style.css:115-116` (`.top-inner` has no `flex-wrap`; `.brand` text and the button together are wider than the screen).
- Reproduce: open `site/` at 360x800 and set root font size to 200% (`:root{font-size:225%}`): `#menu-btn` right edge is 388px, `scrollWidth` 388 against 360. At 320 wide it breaks from 200% (at 150% it fits). The Menu button is the only navigation on a phone, so it sits off screen right of the sticky header.
- Fix: `.top-inner { flex-wrap: wrap; row-gap: 0; }`, and give `.brand span` `min-width: 0`. At very large text the button then wraps under the logo.

## Minor

### m1. Placeholder text is 3.50:1 in dark mode
- WCAG 1.4.3 Contrast (AA).
- Where: `site/style.css:357` (inputs) with no `::placeholder` rule, so Chrome's default `#757575` shows on `--surface` `#1e2127`. Light mode is 4.61:1 and passes. Affects "Type what you would say" (`site/index.html` `#reply-input`, whose label is visually hidden, so this is the only visible prompt), `sk-...` and the model name.
- Fix: `input::placeholder { color: var(--muted); opacity: 1; }` (muted is above 7:1 on both surfaces).

### m2. Sample banner link in dark mode is 4.39:1
- WCAG 1.4.3 (AA).
- Where: `site/dashboard/sample-banner.css:3` (dark banner `#4a3b00` with the default link `#6ea4ff`). axe `color-contrast` on "Back to the demo", every dashboard route in dark.
- Fix: `@media (prefers-color-scheme: dark) { .sample-banner a { color: #ffecb0; } }`.

### m3. Status messages are announced twice
- WCAG 4.1.3 Status Messages (AA), best practice (no failure, but noisy for screen readers).
- Where and how measured (mutation logs on the live regions): `public/app.js:862` ("Ask Mom on the phone": `askMsg` is `role=status` and `announce()` says the same sentence), `public/app.js:1346` (step 8 "Call Mom now": `callMsg` and `announce()` identical), `public/app.js:1305` and `:880` (test alert: the status says "Test alert sent. It should arrive..." and `announce` says "Test alert sent"), `public/app.js:816` ("Saved." and "Settings saved"), `public/app.js:1433` (`landed` is `aria-live` and `announce`). Form errors: `showError` (`public/app.js:84-92`) fills `role=alert` and then focuses the field whose `aria-describedby` is that same alert, so the error is read as an alert and again as the field description (reproduced on Saved numbers with empty fields). The demo has the same shape: `#reply-error` is `role=alert` and the input is focused with `aria-describedby` (`site/index.html`, `site/app.js:onReply`).
- Fix: keep one. Delete the `announce()` calls that repeat a `role=status` region's text, and drop `role="alert"` from the demo's `#reply-error` (focus plus `aria-describedby` is enough). In `showError`, either skip `a.focus()` when a field is given or do not add `alert` to the field's `aria-describedby`.

### m4. Outcome and certainty run together: "StoppedGuardLine was sure"
- WCAG 1.3.1 Info and Relationships (A), minor.
- Where: `public/app.js:536` (`.t1` row) and `public/app.js:641` (`.vt` verdict). The `.sure` span follows the label with no space, so link names and the call detail read "StoppedGuardLine was sure" (visible in the ARIA snapshot, home and call detail).
- Fix: add a text node `' '` or `h('span', {class:'visually-hidden'}, '. ')` before the span.

### m5. The sample banner and Skip link are outside any landmark
- WCAG 1.3.1 (A) best practice; axe `region`, moderate, every route of both sites.
- Where: `site/index.html:21` and `site/dashboard/index.html:13` (`role="note"` before `<header>`), plus the dashboard `.skip` (`public/index.html:11`).
- Fix: put the banner inside `<header>` (or give it `role="region" aria-label="Demo notice"`), and wrap the skip link and banner together in a `<div role="region" aria-label="Skip and notices">`, or accept as is. Low value.

### m6. Menu sheet: choosing the page you are already on leaves focus on the page body
- WCAG 2.4.3 Focus Order (A).
- Where: `site/app.js:519` (`closeMenu(false)`); no `hashchange` fires for the same hash, so nothing receives focus. Same if the window grows past 840px with the sheet open (`site/app.js:520`).
- Reproduce: at 390 wide on `#how`, open Menu, choose "How it works": the sheet closes and `document.activeElement` is `body`.
- Fix: in the sheet click handler, if the link's hash equals `location.hash`, call `route()` (it focuses the h1) or `menuBtn.focus()`.

### m7. Site call pages all have the same title and an h1 that is only the outcome
- WCAG 2.4.2 Page Titled (A), 2.4.6 (AA), minor.
- Where: `site/app.js:523-531` (`call: 'Sample call · GuardLine'`) and `renderCallDetail` (the `h1` is "Stopped", "Put through"...). Twelve sample calls share one title, and the focused h1 after opening a call says only "Stopped".
- Fix: set `document.title` in `renderCallDetail` to e.g. `` `${O.verdict}: ${who}, ${when} · GuardLine` `` and add the caller line as visually hidden text in the h1 (the dashboard already does this: "Call from Sam").

### m8. Landing panel titles and verdict titles are paragraphs, not headings
- WCAG 1.3.1 (A) best practice.
- Where: `site/index.html:85,90,101` (`<p class="panel-kicker">` inside `<article aria-labelledby>`), `site/app.js` `showResult` (`<p class="verdict-title">`), `public/app.js:641` (`<p class="vt">`). Screen reader heading navigation skips "The caller hears / Mom hears / You see" and the call outcome.
- Fix: make them `h3` (home panels) and `h2` (verdict) with the same classes.

### m9. The same warning sign is listed twice in "Be the caller" results
- Not a WCAG failure; noise in a list read aloud ("asked for bank or Social Security numbers" twice after the sentence "gift cards... urgent").
- Where: `site/core/decision.js:54` (compiled from `src/core/decision.ts`) pushes `hit.label` for every rule hit; `chipsHtml` (`site/app.js:130`) prints them all.
- Reproduce: `#try`, Start a call, answer "Hello", "Bob", "I need your gift card number urgent".
- Fix: dedupe: `[...new Set(flags)]` in `chipsHtml`.

### m10. Reasons are cut off with an ellipsis in call lists
- WCAG 1.4.4 Resize Text (AA), borderline; reflow itself passes.
- Where: `site/style.css:268` (`.row-reason`) and `public/style.css:129` (`.logmain .t2 .reason`): `white-space: nowrap; overflow: hidden; text-overflow: ellipsis`. At 390 wide about 25 characters show; at 320 wide with 200% text about 6. For a scam log, "I got arrested and I need bail money..." is the reason the family reads for. The full text is on the detail page and read by screen readers, so this is a low-vision issue.
- Fix: `white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;` (or no clamp).

### m11. Some targets are under 44px, and some under 24px
- WCAG 2.5.8 Target Size Minimum (AA): all pass through the label or inline exceptions; 44px is the preferred size for this audience.
- Where: dashboard `<summary>` rows are 28px tall ("Advanced: server check", step 6 fact, step 8 "What GuardLine will say"); site radios and the "Read it aloud" checkbox are 22x22 (`site/style.css:336,363`) inside labels that are tall enough; standalone text links in setup lists are 19 to 21px tall (`#view-how`, `#setup`, dashboard step 1 and 7 price and app links, set to 44px only for `main p > a:only-child`).
- Fix: `details > summary { min-height: 44px; display: flex; align-items: center; }` in `public/style.css`; radios and checkbox to 24px (`width/height: 24px`); give list links `display: inline-block; padding-block: 8px`.

## Passed (new since review 1)
- Site Menu sheet: `aria-expanded` and `aria-controls` stay in step, focus goes to Close, Tab wraps (7 links plus Close), Escape closes and returns focus to Menu, the backdrop closes it, and it fits at 320x480 with scrolling available. Dashboard Menu is a native `dialog` and behaves the same (Escape, focus back to Menu, first link focused).
- Every dashboard confirm dialog (pause, delete everything, remove, skip, turn on without yes) is a native modal `dialog` named by its h2, focus starts on Cancel, Tab stays inside, Escape closes and returns focus to the trigger; after confirming, focus lands on the page h1.
- Presets fieldset: a real `fieldset` and `legend`, radios named with their explanation, arrow keys work.
- Step 7 and 8: no repeated status churn when idle, steps announce once per change (apart from m3), the aria-disabled "Next" and "Turn on" keep a described reason.
- Redacted call rows ("Put through, no details kept (Mom's choice)") are readable text with a time, not links, and are not left as empty rows.
- Call detail verdict: icon, label and plain-word reason; the outcome is never colour alone.
- Site call player: skip button, live log, result card receives focus, empty reply error ties to the field, `prefers-reduced-motion` disables animation and playback delays.
- Contrast: every text node on every route passes in light and dark except m1, m2 and the disabled (exempt) "Next". Focus ring `#b35c00` is at least 3.9:1 on every card colour; dark `#ffb44d` is higher.
- Text spacing (1.4.12) on both sites: no clipped or overlapping text. Reflow at 320px (400% zoom) passes on all site routes and all dashboard routes at normal text size.
- Headings: one h1 per view, no skipped levels, on all routes. Document titles on the dashboard change per page.
