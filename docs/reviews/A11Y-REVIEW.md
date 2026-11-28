A11Y: 20 issues (0 blocker, 9 major, 11 minor)

Reviewed 2026-11-28 (PST) on branch `finish`. WCAG 2.2 AA. Both UIs were driven in headless Chromium: the dashboard (`public/`) with the fixtures from `scripts/check-dashboard.mjs`, and the demo (`site/`, after `npm run build:site`) served statically. No repo files were edited. Scripts live in the scratchpad `a11y/` folder.

What was tested: keyboard-only walk of every dashboard route and setup steps 1 to 5, plus dialogs; the ARIA tree for every screen; headings and landmarks; computed contrast of every text node in light and dark; input, focus-ring and badge contrast from the CSS tokens; target sizes; 320px reflow; 200% text; WCAG 1.4.12 text spacing; reduced motion; live-region mutation counts; the audio player; Flesch-Kincaid grade.

A "blocker" means a user cannot finish a core task. None was found. A "major" is a WCAG failure with a real barrier that has a workaround. A "minor" is a best-practice gap or a borderline case.

## Major

### M1. Keyboard and screen-reader focus drops to `<body>` after every async button
- WCAG 2.4.3 Focus Order (A), 3.2.2.
- Where: `act()` in `public/app.js:112`. It sets `btn.disabled = true`, and a disabled button loses focus.
- Reproduce: Tab to "Save settings", "Send a test alert", "Make a family code", "Always let this number through", "Check again" or "Connect this number", then press Enter. `document.activeElement` becomes `body` every time. Keyboard users restart from the skip link, and a screen reader loses its place. The result text is only reachable by searching.
- Fix, in `act()`:
```js
async function act(btn, fn) {
  const had = btn && document.activeElement === btn;
  if (btn) btn.disabled = true;
  clearError();
  try { return await fn(); } catch (e) { report(e); return undefined; }
  finally { if (btn) { btn.disabled = false; if (had && btn.isConnected && !btn.hidden) btn.focus(); } }
}
```
- Also: `trustButton` sets `b.hidden = true` on success. Give `msg` `tabindex="-1"` and call `msg.focus()` there. Apply the same change to the Sign in button (`public/app.js:~274`).

### M2. The 15-second auto-refresh rebuilds the page under the keyboard user
- WCAG 2.4.3 (A), 2.2.2 Pause, Stop, Hide (A).
- Where: `public/app.js:437-445`. `draw()` calls `body.replaceChildren(...)` whenever the data changed.
- Reproduce: open `#/p/r1`, Tab to "See details", then add a call on the server. After 15s, `activeElement` is `body`. The next Tab goes to "Call Mom now", at the top. Only "A new call came in." is announced.
- Fix: skip the redraw while focus is inside the list, and redraw once it leaves.
```js
if (sig() !== last && !playing && !body.contains(document.activeElement)) { ... }
```
Add `body.addEventListener('focusout', () => setTimeout(() => { if (!body.contains(document.activeElement)) maybeRedraw(); }, 0))` so the held update is applied afterwards. A "Pause updates" toggle would also satisfy 2.2.2.

### M3. Setup step 8 replaces its `role="status"` content every 3 seconds
- WCAG 4.1.3 Status Messages (AA), 2.2.2.
- Where: `public/app.js:1041`. `consentEl.replaceChildren(...)` runs on every poll, even when nothing changed.
- Reproduce: set `consent_at` or `declined_at`, open `#/p/r1/setup/8`, and count mutations in the `[role=status]` regions. About 3 per 10s. Many screen readers re-read "Mom said yes on the phone on November 28." each time. Behaviour varies by screen reader; the mutations are measured.
- Fix: keep the last state and replace only when it changes.
```js
const key = r.declined_at ? 'd' : r.consent_at ? 'c' : 'n'; if (key === lastKey) return; lastKey = key;
```

### M4. Text input, select and textarea borders have 1.4:1 contrast
- WCAG 1.4.11 Non-text Contrast (AA).
- Where: `public/style.css:116` and `site/style.css:99` use `border: 2px solid var(--line)`. `--line` (#d9d4c9) against the white field is 1.48:1 in light mode and 1.41:1 in dark. The border is the only thing that shows where a field is. All fields are affected: password, name, phone, select, API key, reply box.
- Fix: add a field token.
```css
:root { --field: #767676; }                       /* 4.54:1 on white, 4.17:1 on --bg */
:root[data-theme="dark"], @media dark block { --field: #8b95a3; }  /* 5.3:1 on --surface */
input[type=text], input[type=password], input[type=url], input[type=tel], select, textarea { border: 2px solid var(--field); }
```
Add `--field` to both dark blocks. The demo needs the same change.

### M5. Voice messages have no text alternative
- WCAG 1.2.1 Audio-only (Prerecorded) (A).
- Where: `voicemailPlayer()` in `public/app.js` (about line 235). Only a native `<audio controls>` is offered, and the markup around it has no transcript.
- Reproduce: open Home or a call with `has_voicemail`. A deaf or hard-of-hearing family member (including an older one) cannot get the message. For a stopped scam caller the message may be the only evidence.
- Fix: provide a transcript, even a short machine one, next to the player, or at least say it. Minimum: `h('p',{class:'small muted'}, 'Transcript not available. Call ' + L + ' or play the message with a helper.')`. Better: transcribe the recording on the server and show it in a `<details>` under the player.

### M6. Demo: a dead "Say it" form is visible during scripted calls and after every call ends
- WCAG 4.1.2 Name, Role, Value (A), 3.3.2, 2.4.3 (confusing interactive control).
- Where: `site/style.css:97` sets `.reply { display: flex }`, which overrides the `hidden` attribute at `site/index.html:102`. The demo CSS has no `[hidden]{display:none!important}`; `public/style.css:49` does.
- Reproduce: open `#play/grandchild-bail`. `#reply-form` is visible, with `display: flex` and the `hidden` attribute set. Typing in it does nothing. After a typed call ends, `showResult` hides the form, but it stays on screen and is still focusable.
- Fix: one line in `site/style.css`: `[hidden] { display: none !important; }`.

### M7. Demo: the call outcome is never announced
- WCAG 4.1.3 (AA).
- Where: `showResult()` at `site/app.js:133`. `#player-result` is not in a live region (the log is `aria-live=polite`, the result is outside it). `tabindex=-1` is set but `.focus()` is never called.
- Reproduce: watch a scripted call with a screen reader. The bubbles are read, then nothing announces "Stopped" or "Put through with a caution", which is the point of the demo. Focus stays on the h1 or the reply box.
- Fix: add `$('#player-result .result')?.focus();` at the end of `showResult`, or give the container `role="status"` in `site/index.html:107`: `<div id="player-result" role="status"></div>`.

### M8. Demo: an empty API key marks the field invalid with no message
- WCAG 3.3.1 Error Identification (A), 1.4.1 Use of Colour (A).
- Where: `site/app.js:226-230`. It only sets `aria-invalid="true"` and moves focus. No text is shown, `aria-describedby` is null, and the flag is never cleared.
- Reproduce: Advanced, choose "The real screener prompt", press Start a call with no key. A sighted user sees a red border and nothing else.
- Fix: add `<p id="key-err" class="small" role="alert" hidden>Type your OpenAI key, or choose the keyword rules.</p>` after the input. In `startOwn`, set `aria-describedby="key-err"` and show it. Remove the `aria-invalid` on `input`.

### M9. Demo: scripted playback runs about 7 seconds with no pause or skip
- WCAG 2.2.2 Pause, Stop, Hide (A).
- Where: `playScenario`, `site/app.js:148-175`. Delays are 700 to 900 ms per line, and each bubble calls `scrollIntoView`.
- Reproduce: press "Watch a scam call get stopped". 10 bubbles arrive over 6.7s, and the page scrolls on its own. With "Read it aloud" on, it waits on speech as well. Users with low vision, tremor or a screen reader read more slowly than this. With `prefers-reduced-motion` it finishes in 34 ms, which is good.
- Fix: add a "Show the whole call now" button inside `#view-player`. It sets `playToken++` and renders the remaining bubbles at once. Make the same `reduceMotion` path (delay 0) available from a checkbox.

## Minor

### m1. Form errors and hints are not tied to their fields
- WCAG 3.3.1, 1.3.1, 3.3.2.
- Where: login (`public/app.js:~262-285`), the wizard step 3 (line 786), contacts, facts and the settings forms. A global `#alert` says "Please fill in their first name." and focus moves to the field. The field has no `aria-invalid` and no `aria-describedby`. The `.hint` paragraphs are not tied to their inputs either.
- Fix: give each hint an id and add `aria-describedby` on the input. In `showError(msg, field)`, set `field.setAttribute('aria-invalid','true')` and `field.setAttribute('aria-describedby', 'alert')`. Remove them in the existing `input` handler.

### m2. Focus is lost after confirming a delete
- WCAG 2.4.3. After "Remove" (saved numbers, facts), `refresh()` rebuilds the list and focus is `body`. Cancel and Escape restore focus correctly.
- Fix: after `refresh()`, focus the list heading (`#h-trusted` with `tabindex="-1"`) or the next remove button.

### m3. Repeated identical button names
- WCAG 2.4.6, 2.5.3. "Always let this number through" (several per page), "Play voice message (12 seconds)", "See details", "See calls" and "Settings" on the people list. The list-item context saves the links under 2.4.4, but button users hear the same name repeatedly.
- Fix: add `aria-label` such as `Always let ${fmtPhone(call.caller_number)} through`, and `Play voice message from ${who}`.

### m4. Disabled "Next" and "Finish setup" buttons give no reason
- WCAG 4.1.2, 3.3.5-style guidance. Steps 4, 6 and 8 use `disabled`, which removes the button from the tab order. Keyboard and screen-reader users cannot discover that it is waiting. (The 2.97:1 contrast of the dimmed text is exempt as a disabled control.)
- Fix: use `aria-disabled="true"` plus `aria-describedby` pointing at the existing status or warning text, and ignore the click while it is set.

### m5. Fields about the user have `autocomplete="off"`
- WCAG 1.3.5 Identify Input Purpose (AA). "Your first name" (`w-fam`) and "Your phone number" (`w-famph`) at `public/app.js:786-790`.
- Fix: `autocomplete: 'given-name'` and `autocomplete: 'tel'`. Leave the other people's fields as they are.

### m6. Generic page titles
- WCAG 2.4.2, 2.4.6. Dashboard call detail is "Call detail - GuardLine" with an h1 "Call detail". Demo `<title>` is "GuardLine demo" on every view (`site/app.js` never sets `document.title`).
- Fix: dashboard `page(\`Call from ${who}\`...)`; demo, in `route()`: `document.title = (heading?.textContent || 'Home') + ' - GuardLine demo'`.

### m7. Standalone text links are small
- WCAG 2.5.8 Target Size (Minimum), 2.5.5 (AAA). Links on their own line measure 20 to 21 px high: "See what was said", "Open setup step 4", "Go to the test call", "See the codes again", "Test call: not done", "Carrier page", the ntfy links, and the demo footer links ("Pitch deck and launch kit", "Source code"). People-list links are 25 to 28 px. They have room around them, so most pass by the spacing exception, but the older users in the brief will miss them.
- Fix: `main p > a:only-child, main li > a:only-child, .row > a:not(.btn) { display: inline-flex; align-items: center; min-height: 44px; }` in `public/style.css`; the same in `site/style.css` for `.how` links.

### m8. Fridge card scrolls sideways at 200% text
- WCAG 1.4.4 Resize Text, 1.4.10 Reflow. `.fridge .blank { min-width: 9em }` (`public/style.css:152`). At 390px with text doubled, `#/p/r1/card` is 485px wide. At 320px and normal text there is no overflow.
- Fix: `.fridge .blank { min-width: 0; width: 9em; max-width: 100%; }`.

### m9. The "copy this text" box has a name that assistive tech may ignore
- WCAG 4.1.2. `copyBox()` gives a `<pre tabindex="0" aria-label="Backup text to paste">` no role. An `aria-label` on a role-less element is not reliably exposed, and the ARIA tree drops it.
- Fix: add `role: 'region'` (or `role="group"`) to the `pre` in `copyBox()`.

### m10. At 320px and 200% text together, several screens scroll sideways
- WCAG 1.4.10 (stricter than the AA test, which is clean on its own). Home (381px), call detail (323px), settings (the ntfy URL, 329px), setup 5 (342px), setup 7 (359px). The causes are flex children without `min-width:0` (`.item`, `.choice span`) and long links.
- Fix (not tested): `.item > *, .row > *, .choice > span { min-width: 0; }` and `main a { overflow-wrap: anywhere; }`.

### m11. Links open in a new tab without saying so
- WCAG 3.2.5 is AAA, so this is best practice. Step 7 (App Store, Google Play, ntfy), settings (ntfy link) and step 9 (print card) use `target=_blank` with no hint. Only "See what was said (opens in a new tab)" has one.
- Fix: add " (opens in a new tab)" to the link text, or a visually hidden span.

## Passed

- Keyboard: every dashboard route (16) was Tab-walked. No traps, no positive tabindex, DOM order equals visual order, and every stop shows a 3px outline (`:focus-visible`, token `--focus`). The wizard was completed by keyboard from People through step 5, including radios by arrow keys.
- Dialogs: `showModal()` gives a trap, `aria-labelledby` points at the title, "Cancel" has initial focus, Escape closes without acting, and focus returns to the trigger on cancel. At 320x568 with 200% text the dialog scrolls and both buttons stay reachable.
- Route change moves focus to the `h1` (`#page-title`). The skip link works. One `h1` per screen and no skipped heading levels on 19 dashboard views and 8 demo views.
- Landmarks: banner, labelled navigation, main; labelled sections on contacts and settings; the demo also has a footer.
- Names: every control has an accessible name (the only "noname" hits were a closed `<details>` and were false positives). No duplicate ids or broken `aria-labelledby` refs on the dashboard.
- Live regions: a persistent `#live` status plus `#alert` (`role=alert`) carry saves, copies, new calls and test results. The demo log is `aria-live=polite`.
- Outcomes are never colour-only: every badge, notice and the "stopped" state carries text, and the progress bar has "Step n of 9".
- Contrast: all rendered text is at least 4.5:1 in light and dark on 19 dashboard views and 8 demo views (only the disabled "Next" button is below, which is exempt). Badge, notice and muted pairs are 5 to 10:1. The focus ring is 3.9 to 10:1 against every surface. Brand links on tinted notices are 5.0 to 6.1:1.
- Targets: all buttons, nav links, `.btn`, radio and checkbox labels are 44 to 52px tall; nothing interactive is under 20px.
- Reflow: no horizontal scroll at 320px or 390px (light and dark), and none at 1280px. Text at 200% is clean on both UIs at 390px except the fridge card (m8). WCAG 1.4.12 text spacing causes no clipping or overflow.
- Reduced motion: no CSS animation or transition exists; `scroll-behavior` is forced to auto; the demo scripted run drops its delays to 0.
- Audio: the native `<audio controls>` is labelled "Voice message", reachable by keyboard, takes focus when opened, and the refresh does not redraw while it plays. (A text alternative is missing: M5.)
- Plain language, Flesch-Kincaid grade of the main text: call detail (5.8), step 1 (4.3), step 2 (7.3), step 4 (7.5), step 5 (5.7), step 8 (3.1), step 9 (5.6), settings (6.9), card (4.3), demo home (5.9), demo how (7.3). Dashboard home is highest at 9.2 because of the long "This week: ..." summary line. Wording is plain; the Twilio terms ("TwiML Bins", "Primary handler fails") only appear in the manual backup steps and are explained.
- Not covered: `site/launch/` (pitch deck and launch kit), real screen-reader speech output, and setup steps 6 to 9 by keyboard only (they were walked by Tab and by survey, not driven end to end).
