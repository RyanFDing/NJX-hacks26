# What GuardLine costs to run

**Status: estimate. Every unit price below was read from web-search summaries of the providers' pricing pages on 2026-11-28, because this build session could not open the pages themselves (see `docs/DECISIONS.md`). Open each link and confirm before quoting a number.** Research notes: `docs/research/HOSTING-AND-PRICING.md`.

## Unit prices used

| item | price used | source (confirm here) |
|---|---|---|
| Twilio US local number | $1.15 / month | https://www.twilio.com/en-us/phone-numbers/pricing |
| Twilio inbound call to a local number | $0.0085 / minute | https://www.twilio.com/en-us/voice/pricing/us |
| Twilio outbound call (forward leg to her phone) | $0.0140 / minute | https://www.twilio.com/en-us/voice/pricing/us |
| Twilio Media Streams | no separate charge found | https://www.twilio.com/en-us/voice/pricing/us |
| Twilio recording (voice messages) | not found; small, only for stopped callers who leave a message | https://www.twilio.com/en-us/voice/pricing/us |
| OpenAI `gpt-realtime-2.1-mini` audio in / out | $10 / $20 per 1M tokens | https://openai.com/api/pricing/ |
| OpenAI realtime text in / out | $0.60 / $2.40 per 1M tokens | https://openai.com/api/pricing/ |
| Audio tokens per minute | about 600 in, 1,200 out (from memory of OpenAI's docs, **unverified**) | https://platform.openai.com/docs/guides/realtime |
| Transcription (`gpt-4o-mini-transcribe`) | about $0.003 / minute (**unverified**, from memory) | https://openai.com/api/pricing/ |
| Screener (`gpt-4o-mini`) in / out | $0.15 / $0.60 per 1M tokens (**unverified**) | https://openai.com/api/pricing/ |
| Fly.io shared-cpu-1x, 512 MB, always on | about $3.69 / month | https://fly.io/docs/about/pricing/ |
| Fly.io volume | $0.15 / GB-month | https://fly.io/docs/about/pricing/ |

## One screened call

Assumptions: 60 seconds of screening (the caller talks about 35 s, the assistant about 25 s including the opening line), two screener requests of about 1,500 input and 150 output tokens each, then 3 minutes on the phone with her if it is put through. During a forwarded call Twilio bills both legs: the caller's inbound leg for the whole call and the outbound leg to her.

| part | arithmetic | cost |
|---|---|---|
| Realtime audio in | 35 s × 10 tokens/s = 350 tokens × $10 / 1M | $0.0035 |
| Realtime audio out | 25 s × 20 tokens/s = 500 tokens × $20 / 1M | $0.0100 |
| Realtime context and instructions | assume as much again as the audio (cushion) | $0.0135 |
| Transcription | 35/60 min × $0.003 | $0.0018 |
| Screener | 3,000 × $0.15/1M + 300 × $0.60/1M | $0.0006 |
| Twilio inbound, stopped call (1 min) | 1 × $0.0085 | $0.0085 |
| **Stopped call total** | | **about $0.04** |
| Twilio inbound, forwarded call (4 min) | 4 × $0.0085 | $0.0340 |
| Twilio outbound to her (3 min) | 3 × $0.0140 | $0.0420 |
| **Forwarded call total** | 0.0294 AI + 0.0340 + 0.0420 | **about $0.11** |

Without the context cushion the totals are about $0.025 and $0.09; the range used on the site ("about 3 to 4 cents", "9 to 11 cents") rounds both.

## A month for one person

Five unknown calls a day, 150 a month. With route A, calls from her saved contacts ring her directly and never touch GuardLine, so they cost nothing here.

| case | arithmetic | per month |
|---|---|---|
| Fixed: number + server + 1 GB volume | $1.15 + $3.69 + $0.15 | **$4.99** |
| Worst case: every call put through | 150 × $0.11 = $16.50, + $4.99 | **about $21** |
| Lean worst case (no cushion) | 150 × $0.09 = $13.50, + $4.99 | **about $19** |
| A plausible mix: 60% stopped, 40% put through | 90 × $0.04 + 60 × $0.11 = $10.20, + $4.99 | **about $15** |

The site and pitch say "about $15 to $21 a month": the low end is the 60/40 guess above, the high end the cushioned all-put-through case.

## Several people in one family on one install

One install is for one family (the admin sees every call on it; do not share it between unrelated families). The server and volume are shared: each extra person adds a $1.15 number plus their calls. Ten people at 5 unknown calls a day each would be about $5 + 10 × ($1.15 + $16.50) ≈ **$180 a month**, or about $18 per person.

## What is not counted

- Ring time while her phone rings (billed on both legs; a few seconds per call).
- Twilio's per-recording storage for voice messages (only stopped callers who leave one; deleted with retention).
- ntfy is free on ntfy.sh for this volume; an access token needs an ntfy account (free tier, per ntfy's docs, **unverified**).
- Taxes and Twilio's regulatory fees on numbers.
- The OpenAI key's minimum prepaid credit, if any.
