# Team Daily

A Hebrew, right-to-left mobile website for small, private groups who do one short workout a day. People open a link from WhatsApp, pick one of three levels and get started. Every finished day counts as one workout for the team.

> **The workouts are not approved for real use yet.** All 37 cards are a preview library. A qualified fitness professional must review them first. Until then, a production site shows a rest day instead of a workout.

## Run it on your computer

Needs Node 22 or newer. There is nothing else to set up: development uses a local database in `.data/`.

```
npm install
npm run dev
```

Open http://localhost:3000. Sign-in codes and reminder emails appear at http://localhost:3000/dev/outbox instead of being sent.

| Command | What it does |
|---|---|
| `npm test` | Runs all tests. Set `TEST_DATABASE_URL` to run them on PostgreSQL. |
| `npm run simulate` | Simulates a year of workouts for 20 teams and reports repeats and spacing. |
| `npm run pictures` | Redraws the picture sheet for the reviewer. |
| `npm run jobs -- --once` | Runs the scheduled job once against a running site. |

## Put it online with Vercel

[vercel.json](vercel.json) holds the settings: servers in Frankfurt, database setup on every production release, and reminders checked every 30 minutes.

1. Import the repository in Vercel and connect a Neon PostgreSQL database in Frankfurt. This sets `DATABASE_URL`.
2. Add `AUTH_SECRET`, `CRON_SECRET`, `SMTP_URL` and `MAIL_FROM`. Add `APP_URL` only if you use your own domain.
3. Deploy. Add `CONTENT_MODE=preview` while testing before the workouts are approved.

Give the database and secrets to the Production environment only, so a contributor's preview never touches real data.

## Put it online anywhere else

1. Create a PostgreSQL database and an SMTP email account. Any provider works.
2. Set the variables in [.env.example](.env.example) on your host. `APP_URL`, `DATABASE_URL`, `AUTH_SECRET`, `CRON_SECRET`, `SMTP_URL` and `MAIL_FROM` are required.
3. Run `npm run build`, then `npm run db:migrate` and `npm start`. Building first means a failed build never changes the database.
4. Have a scheduler call `/api/cron` every 5 minutes with the header `Authorization: Bearer <CRON_SECRET>`. If your host has no scheduler, keep `npm run jobs` running. It is safe to run late, twice or in parallel.

Your host's proxy must set `X-Forwarded-For` itself, because sign-in limits per network rely on it.

## Approve workouts

1. Give [docs/CONTENT-REVIEW.md](docs/CONTENT-REVIEW.md) to the reviewer.
2. Make their changes in `src/lib/library/`. Raise a card's `version` when you change it, then run `npm run content -- sheet`.
3. Approve each card: `npm run content -- approve push-squat "Reviewer name"`. `npm run content -- list` shows what is left.

An approval covers the exact text reviewed. Any later edit needs a new approval, and so does a change to how its pictures are drawn. After such a change, run `npm run content -- list` before releasing in approved mode: too few approvals mean rest days. Aim for at least 30 approved cards, including 10 gentle ones and the reserve cards.

**Emergency stop:** `npm run content -- withdraw push-squat "Your name" "reason"`. This takes the workout down for every team at once, keeps credit already earned and protects everyone's streak.

For a private test before the review, set `CONTENT_MODE=preview`. Every workout then carries a notice.

## Where things are

| Path | Contents |
|---|---|
| `src/lib/library/` | Exercises and workout cards |
| `src/lib/selection.ts` | Rules for choosing each day's workout |
| `src/lib/scoring.ts`, `goals.ts`, `results.ts` | Streaks, ranks, weekly goal, finishing and undo |
| `src/lib/reminders.ts` | Scheduled job, emails and WhatsApp text |
| `src/server/api.ts` | Every API route |
| `src/client/` | Screens |
| `tests/` | Tests for sections 4 to 6 of the brief and the release checklist |

## Decisions the brief left open

- **Switching exercises:** every line can be switched on its own, to an easier option or to another exercise for similar work (`src/lib/library/others.ts`). The brief had only easier options; the owner asked for more. Replacements are part of the card, so the same review covers them.
- **Week start:** weeks run Sunday to Saturday. The brief said Monday; the owner changed it. `weekly_goals.monday` keeps its old name and now holds the Sunday. The database setup moves older rows once.
- **Weekly rest day:** each person can choose one day that neither breaks nor extends their streak. The first choice starts at once; later changes start on Sunday, so a missed day can't be covered afterwards (`src/lib/rest.ts`).
- **Preferences:** "no floor" and "seated only" pick from the switches already on the card, so nothing unreviewed appears.
- **Cheers** go only between teammates, for a workout finished today by someone who appears on the board and accepts cheers.
- **Look:** all colors are variables at the top of `src/app/globals.css`. Dark green carries the structure; lime marks the one thing to press or what is selected. Icons are in `src/client/Icon.tsx`. The Rubik font is fetched at build time and served from the site itself, so building needs an internet connection.
- **Pictures** are drawn from joint positions in `src/lib/library/pictures.ts`. Each saved workout remembers a fingerprint of the pictures it was saved with, and a picture that no longer matches is hidden. Run `npm run pictures` afterwards.
- **Sign-in** is built in (hashed six-digit codes, rate limits, 180-day sessions that end after 60 unused days) instead of using an outside sign-in service, so the code can be typed without leaving the page.
- **Board visibility:** "Show my nickname and scores" starts ticked. The brief had it off; the owner changed it. The server still shows someone only when the box was sent as ticked.
- **First weekly goal** counts the team's first day as one of the days remaining, because workouts done that day already count toward it.
- **Every accepted save raises the day's revision,** so an older request can't overwrite a newer one or end a rest day. Each device compares its list with the state it last agreed on (`src/client/merge.ts`): lines changed only there or only here are taken over, and the person chooses when both changed the same line.
- **Reminder times** are limited to half hours up to 23:00, the times the half-hourly job can serve. An email never goes out in the last hour of the team's day. If a clock change moves a chosen time there, it is sent up to an hour early that day and the settings say so. A run that comes after three or more silent hours raises an operator alert.
- **Closing, handing over or deleting** needs a code entered in the last 15 minutes.
- **Switching to approved content** takes down that day's unreviewed workout at once. Streaks and credit are kept.
- **Finishing after an undo on another device** asks the person to check and tap Finish again. This stops a delayed request from bringing an undone workout back.
- **An email whose outcome is unclear** is reported as failed and not sent again, so nobody gets it twice.

## Not tested yet

- Real iPhones and Android phones, WhatsApp's own browser, and the handoff to the WhatsApp app
- A screen reader
- Sending through a real email provider
- First-time users, and the two-week pilot

The [captain guide](docs/CAPTAIN-GUIDE.md) is one page you can send to captains.

## Contribute

Bug reports, wording fixes and code are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) (in Hebrew). The project is open source under the [MIT license](LICENSE).
