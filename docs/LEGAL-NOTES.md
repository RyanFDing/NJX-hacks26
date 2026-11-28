# Legal notes: questions for a lawyer

**This is not legal advice and gives no legal conclusions.** It lists what GuardLine does that a lawyer should look at, the background found on 2026-11-28 (through web-search summaries; the primary sources were not opened from this session, see `docs/research/MARKET-CARRIERS-LEGAL.md`), and the questions to ask.

## What GuardLine does that matters here

- It answers calls to a number on behalf of a protected person, and says at the start: "Hello. You've reached an automated assistant that answers calls for this number. I'll ask who's calling and why. It only takes a moment, and the call is transcribed."
- The caller's audio is streamed to OpenAI for speech recognition and the voice assistant, and the transcript is sent to a model for screening. Audio is not stored by GuardLine. Transcripts are stored on the family's own server for a retention period they choose (default 30 days); with the default visibility, calls put through cleanly keep no number, name, reason or transcript. Deleted rows are overwritten in the database file; copies remain in the host's daily volume snapshots for up to 14 days and in any backup file the family downloaded.
- A caller who is stopped, or whose call she did not pick up, may leave a 60-second voice message, stored in the family's Twilio account and deleted with retention or delete-all. Under the default visibility, messages on calls she did not pick up are not shown to the family.
- A family member (not the protected person) sets it up and sees stopped and cautioned calls and calls where the caller hung up on the assistant, with transcripts. Other relatives can be given a family code: they see the same calls but cannot change screening or delete records.
- Before her number goes live, GuardLine places a setup call to the protected person (with the family member beside her) and she presses 1 to turn it on or 2 to keep it off; until she presses 1, calls ring her directly and nothing is kept. The family can instead turn it on first and let GuardLine ask her on the first call it puts through cleanly; calls before that are screened without her yes (question 9). Only her key press on a call can let the family see every call.
- Calls that mention an emergency, and calls where GuardLine is unsure or broken, are put through, never blocked.

## Background (unverified summaries, for orientation only)

- Roughly 11 to 12 US states are commonly listed as requiring all parties' consent to record a phone call (lists differ; e.g. California, Connecticut, Delaware, Florida, Illinois, Maryland, Massachusetts, Montana, Nevada, New Hampshire, Pennsylvania, Washington). Sources: RCFP recording guide, Kilpatrick Townsend wiretap chart (July 2024).
- The FCC's February 2024 ruling treats AI-generated voices as "artificial" under the TCPA; it concerns outbound calls.
- California's BOT Act and Utah's AI Policy Act require some bot disclosures in some settings; their reach over an inbound screening assistant is a question below.

## Questions

1. Does the opening line satisfy all-party consent where it applies, and does a caller who keeps talking after it consent? Should the wording or timing change (for example, "this call is recorded" instead of "transcribed")?
2. Is a transcript of the caller's speech, made by a service acting for the person called, a "recording" or an "interception" under federal and state wiretap laws (including California's CIPA)? Does it matter that the audio itself is not stored?
3. Which state's law applies when the caller, the protected person, the family member and the servers are in different states?
4. Is GuardLine (or the family running it) acting as the called party's agent, and does that change the analysis compared with the called party recording?
5. Does sending the caller's audio and transcript to OpenAI (and Twilio) as processors raise separate issues, and what terms should the family accept with them?
6. Is any of this voice or biometric data under state biometric laws (Illinois BIPA, Texas, Washington)? GuardLine does no voice identification today.
7. Retention: is the default of 30 days reasonable, should callers be able to ask for deletion, and who may see transcripts (the family member, other family on a family code)?
8. Do state AI or bot disclosure laws apply to an assistant that answers inbound calls? Is "automated assistant" enough disclosure?
9. Consent and capacity of the protected person: can a family member set this up for a parent; what if the parent has dementia or the family member holds power of attorney or guardianship; is pressing 1 on a call a meaningful consent record?
10. Liability if a real emergency or medical call is delayed, sent to a voice message, or (despite the design) stopped. What should the terms of use and the setup screens say?
11. HIPAA: if a doctor's office leaves health details in a transcript or voice message, does that create any obligation for the family running GuardLine (likely not a covered entity) or for this open-source project?
12. Do pushes to a family member that say a call was "stopped" create privacy or defamation exposure for a legitimate caller who was stopped by mistake?
13. Carrier terms: are there limits on forwarding a personal line to a third-party number that answers automatically?
14. Marketing: which claims are safe ("stops likely scams", "puts real callers through")? The spec already forbids catch-rate claims beyond the labelled scripted tests.
15. Is publishing GuardLine as open-source software, which families run themselves, different in liability from offering it as a hosted service?
