# GuardLine: hosting and pricing research (2026-11-28)

**LIMITATION (read first): WebFetch could not reach ANY provider site (fly.io, render.com, railway.com, koyeb.com, twilio.com, openai.com all failed DNS, "outside allowed network domains"). Only WebSearch worked, so every figure below comes from search-result summaries (some third-party), not from a fetched official page. Every price is therefore UNVERIFIED. Re-check each link before spending money. Items I could not find at all say NOT FOUND.**

## A. Hosting

| Host | Free tier / trial today | Sleeps / cold start | WebSocket | Persistent disk | Cheapest always-on small Node |
|---|---|---|---|---|---|
| Fly.io | New accounts: short trial (reported 2 h runtime or 7 days) UNVERIFIED; old free allowance only for legacy orgs UNVERIFIED | Only if you enable auto_stop; can be set to never stop | Yes | Volumes $0.15/GB-mo UNVERIFIED | shared-cpu-1x 256MB about $2.19/mo; extra RAM $6/GB-mo, so 512MB about $3.69 (derived) UNVERIFIED |
| Render | Free web service exists UNVERIFIED | Sleeps after 15 min idle, about 1 min to wake (docs via search). Unusable for phone calls | Yes | Disks only on paid services, $0.25/GB-mo UNVERIFIED; free = ephemeral FS | Starter $7/mo UNVERIFIED (512MB per my memory, not confirmed) |
| Railway | One-time $5 trial grant UNVERIFIED | No sleep on paid by default | Yes | Volumes billed per GB-sec ($0.00000006/GB/s, about $0.16/GB-mo, derived) UNVERIFIED | Hobby $5/mo minimum incl. usage credit; RAM $10/GB-mo so 512MB about $5 plus CPU UNVERIFIED |
| Koyeb | Free instance (512MB, 0.1 vCPU) per docs; one source says free starter withdrawn for new users 2026-02-26 UNVERIFIED | Free instance scales to zero after 1 h, cannot be disabled; cannot attach volumes. Unusable | Yes | Paid plans only; Pro $29/mo + compute UNVERIFIED | NOT FOUND (smallest paid instance price) |
| Google Cloud Run | NOT FOUND this session | Scale to zero by default; min-instances=1 avoids it (billed for idle) | Yes (request timeout up to 60 min) | No local persistent disk (needs GCS/Filestore mount; SQLite unsafe) | NOT FOUND |
| Northflank | NOT FOUND this session (I recall a sandbox tier, unconfirmed) | NOT FOUND | Yes | Volumes available, price NOT FOUND | NOT FOUND |
| Oracle Cloud Always Free | Not searched; NOT FOUND | A VM, so always on | Yes | Block volume included in free allowance (unconfirmed) | $0 if capacity is available; known to be hard to get, accounts sometimes reclaimed. You run the OS, TLS and deploys yourself |
| Other | A small VPS (Hetzner, DigitalOcean, etc.) is a credible option; not researched, NOT FOUND | Always on | Yes | Local disk | NOT FOUND |

Sources: https://fly.io/docs/about/pricing/ , https://fly.io/pricing , https://render.com/docs/free , https://render.com/pricing , https://railway.com/pricing , https://docs.railway.com/pricing/plans , https://www.koyeb.com/docs/run-and-scale/scale-to-zero , https://koyeb.com/pricing

### Recommendation: Fly.io (one Machine, always on, with a volume)
Reason: cheapest of the verified-by-search options that never sleeps, supports WebSocket and has a real volume for SQLite. Render free and Koyeb free sleep (a call would hit a roughly 60 s wake, past Twilio's about 15 s timeout). Render Starter works but costs more (about $7 plus disk). Railway is comparable but pricier for RAM. Caveat: new Fly accounts probably need a credit card and may have no free tier, so budget about $3 to $4 per month.

Config file: `fly.toml` at repo root (plus a `Dockerfile`, or let Fly's Node buildpack detect it). Key settings:
```toml
app = "guardline"
primary_region = "sjc"

[build]            # or use Dockerfile

[env]
  PORT = "8080"
  DB_PATH = "/data/guardline.db"

[mounts]
  source = "guardline_data"   # fly volumes create guardline_data --size 1 --region sjc
  destination = "/data"

[http_service]
  internal_port = 8080        # must match the port Express listens on, bind 0.0.0.0
  force_https = true
  auto_stop_machines = "off"  # never stop (older syntax: false)
  auto_start_machines = true
  min_machines_running = 1
  [http_service.concurrency]
    type = "connections"
    soft_limit = 200
    hard_limit = 250
  [[http_service.checks]]
    method = "GET"
    path = "/health"
    interval = "15s"
    timeout = "3s"
    grace_period = "10s"

[[vm]]
  size = "shared-cpu-1x"
  memory = "512mb"
```
Notes: run exactly ONE machine (a volume attaches to one machine and SQLite is single-writer); do not scale to 2. Fly terminates TLS, so Twilio uses `wss://<app>.fly.dev/<ws-path>` and `https://<app>.fly.dev/<voice-webhook>`. Use `[http_service]` (WebSocket upgrades work on it). Add a `/health` route if none exists. Config reference: https://fly.io/docs/reference/configuration/ ; volumes: https://fly.io/docs/volumes/overview/ ; Node launch guide: https://fly.io/docs/js/ . (Config syntax is from my memory of the docs, not fetched this session: UNVERIFIED, run `fly launch` to validate.)

## B. Twilio (US), all UNVERIFIED (search summaries of https://twilio.com/en-us/voice/pricing/us and https://www.twilio.com/en-us/phone-numbers/pricing)
- Local number: about $1.15/mo.
- Inbound voice to local number: about $0.0085/min (one page showed conflicting $0.0220 + $2.15/mo, apparently the toll-free column).
- Outbound leg, local/US: about $0.0140/min (US mobile assumed same, NOT confirmed).
- Media Streams: NOT FOUND, no separate line item seen. Assume $0 extra, verify.
- Optional: emergency calling $0.75/mo per number if enabled.
- Trial (https://www.twilio.com/docs/usage/tutorials/how-to-use-your-free-trial-account): no card needed; expires after 30 days per search summary; free units per product (older page said $15 credit, now disputed); up to 5 verified recipient numbers; calls play a trial message and some TwiML verbs are restricted; whether Media Streams works on trial NOT FOUND. For a demo, upgrade the account (a few dollars).
- Billing note: during a `<Dial>` forward the caller's inbound leg keeps billing for the full duration, plus the outbound leg.

## C. OpenAI, all UNVERIFIED (third-party price trackers; official https://openai.com/api/pricing/ not reachable)
Per 1M tokens:
| Model | Audio in | Audio out | Text in | Text out |
|---|---|---|---|---|
| gpt-realtime-mini (reported successor gpt-realtime-2.1-mini, same price) | $10 | $20 | $0.60 | $2.40 |
| gpt-realtime | $32 | $64 | about $4 (one source) | about $16 (one source; another says $24 for 2.1) |

- Cached input: realtime-mini text $0.06, audio about $0.30 UNVERIFIED.
- One source claims gpt-realtime-mini shuts down 2027-01-20 (conflicts with other info): check the deprecations page before relying on the model name.
- Transcription inside Realtime (gpt-4o-mini-transcribe / whisper-1): NOT FOUND this session. From memory about $0.003/min (mini-transcribe) and $0.006/min (whisper-1): UNVERIFIED, from memory only.
- Cheapest chat model: NOT FOUND (gpt-5-nano / gpt-4.1-nano / gpt-4o-mini prices not returned). Placeholder from memory, UNVERIFIED: gpt-4o-mini $0.15 in / $0.60 out per 1M. gpt-5-nano is likely cheaper; check.
- Audio tokens per minute: NOT FOUND in docs. My memory of the Realtime docs: input audio about 1 token per 100 ms (600/min), output about 1 token per 50 ms (1,200/min). UNVERIFIED. Third-party per-minute breakdowns: https://www.cekura.ai/blogs/openai-realtime-api-pricing , https://www.eesel.ai/blog/gpt-realtime-mini-pricing

## D. Worked estimate (all inputs UNVERIFIED, see above)

Assumptions: caller speech 35 s = Realtime audio INPUT; receptionist (AI) speech 25 s = audio OUTPUT; 600 in-tokens/min and 1,200 out-tokens/min; gpt-realtime-mini; transcription $0.003/min on 35 s; screener = gpt-4o-mini placeholder prices; Media Streams free; forward leg 3 min to US mobile; inbound leg bills the whole 4 min (60 s + 180 s).

Per screened-and-forwarded call:
- Audio in: 35 s x 10 tok/s = 350 tok x $10/1M = $0.0035
- Audio out: 25 s x 20 tok/s = 500 tok x $20/1M = $0.0100
- Text/instructions overhead and context re-billing: assume 2x the audio cost as a cushion = +$0.027 (upper bound; cached input makes it lower). Use base $0.0135 for the lean case, $0.041 for the cushion case.
- Transcription: 35/60 min x $0.003 = $0.0018
- Screener: 2 x (1,500 in, 150 out) = 3,000 in x $0.15/1M = $0.00045; 300 out x $0.60/1M = $0.00018; total $0.0006
- Twilio inbound: 4 min x $0.0085 = $0.0340
- Twilio outbound forward leg: 3 min x $0.0140 = $0.0420
- **Total per call: lean $0.0135+0.0018+0.0006+0.034+0.042 = $0.092; with cushion about $0.12.**

Calls that are blocked after screening (no forward) cost only 1 min inbound plus AI: about $0.0085 + $0.0135 + $0.0018 + $0.0006 = about $0.025.

Monthly, one protected person, 5 unknown calls/day = 150/month, assuming every call is forwarded (worst case):
- Calls: 150 x $0.092 = $13.80 (cushion case 150 x $0.12 = $18.00)
- Number: $1.15
- Hosting (Fly shared-cpu-1x 512MB about $3.69 + 1GB volume $0.15): $3.84 (a dedicated IPv4, if needed, is extra; shared IPv4 should be free, UNVERIFIED)
- **Total: about $18.80 per month lean (about $23 with cushion).** Realistic mix where some calls are rejected is lower, roughly $10 to $15.
- Fixed cost with zero calls: about $5 per month.

## Headline
Recommended host: Fly.io, `fly.toml`, one always-on 512MB machine + 1GB volume (about $3.84/mo).
Headline numbers (UNVERIFIED, fetch was blocked): about $0.09 per fully forwarded call (about $0.12 conservative), and about $19 per month for 150 calls including number and hosting.
