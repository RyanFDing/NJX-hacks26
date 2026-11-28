# Design note: weekly "calls we stopped" summary (built: see src/weekly-summary.ts)

**Why.** Alerts are quiet by design, so in a calm week the family hears nothing and may wonder whether GuardLine still works (psych review m7). A weekly summary proves it is alive without adding pushes.

**What it would do.** Every Sunday evening, one low-priority push per protected person: "This week for Mom: 12 calls checked, 9 stopped, 2 put through with a caution, 1 hung up. Open to see." A quiet week says "No calls from unknown numbers reached GuardLine this week. If that seems wrong, make a test call." The same numbers already appear at the top of the dashboard (`GET /api/recipients/:rid/summary`).

**Contract.** A scheduler in the server (the hourly retention timer can check "is it Sunday 18:00 in the family's time zone and not yet sent this week"), a `last_summary_at` column, and a `summary` alert kind in `src/alerts.ts`. No numbers, names or transcript in the push, as for every alert.

**Optional, for the parent.** A spoken weekly call to her ("This is GuardLine. This week I stopped 9 calls for you. Your family can see them.") only if she asks for it in the consent call; it costs one outbound call a week.

**Psych risks.** A quiet week reads as "it does nothing" and the family cancels; the wording must say no scam calls is good news. A loud week can frighten; never use "attack" or "targeted".

**Smallest test.** Ten families, four weeks: count dashboard opens after the summary and how many families mute GuardLine's pushes; compare with four weeks without it.
