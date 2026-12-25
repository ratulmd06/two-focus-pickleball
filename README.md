# Two Focus

[![Test and publish](https://github.com/ratulmd06/two-focus-pickleball/actions/workflows/site.yml/badge.svg)](https://github.com/ratulmd06/two-focus-pickleball/actions/workflows/site.yml)

A phone-first pickleball practice tracker for two partners. Each person keeps private drills and works on at most two at a time. Game plans and notes about opponents are shared.

**[Try the live demo](https://ratulmd06.github.io/two-focus-pickleball/)**. There is nothing to install and no sign-up. Switch between two made-up partners to see what each one can see, or go offline and keep writing. What you enter stays in your browser.

<p align="center"><img src="docs/demo.gif" width="300" alt="Rating a drill, writing a note while offline, syncing it, then switching to the partner, who sees the shared plan but not the drill linked to it"></p>

## At a glance

|                |                                                                                       |
| -------------- | ------------------------------------------------------------------------------------- |
| **What it is** | An installable web app for two people, designed for the phone                         |
| **Front end**  | React, TypeScript, Vite (through vinext, which runs Next.js-style apps on Cloudflare) |
| **Back end**   | Cloudflare Workers and D1, a hosted SQLite                                            |
| **Offline**    | IndexedDB keeps the last synced data and a queue of changes                           |
| **Quality**    | Rule, API and browser tests, which must all pass before the demo is published         |

## What it does

![Current Focus, the practice menu, the drill list and a shared strategy](docs/screens.png)

- **Two focus drills, no more.** Each has a short cue to remember on court. Rate it Better, Same or Needs More Work and it files itself in the right list.
- **Quick notes.** One field to write down something to practice. Sort it later.
- **A drill list with a limit.** Work On Now holds four drills, so choosing one means dropping another.
- **A practice calendar** built from past ratings and notes.
- **Private reminders** to read before playing.
- **Shared strategy.** Plans by situation, marked as being tried, working or retired, with who added and who edited each one.

## How it works

```mermaid
flowchart TB
  ui["React app"] <--> local[("On the phone<br/>last synced data and a queue")]
  local <-- "one change at a time, when online" --> personal{{"Personal API<br/>your own row only"}}
  ui <-- "online only, checked every 20 seconds" --> shared{{"Shared API<br/>owner and partner only"}}
  personal <--> tracker[("tracker<br/>one row per person")]
  shared <--> team[("shared_team<br/>one row per pair")]
```

## Decisions worth a look

**Personal and shared data are separate.** Drills, ratings and reminders sit in a row that only its owner can load. Strategy sits in a row for the pair. A plan can link to a drill, but the server removes that link before the partner sees the plan. They only learn that a link exists. See [`shared-model.ts`](lib/shared-model.ts).

**Moving reminders from shared to personal.** Reminders started out shared and later became private to each person. The migration copies them to their owner and removes them from the shared row in one transaction. The removal only goes through if that exact copy succeeded, so a failure or two phones opening at once can't lose or duplicate any. See `migrateReminders` in [`team-server.ts`](lib/team-server.ts).

**Retries are safe.** Every change has an id made on the phone. The server remembers the ids it has applied, so a change sent twice counts once. The phone and the server run the same rules from [`model.ts`](lib/model.ts), so the screen can update before the server answers.

**Two saves at once don't overwrite each other.** Each row has a version number, and a save only goes through if the version hasn't moved. Otherwise the server reads the row again and reapplies the change. The trade-off is that when both people edit the same plan, the last save wins.

**Removing a partner takes effect immediately.** A write checks access again at the moment it is saved, so a request already on its way when access is removed is refused.

**Navigation redesigned after testing.** The menu became four screens of large tiles, each opening one detail view, instead of long pages of collapsible sections.

## Testing

| Layer   | What it checks                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Rules   | 19 tests on lists, limits, ratings, dates and backups                                                                          |
| API     | 7 tests that run the real handlers on SQLite: privacy, access, simultaneous saves, and the reminders migration failing halfway |
| Browser | 4 flows in a phone-sized Chromium, including writing offline and syncing, and switching partners                               |

```bash
npm test
npm run demo:build && npx playwright install chromium && npm run test:e2e
```

The demo is more than a mock-up. It bundles the same screens and the same API handlers, and replaces only the sign-in and the hosted database, using SQLite compiled to WebAssembly. See [`demo`](demo).

## Limits

- It is made for one pair: an owner and one partner.
- Shared pages need a connection. Offline writing covers personal notes and ratings.
- Offline use is tested in a browser, not yet systematically on real iPhones.
- The version we use is private and hosted on ChatGPT Sites, which handles sign-in. Hosting it anywhere else needs its own sign-in in front, because the server trusts the identity headers it receives.

## Run it yourself

The demo needs no setup:

```bash
npm install
npm run demo
```

To run the full app with a local database, you need Node 22.13 or newer. The email belongs to the built-in test user:

```bash
echo "TRACKER_OWNER_EMAIL=seedy@sites.test" > .dev.vars
npm run db:local
npm run dev
```

Then open `http://localhost:5173/signin-with-chatgpt?return_to=/`, which signs in the test user without a real account.

## Find your way around

| Folder         | Contents                                            |
| -------------- | --------------------------------------------------- |
| `app`          | The main screen and the two API routes              |
| `components`   | Calendar, reminders and shared strategy             |
| `lib`          | Rules, access, sync storage and backups, with tests |
| `drizzle`      | Database migrations                                 |
| `demo`         | The browser-only demo and its made-up data          |
| `tests`, `e2e` | API tests and browser tests                         |

## How it was made

I set the requirements, decided what is private and what is shared, planned the reminders migration, and tested and redesigned the navigation. The code was written with AI tools: the app with ChatGPT and Claude, and this public version, its demo and its browser tests with Claude. The drills and people in this repository are made up.
