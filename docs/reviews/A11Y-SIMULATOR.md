# Accessibility review: Be the caller (public/simulator/)

Reviewed 2026-11-28 against the live page (http://localhost:3917/simulator/, stub screener) with Playwright/Chromium, plus the code. Bar: older users, large type, WCAG 2.2 AA, as in A11Y-REVIEW.md and A11Y-REVIEW-2.md. No screen reader was run; "what is announced" is judged from the DOM, live-region attributes and accessibility tree only.

## BLOCKER

None found.

## MAJOR

1. Focus is lost when starting a call fails (WCAG 2.4.3). `sim.js:158-162` (`setStarting`) disables `#start` or the clicked chip while the request runs, and `sim.js:181-182` re-enables it without refocusing. Verified: with `/api/calls` blocked, pressing Enter on "Call Margaret" shows the error, but `document.activeElement` is `BODY`. The next Tab starts again at "About GuardLine", so a keyboard or screen-reader user loses their place and has to Tab back down to retry. Smallest fix: remember the clicked button and call `.focus()` on it in the `.catch` of `startCall` after `setStarting(false)`. Alternatively, drop the `disabled` toggling, since the `starting` guard at `sim.js:166` already blocks double starts.

2. The smooth scroll ignores reduced motion. `sim.js:125` passes `behavior: 'smooth'` explicitly, which overrides the `scroll-behavior: auto !important` rule at `style.css:197`. Verified with `reducedMotion: 'reduce'` emulation: scrollY animated 373, 421, 527, 907, 1107, 1278, 1380 over about 300 ms, the same as with no preference. This is AAA (2.3.3) in WCAG, but it breaks the site's own reduced-motion rule. Smallest fix: drop the `behavior` option (the page never sets `scroll-behavior: smooth`, so scrolling becomes instant), or use `matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'`.

## MINOR

1. Stale `aria-pressed` after a call ends. `sim.js:137-143` sets the pressed state when a sample is picked, and `end()` (`sim.js:128-135`) shows the chips again without clearing it. Verified: after a finished pharmacy call, "The pharmacy" still reports `[pressed]` before any new call is started. A screen reader says it is selected when nothing is. Fix: call `pickScript(null)` in `end()`.

2. Tab from the result heading leaves the page. After the call ends, focus is on `#result-title` (`sim.js:124`, `tabindex=-1`), which is the last focusable stop. Verified: the next Tab goes to `BODY` (browser chrome), and "Call again" sits above in the DOM (Tab from the page top reaches it as the third stop). The heading focus itself works, and its outline is intentionally off (`sim.css:22`). Optional fix: move `#start` after the result section, or accept it, since Shift+Tab reaches "Call again".

3. Focus sequence differs with the sample chips: a chip starts the call and focus goes to `#say` (verified), but `sim.js:148` (`if (callId) { prefill(); input.focus(); }`) is dead code, because the chips are hidden during a call (`sim.js:177`). Harmless, but it can be deleted.

## Checked and passing

- Keyboard through a whole call: Tab order is About link, Call Margaret, six chips. Enter on "Call Margaret" moves focus to `#say`. Enter submits each line and focus stays in `#say` (re-focused after the request, `sim.js:212`). At the end the form hides and focus moves to the "What happened" heading, then the result is shown. A 404 or 500 mid-call puts focus on "Call again" and shows the error (verified with a stubbed 404). A failed send keeps the typed text in the box, removes the bubble and returns focus to `#say` (verified).
- Focus visible: every control gets a 3px solid `--focus` outline, computed `rgb(179,92,0)`. Contrast is 4.72 on surface and 4.33 on bg in light mode, and 9.1 or more in dark mode. All 3:1 or better.
- Screen reader, from the markup and accessibility tree:
  - `#log` (`index.html:20`) and `#judge` (`index.html:16`) are `aria-live="polite"`.
  - The "GuardLine is reading that…" placeholder is added and removed as an `<li>` inside the live log, so it is announced.
  - Chips expose `[pressed]`.
  - `#error` is `role="alert"`. Its text is set when an error happens, and each error shown in testing (network on start, network on send, 404) filled it.
  - The result is announced by focusing the `<h2>`. The outcome (rings / caution / does not ring) is plain text in the card, not colour alone.
  - Heading order h1, h2, h3 is correct. The input has a `<label>`. `lang` and `<title>` are set.
- Contrast, computed from the tokens in `style.css`. Minimum ratio per pair; all 4.5:1 or better for text, 3:1 or better for borders and focus:

| Pair | Light | Dark |
|---|---|---|
| Banner `--banner-fg` on `--banner-bg` | 9.13 | 10.82 |
| Lede and judge text (muted on bg) | 6.92 | 9.38 |
| Log "who" label (muted on note-bg / caller-bg) | 6.56 / 6.48 | 7.91 / 7.34 |
| Log text (text on note-bg / caller-bg) | 14.68 / 14.50 | 13.26 / 12.30 |
| "Reading that…" (muted on surface) | 7.54 | 8.43 |
| Input text on surface | 16.88 | 14.13 |
| Input / chip border (`--field` on surface) | 4.54 | 5.32 |
| Button text on `--brand` | 6.09 | 7.50 |
| Pressed chip (brand on surface) | 6.09 | 6.46 |
| Error (`--stop-fg` on surface) | 8.93 | 9.23 |
| Outcome cards: forward / warn / block | 6.78 / 6.64 / 7.38 | 8.72 / 9.79 / 8.71 |
| Card h3 and meta text (muted on ok / warn / stop bg) | 6.55 / 6.76 / 6.24 | 7.01 / 7.10 / 7.96 |
| Link (brand on bg) | 5.59 | 7.19 |

  - The 1.2 to 1.5 ratios on panel and card borders (`--line`) are decorative and not required, since the cards have text and headings.
  - The disabled buttons at `opacity: .6` (`sim.css:19`) are exempt.
- Target sizes: all buttons are 52 to 54px tall (chips 54px, "Say it" 54px by about 79px wide). The About link is 44px tall. All meet 2.5.8 and the repo's 44 to 48px bar.
- Zoom and width: at 320px and at 640px (the equivalent of 200% and 400% zoom on a 1280px window), there is no horizontal scroll (`scrollWidth == clientWidth`). I tested with the form open, 280-character input, long unbroken words and URLs in the log, and all three result cards filled. The input and "Say it" stay on one row. The cards stack. Nothing is clipped (checked in screenshots). Text uses rem units, so browser text size scales it.

## Not verified

- No real screen reader (NVDA, JAWS, VoiceOver) was run. Whether the user's own echoed line and the "reading that…" text are chatty or reliably announced is untested.
- The `.sim-log:empty { display: none }` rule (`sim.css:40`) means the live region has no box when empty. Some screen readers handle this badly. Not tested.
- The stub started rate-limiting practice calls after my repeated runs ("That is the limit for practice calls from this connection for now..."), so the 320px and 640px layout was checked with the call and result DOM filled in by script rather than a live call. The error text displayed correctly.
