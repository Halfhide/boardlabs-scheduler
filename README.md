# Board Game Scheduler

Live as **MeepleTime**: [www.meepletime.today](https://www.meepletime.today/)
(the app itself runs at [app.meepletime.today](https://app.meepletime.today/)).

A lightweight Doodle-style app for finding the best date for a board game
night. Create a poll with a range of candidate dates, share the link, and
everyone votes Yes / Maybe / No on each date. Results update in real time.

## Features

- Create a poll from a title and a date range (each day becomes a votable
  option, up to 92 days)
- Shareable link, no accounts required: voters just enter a name, which is
  remembered in the browser along with a stable anonymous voter ID, so
  renaming yourself keeps your votes and two voters with the same name
  don't clash
- Calendar view covering every month in the poll range, color-coded by your
  own votes
- Per-date comments
- Live results grid ranked by most Yes votes (ties broken by fewest No,
  then most Maybe), with the best date highlighted
- Creator tools: the browser that created a poll can rename it, add or
  remove dates, close or reopen voting, and set an optional voting
  deadline that closes the poll automatically (with a countdown shown
  to voters)
- Finalize a date: the creator picks the winning date; everyone sees a
  "We're playing on ..." banner with the attendee list, the chosen date
  is highlighted in the calendar and results, and voting closes (it can
  be un-finalized to reopen)
- Player capacity: optional min/max players; dates show "needs X more",
  "enough players" or "full", and viable dates rank first in results
- Game voting: participants suggest games (with optional links) and
  vote for favorites; the leading game is highlighted and shown in the
  finalize banner
- The homepage lists polls you created or visited in this browser, so
  links don't get lost
- Rolling 3D dice bursts instead of confetti. A lot of dice.

## Tech stack

- [React 19](https://react.dev/) + [Vite](https://vite.dev/)
- [Tailwind CSS 4](https://tailwindcss.com/)
- [Firebase Firestore](https://firebase.google.com/docs/firestore) for
  storage and real-time updates (no authentication)
- [React Router](https://reactrouter.com/), [date-fns](https://date-fns.org/),
  [nanoid](https://github.com/ai/nanoid)

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a Firebase project with a Firestore database, then copy
   `.env.example` to `.env` and fill in your Firebase web app config
   (`VITE_FIREBASE_*` variables).

3. Apply the Firestore security rules from `firebase-rules.txt` in the
   Firebase console.

4. Run the dev server:

   ```bash
   npm run dev
   ```

## Scripts

| Command           | Description                      |
| ----------------- | -------------------------------- |
| `npm run dev`     | Start the Vite dev server        |
| `npm run build`   | Production build into `dist/`    |
| `npm run preview` | Preview the production build     |
| `npm run lint`    | Run ESLint                       |

## Deployment

The app is a single-page application. `vercel.json` rewrites all routes to
`index.html` so direct poll links (`/poll/<id>`) work on Vercel. Remember to
set the `VITE_FIREBASE_*` environment variables in your Vercel project.

## Data model

One Firestore document per poll in the `polls` collection:

```
polls/<pollId>
  title: string
  createdAt: timestamp
  creatorToken: string   (identifies the creator's browser)
  closed: boolean        (voting closed by the creator)
  deadline: timestamp    (optional; voting closes automatically)
  finalizedDateId: string (optional; the chosen date, closes voting)
  minPlayers: number     (optional; player capacity lower bound)
  maxPlayers: number     (optional; player capacity upper bound)
  games: [               (optional; game suggestions)
    { id, title, url?, suggestedById, suggestedBy,
      votes: [{ voterId, voterName }] }
  ]
  dates: [
    { id, date: 'YYYY-MM-DD',
      votes: [{ id, voterId, voterName, response, timestamp }],
      comments: [{ id, voterId, voterName, text, timestamp }] }
  ]
```

`voterId` is a random ID generated once per browser and kept in
localStorage. Votes are matched by it, with a fallback to `voterName`
for votes recorded before voter IDs existed.

`creatorToken` is generated at poll creation and also stored in the
creator's localStorage (`creatorToken:<pollId>`); when they match, the
poll page shows the creator tools. This is client-side gating, not
real security (see the note in `firebase-rules.txt`).

Votes and comments are written inside Firestore transactions so concurrent
voters do not overwrite each other.

Usage stats (feature 26): the nightly cron also stores anonymous weekly
totals in `_statsWeeks/{monday}` (counts and game titles only, kept after
polls expire). The private page `/stats` shows them to the accounts listed
in the `STATS_ADMIN_EMAILS` server setting; see ROADMAP feature 26.

Note: polls are public. The Firestore rules keep a poll's title, creation
time and set of dates immutable and forbid deletion, but anyone with the
link can still add or change votes, so this is meant for friendly groups,
not adversarial environments.
