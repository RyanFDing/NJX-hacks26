# G6 critic: launch/walkthrough (self-playing 90-second demo)

Judge's pass, 2026-11-28. Checked in Playwright at 1280x800 (light) and 390x844 (light and dark): about 20 s of autoplay, all 11 lines stepped with Next, Space and the arrow keys, the seek bar moved backwards within a scene and across scenes, and the end state. No console errors, no horizontal scroll, and dark mode contrast is fine. `tests/launch-walkthrough.test.ts` passes (7/7). `site/launch/walkthrough/index.html` is identical to `launch/walkthrough/index.html`.

**Verdict.** Played straight through, it lands the product. By 0:48 a judge has seen a scam stopped, and the honesty labelling is the best in the kit: the banner, "Sample data" on every scene, "Sample call. Fictional caller, pre-written AI answer", and "She's fictional" in the narration. Nothing in it claims a real call was screened. It falls apart when you step through it, though, and the three short calls (lines 7 to 9) flash past too fast to read.

## BLOCKER

1. **Stepping through shows blank scenes.** Where: `seek()` and `render()`. Pause, then use Next or the right arrow, and every line opens at its very first millisecond. Line 4 shows only the call title. Lines 7, 8 and 9 show only "The pharmacy", "The Medicare benefits call" and "The hospital", with no transcript, verdict or caution. Line 5 has no decision card. Line 6 says "Her phone doesn't ring" but the red Stopped card is missing. Lines 10 and 11 show only their headings. The launch page advertises "pause, step through", so a judge who clicks Next sees empty boxes. **Fix:** when paused, render a beat in its finished state (render at `b.start + b.dur - 1` while `!playing`), or have Next and Back seek to `b.start + b.dur - 1`. Keep playback as it is.

## MAJOR

2. **Lines 7 to 9 go by too fast.** Where: `callElements`, `solo` branch. Each solo call gets the whole beat, about 7 to 8 s. In that time 8 to 10 bubbles appear in about 3.5 s, roughly one every 0.4 s. The verdict and Margaret's caution, which is the product's differentiator, are on screen for about 1.5 to 2 s (measured: 1:02 to 1:03 and 1:08 to 1:09 on desktop). The auto-scroll pushes them up as they arrive. **Fix:** for `part: "all"` calls, skip the transcript and show only the caller's reason line, the verdict and the caution. Or add about 4 s of hold to solo beats (`dur += 4000`) so the result and caution stay up for at least 4 s.
3. **The controls move as the caption changes length.** Where: `.caption { min-height: 7.5em }`. The caption is 2 lines on line 1 and 5 lines on line 11, so Play, Back and Next drop about 80 px at 1280 wide. A judge clicking Next repeatedly ends up clicking the wrong control or the seek bar. **Fix:** size the caption for the longest line (about 10.5em at 1280), or put the controls above the caption.
4. **Phone width (390x844): the caption is below the fold.** At load only "Line 1 of 11" and about 1.5 lines of caption are visible under a 388 px screen box that is mostly empty. You can't read the narration and watch the scene together, and the DEMO.md recording is phone-sized. **Fix:** under 900 px, overlay the caption at the bottom of `.screen` like subtitles, or make it `position: sticky; bottom: 0`. Move the notice under the player, or shorten it.
5. **The family's side is never shown.** The person who pays is Dana, and the deck's ask is pilot families. The narration says "goes to her family", but there is no frame of what Dana gets. **Fix:** during line 6, with no new spoken line, add a "Dana's phone (sample)" card with the real alert text from `src/alerts.ts` `buildAlert('blocked')`. The demo site already mirrors `buildAlert('held')`.
6. **It ends on a hedge and runs 1:36, not 90 s.** The last thing a judge hears is "I haven't checked them on the providers' pages yet." **Fix:** the cost card already says "not yet checked on the providers' pages" on screen. Cut the spoken caveat from line 11 (in DEMO.md and the beat) so the video ends on "try being the caller yourself". That also brings it close to 90 s. It stays honest because the caveat remains visible.

## MINOR

7. **Next stays enabled at the end and does nothing**, and Back is the same at 0:00. Fix: set `disabled` at the limits.
8. **Space doesn't always play or pause.** If a button has focus (for example after clicking Next), Space activates that button, although the footer says "Space plays or pauses". Fix: inside `#controls`, catch Space on keydown, call `preventDefault()` and `toggle()`.
9. **Result cards are in the past tense.** "The call rang through to Margaret." and "Margaret heard a caution first, and her family got an alert." A screenshot of the card alone reads like a log of a real call. Fix: use the present tense with "sample", for example "Sample: Margaret hears a caution first; her family gets an alert". Change the same string in `site/app.js`, which the test checks against.
10. **Inconsistencies with the deck:**
    - Deck slide 8 says "Each path has an automated test", but the walkthrough says "The first two have automated tests". Align the deck to the more cautious wording unless the backup path has its own test.
    - Deck slide 2 cites the FTC report directly, without the "not yet checked against the report itself" caveat that the walkthrough and DEMO.md use. Add it.
    - The scene labels "Deck, slide 2" and "Deck, cost slide" don't match the deck. The stat card looks different, and the cost slide is slide 10 and also carries the $49.99 comparison. Rename them to "From the deck (slide 2)" and "From the deck (slide 10)".
11. **The cost scene says "Sample data" in its top bar.** That should read "Estimate".
12. **The "Hear a scam call get stopped" pill in the home scene is a live link.** Clicking it mid-play leaves the walkthrough. Make it a non-link (a `span`); the header already has "Try the demo yourself".

## Single change that would most improve it

Make each beat settle on its outcome: when paused or stepping, show the beat's finished state, and give the three short calls verdict-plus-caution screens that stay up for at least 4 s instead of a transcript that flashes past. Right now the most memorable frame, Margaret's "Careful. GuardLine is not sure about this caller…", is either missing or on screen for under 2 s.

Screenshots: `/tmp/claude-0/-home-user-NJX-hacks26/c8541c9a-50d4-56ee-af60-09f94b3732a0/scratchpad/critic-*.png`
