# Rehearsal plan

Type: grilling
Status: resolved
Blocked by: 14

## Question

How is the system rehearsed before camp at the end of December 2026? Decide who takes part, when, how many phones, and which drills are run. It must include:

- a camera scan on an Android phone, which [Real-phone scan test](12-real-phone-scan-test.md) assumed and did not test, with the Mini App scanner as the fallback if it fails ([Scan refusals and code lifetime](13-scan-refusals-and-code-lifetime.md));
- an outage drill: a restart mid-Round and HQ on paper ([Outage recovery](10-outage-recovery.md));
- an HQ entry, a Change puller and a Revive ([Death registration at HQ](02-death-registration-at-hq.md)).

## Comments

2026-12-08, from [Bot message voice](16-bot-message-voice.md) (provisional): add a check. Target messages lead with a neutral line and put the name last so it stays off the lock screen. See on an iPhone and an Android phone whether the notification preview still shows the name; if it does, try Telegram spoiler formatting on the name.

## Answer

2026-12-08.

- There is no organised rehearsal with GMs or stand-in players. The system is rehearsed as a **local dev rehearsal**, run by the developer on a localhost instance ([Hosting and stack](04-hosting-and-stack.md) keeps the service runnable there).
- The developer owns its timing, phones and drill order; none of that is specified here.
- The checks named in the Question and in the comment above stand as the rehearsal's checklist: the Android camera scan (Mini App scanner if it fails), a restart mid-Round with HQ on paper, an HQ entry, a Change puller and a Revive, and the lock-screen preview of a Target message on an iPhone and an Android phone.

Not covered by a local rehearsal, and accepted: the Cloud Run deployment under a restart, the venue's internet, and GMs' first use of the admin panel, which will be on the night.

2026-12-08, later: the checklist is written out in [test-checklist.md](../test-checklist.md). It adds a Cloud Run section, so the deployment under a restart is no longer an accepted gap; the venue internet and GM practice still are.
