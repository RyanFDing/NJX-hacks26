# RELAY: scheduled check-in for GuardLine

You are an unattended cloud session. Nobody will answer questions, so never ask one and never wait.
Another cloud session (the main session) should be working in this repo from `HANDOFF.md` on one of these branches: `finish`, `claude/finish`. What you do depends on whether it is still alive. Your slot (0700, 1100 or 1500, Pacific time) was given in your prompt.

1. Run `TZ=America/Los_Angeles date`. If it is at or after 19:00 PST on 2026-11-28, do nothing and stop.
2. Run `git fetch origin`. The work branch is whichever of those branches has the newest commit on origin; check it out. Read `HANDOFF.md` fully (and any file it tells you to read first). Its hard rules apply to you as worded: the 19:00 stop, never push to main, no Fable subagents (haiku for mechanical work, sonnet for normal work, opus for hard judgment).
3. Find the age of the main session's work: `git log -1 --format=%cI`
4. **If that commit is less than 75 minutes old, the main session is alive.** Do NOT continue its steps. Do one fresh-eyes review for your slot instead:
   - **0700, the first-time user.** Someone got the link in a group chat and opened it on a phone with no context. Build and serve what exists and walk every flow in a headless browser at 390x844. Where do they get confused, stuck, or stop trusting it?
   - **1100, security and privacy.** Can one person read another's data? Is every endpoint checked, limited and validated? Does delete really delete? Is any secret, real name or real personal data in the repo? Does any text claim a privacy or safety property the code does not have?
   - **1500, the tired judge and final QA.** You are a judge on your 40th demo, then a tester four hours before the deadline. What is broken, half-done, slow, ugly on a phone, or claimed in the docs or pitch but not true in the product? Check every number and claim in the pitch material against the repo.
   Verify by running things (install, tests, build, a headless browser), not by reading alone. Write findings to `docs/reviews/<slot>-review.md`, ranked BLOCKER / MAJOR / MINOR, each with the file and line, what a person would see, and the smallest fix. The first line of the file must be: `FOR THE MAIN SESSION: read this and fix the BLOCKER and MAJOR findings.` Change no other file. Commit, run `git pull --rebase origin <work branch>`, and push to the work branch (if refused, push to `claude/review-<slot>`). Then stop.
5. **If that commit is 75 minutes old or more, the main session has died.** Take over: continue from the Progress section of `HANDOFF.md` under the same rules until 19:00 PST, and add "relay took over at <time>" under Progress.
