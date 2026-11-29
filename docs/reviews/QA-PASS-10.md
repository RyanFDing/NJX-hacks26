# QA pass 10: family dashboard, changes since 6159a35

Method: `npm run build:site`, static server on port 8731 for `site/`, Playwright Chromium on `dashboard/` (mock API, sample data) at 390x844 and 1280x800, light and dark. Scripts and screenshots: `/tmp/claude-0/-home-user-NJX-hacks26/504c5184-0d95-5f49-90ba-2e37ae5eb06c/scratchpad/qa10/`.
`node scripts/check-dashboard.mjs`: all checks passed. `npm test`: 32 files, 391 tests passed.
No console errors or warnings, no failed requests, no horizontal overflow on People, home (r1, r2), Settings, setup steps 1 to 9, in either theme or width.

Counts: 0 BLOCKER, 0 MAJOR, 4 MINOR

## Verified working
- Trust dialog (hung-up row, held call detail): opens with Cancel focused, Escape closes it and focus returns to the trigger button, Enter on Cancel does nothing, Tab cycles Cancel / Let it through, confirm saves and focus moves to the "Saved" status. Wording matches the call: held "was not sure ...", hung-up has no reason line.
- No trust button on blocked + sure calls (c1, c6): list and detail. Present on held (c2, c7, c11) and hung up (c5).
- Push return: signed out, open `#/p/r1` or `#/p/r1/calls/c2`, sign in, land on that hash. Plain sign-in goes to `#/people`. Unknown id shows "Page not found" with a way back.
- People: "Continue setup" on Walter goes to step 4 (fallback missing); not shown for Margaret.
- Home after setup: with a confirmed test call, "GuardLine is on for Dad ... Your test call came through." Week tiles for Margaret: 2 + 3 + 2 + 1 = 8, matches "8 calls checked".
- Step 8: after the yes, the call parts hide, focus and scroll go to the phone setup heading (390 and 1280, both themes). Footer stacks on 390 (Next on top, Back last, full width).
- Settings pause note links to step 9; step 9 wording matches Settings ("Pause ... calls still arrive as GuardLine call").

## MINOR

### 1. Unconfirmed test call counts as a real caution
Route: `#/setup/8` for Dad, then `#/p/r2` (home).
Steps: press "Call Dad now", wait for the test call to arrive (4 s in the sample), do not answer "Did Dad's phone ring?", open home.
Wrong: home shows "This week: 1 with a caution, 1 call checked" and the banner "A call came through with a caution ... If Dad answered, Dad heard the caution first" for the family's own test call. The call is only marked as a test after the Yes. Once Yes is pressed, the tiles and banner correct themselves.
Fix: in step 8, treat a call that arrived after the test started as the test until answered (or show the banner only when `!c.is_test` and the call is not the one step 8 is waiting for), or say "Your test call" on the banner.

### 2. Two stacked "GuardLine is on" notices after a confirmed test
Route: `#/p/r2` after step 8 Yes.
Wrong: "GuardLine is on for Dad (since Sunday 2:07 AM). Your test call came through. ..." is followed directly by the green notice "GuardLine is on for Dad. Nothing to do. You'll get an alert ...". Same claim twice, two different "since" details.
Fix: when the test-call summary is shown, skip the `allQuiet` notice, or merge them.

### 3. Step 8 lead still describes the parts that were hidden
Route: `#/p/r2/setup/8` after the yes.
Wrong: the lead "The best way: sit beside Dad while GuardLine rings Dad's phone. Dad presses 1 to try it." and the title "Ask Dad and turn it on" remain above "3. Dad's answer", although steps 1 and 2 are gone and the yes is already in. Heading "3." now starts the page with no 1 and 2.
Fix: hide the lead with `beforeYes`, and renumber or drop the "3." when 1 and 2 are hidden.

### 4. Step 9 repeats itself
Route: `#/p/r2/setup/9` (route A).
Wrong: heading "How to turn GuardLine off completely" is followed by the sentence "To turn GuardLine off completely, do both of these on Dad's phone:".
Fix: shorten the sentence to "Do both of these on Dad's phone:".

## Not reproduced / notes
- The sample's All calls list shows "Yesterday" twice and a call time of 9:00 PM in the list vs 9:01 PM on its detail page. This comes from the mock's unsorted call array and per-load clock, not from the app.
- On a phone the Sign out button sits in the Menu dialog (expected).
