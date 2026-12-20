# Development Roadmap

The product was renamed from MeppleTime (a typo) to MeepleTime on
17 Dec 2026 (feature 29). Entries written before that keep the old
spelling.

This is the agreed development plan for Board Game Scheduler. It was
distilled from a feature review with Adam on 15 Jul 2026: 15 candidate
features were proposed, 11 accepted, 4 rejected (see bottom).

## How to use this file (instructions for Claude Code sessions)

- Read this file before starting any feature work in this repo.
- Work through phases in order. Within a phase, pick the next feature
  whose status is `not started`, unless Adam asks for something specific.
- Update the feature's status line when you start (`in progress`) and
  when you finish (`done`, with the date and commit hash).
- A feature is done when: it works end to end (verify in the browser,
  not just lint/build), `npm run lint` and `npm run build` pass, and
  the acceptance criteria below are met.
- If a feature requires Firestore rules changes, update
  `firebase-rules.txt` and tell Adam to apply it manually in the
  Firebase console. Rules are NOT deployed automatically.
- Keep the constraints in CLAUDE.md (transactions for writes, voter ID
  identity, Tailwind v4 syntax, no em-dashes anywhere).
- Ship changes as feature-branch PRs through the CI/CD loop (see
  CLAUDE.md working conventions); Adam reviews the PR and its
  Vercel preview, then merges.

## Status overview

| # | Feature              | Phase | Status      |
|---|----------------------|-------|-------------|
| 1 | Creator controls     | 1     | done        |
| 2 | Voting deadline      | 1     | done        |
| 3 | Finalize a date      | 1     | done        |
| 4 | Availability heatmap | 2     | done        |
| 5 | Doodle-style matrix  | 2     | done        |
| 6 | My polls list        | 2     | done        |
| 7 | Player capacity      | 3     | done        |
| 8 | Game voting          | 3     | done        |
| 12 | BGG game search     | 3     | done        |
| 9 | Polish + i18n        | 4     | done        |
| 10 | PWA install         | 4     | done        |
| 11a | Auth foundation    | 5     | done        |
| 11b | Identity merge     | 5     | done        |
| 11c | My polls sync      | 5     | done        |
| 11d | Poll deletion      | 5     | done        |
| 11e | Poll auto-expiry   | 5     | done        |
| 11f | Rules + App Check  | 5     | done        |
| 11g | Privacy note       | 5     | done        |
| 13 | Design system align | 6     | done        |
| 14 | Domain + landing    | 6     | done        |
| 15 | Donations           | 6     | done        |
| 17 | Bring a friend      | 6     | done        |
| 18 | Branded splash      | 6     | done        |
| 19 | SEO launch foundation | 6b  | done        |
| 20 | Bilingual landing URLs | 6b | done        |
| 21 | Performance pass    | 6b    | done        |
| 16 | Enriched my-polls   | 7     | not started |
| 22 | Availability table UX | 7   | done        |
| 23 | MeppleTime date picker | 7  | done        |
| 24 | SEO + GEO pass      | 7     | done        |
| 25 | Website analytics   | 7     | done        |
| 26 | Usage stats page    | 7     | done        |
| 27 | Landing visual pass | 7     | done        |
| 28 | Ivy, website + app  | 7     | done        |
| 29 | Rename to MeepleTime | 7    | done        |
| 30 | Finalize nudges + stats split | 7 | not started |
| 31 | SEO tech batch      | 7     | done        |
| 32 | Voter link + poll link previews | 7 | done        |
| 33 | Competitor comparison pages | 7 | done        |
| 34 | Guides: RPG sessions, regular group | 7 | done        |
| 35 | Feedback prompts + sharing | 7 | in review   |

## Phase 1: Poll lifecycle (foundations)

Order matters here: creator identity (feature 1) is the foundation for
features 2 and 3, and is designed to be migratable to real auth in
phase 5.

### 1. Creator controls

Status: done (15 Jul 2026, commit e071ec0). Implemented with `creatorToken` on the
poll document plus `closed` flag, AdminBar component (rename, add
date, close/reopen), two-step date removal in the date modal, and
extended Firestore rules. Identity is enforced client-side as
planned; the updated rules validate shape and immutability only.
Note for later features: `closed` gating exists and feature 2 can
reuse it. The updated `firebase-rules.txt` must be applied manually
before creator actions work against hardened rules.

Goal: polls have an owner who can manage them.

Scope:
- On poll creation, generate a random `creatorToken` (nanoid), store a
  hash or the token itself in the poll document, and keep the token in
  the creator's localStorage (keyed by poll ID, e.g.
  `creatorToken:<pollId>`).
- When the visitor holds the matching token, show an admin bar on the
  poll page: edit title, add a date, remove a date (only dates with no
  votes, or with a confirmation), close/reopen voting.
- All admin writes go through Firestore transactions like votes do.
- Firestore rules: title changes and dates array resizing are currently
  forbidden; relax them only for requests that carry the creator token
  in the document (rules can compare a `creatorToken` field passed in
  the update against the stored one; note this is obfuscation, not real
  security, acceptable for this app until phase 5).

Acceptance criteria:
- Creator sees admin controls on their poll; other visitors do not.
- Creator can rename the poll and add/remove dates; changes appear
  live for other viewers.
- A visitor without the token cannot perform admin actions (verify
  both in UI and by the rules rejecting a forged write).

### 2. Voting deadline

Status: done (15 Jul 2026, commit 40f2753). Optional `deadline` timestamp on the poll
document; datetime-local field on the create form; countdown banner
while open; auto-flip to the closed state via a 30-second useNow tick;
creator can set, change or remove the deadline from the AdminBar, and
reopening a manually closed poll clears a passed deadline so reopening
actually reopens. Enforcement is client-side as planned. Rules updated
for the new optional field (manual deploy needed).
Depends on: creator controls (creation form fields, admin bar).

Goal: polls can close automatically at a chosen moment.

Scope:
- Optional deadline (date + time) field on the create form; stored on
  the poll document.
- Poll page shows a countdown or "voting closes on ..." notice.
- After the deadline, vote buttons are disabled client-side and the
  poll shows a "voting closed" state. Client-side enforcement is
  enough for v1 (rules cannot reliably compare against request time
  for array rewrites without heavy restructuring; note it in code).
- Creator can change or remove the deadline from the admin bar.

Acceptance criteria:
- A poll with a past deadline shows closed state and blocks voting.
- A poll without a deadline behaves exactly as today.

### 3. Finalize a date

Status: done (15 Jul 2026). Optional `finalizedDateId` on the poll
document. The creator finalizes (or un-finalizes) from the date modal;
the AdminBar shows the finalized status with an un-finalize button and
hides the close-voting toggle while finalized. Everyone sees a green
"We're playing on ..." banner with yes/maybe attendee lists; the
chosen date gets a distinct calendar style plus legend entry and a
CHOSEN badge in results (replacing BEST). Finalizing closes voting via
the shared isClosed logic; removing the chosen date is blocked until
un-finalized. Rules updated for the new optional field. Phase 1 is
complete. (Commit 4f09571; a follow-up, 6512c96, replaced all confetti
with 3D CSS dice bursts and removed the canvas-confetti dependency.)
Depends on: creator controls.

Goal: polls conclude with a decision everyone can see.

Scope:
- Creator picks a winning date (from admin bar or a button on a
  results card). Stored as `finalizedDateId` on the poll document.
- Poll page shows a prominent banner: "We are playing on Friday,
  March 27" with the attendee list (yes + maybe voters of that date).
- Calendar highlights the chosen date distinctly; voting is closed
  (same closed state as the deadline feature).
- Creator can un-finalize (reopen) the poll.

Acceptance criteria:
- Finalizing updates all open viewers live.
- The banner lists who is coming, using the voter breakdown.

## Phase 2: Group visibility

Independent features; any order. These build on the "see who you are
playing with" direction from the voter breakdown work.

### 4. Availability heatmap

Status: done (15 Jul 2026). "My votes" / "Group availability" toggle
on the calendar (local state in Calendar.jsx). Group mode shades poll
dates across five green buckets by score (yes 1, maybe 0.5) relative
to the poll's unique voter count, shows the yes-count inside each
cell, uses red for "votes exist but nobody can attend" and the
available style for unvoted dates; the legend swaps per mode and the
finalized-date style wins in both modes. Live updates preserve the
selected mode.

Goal: see at a glance which dates work for the most people.

Scope:
- Toggle on the calendar: "my votes" (current behavior) vs "group".
- In group mode, poll dates are shaded by a score (yes = 1,
  maybe = 0.5, no = 0) relative to the number of voters; show the
  yes-count in the cell.
- Keep the existing legend, swap it appropriately per mode.

Acceptance criteria:
- Toggling modes never loses state; both modes update live.
- Empty polls render sensibly in group mode.

### 5. Doodle-style matrix

Status: done (15 Jul 2026). New VoteMatrix component between the
calendar and results: rows are participants (current user pinned
first and highlighted), columns are dates with clickable headers
that open the date modal, colored vote marks, a "Can attend" totals
row, sticky name column, chosen-date highlight, and horizontal
scrolling contained inside the card (verified: page overflow-x stays
false at 390px and with a 46-date poll). Hidden until the poll has
at least one voter.

Goal: full-group availability table like Doodle.

Scope:
- New view (tab or section on the poll page): rows = participants,
  columns = dates, cells = colored vote marks; a totals row on top.
- Current user's row highlighted and pinned first.
- Horizontally scrollable on mobile (the page must not scroll
  sideways as a whole).
- Clicking a column header opens that date's modal.

Acceptance criteria:
- Renders correctly for 10+ voters and 30+ dates without layout
  breakage on mobile widths.

### 6. My polls list

Status: done (15 Jul 2026). localStorage-backed list (utils/myPolls.js,
key `myPolls`, capped at 50 entries): entries are recorded on poll
creation and refreshed on every poll visit (title stays current after
renames, the created-by-me flag is sticky). The homepage shows a
"Your polls" card under the create form with links, "YOURS" badges,
last-opened times and per-entry removal. All storage access is
try/catch guarded. Phase 2 is complete.

Goal: people stop losing poll links.

Scope:
- Keep a list in localStorage: polls created (with creator flag) and
  polls visited, with title and last-seen timestamp.
- Homepage shows the list under the create form; entries link to the
  poll, show a small "yours" badge for created polls, and can be
  removed from the list.

Acceptance criteria:
- Visiting and creating polls populates the list; removal works;
  nothing breaks with an empty list or with localStorage disabled.

## Phase 3: Game night depth

### 7. Player capacity

Status: done (15 Jul 2026). Optional `minPlayers`/`maxPlayers` on the
poll document (create form and AdminBar, validated 1-99 with max >=
min, clearable). getCapacityStatus derives "Needs N more players" /
"Enough players" / "Full" from yes counts; badges show on results
cards and in the date modal header, updating live. getBestDates ranks
viable dates (yes >= min) first. Rules updated for the new optional
int fields (manual deploy needed). Polls without capacity behave
exactly as before.
Depends on: creator controls (settings live in the admin surface).

Goal: reflect that board games have player counts.

Scope:
- Creator sets optional min/max players on the poll (create form +
  admin bar).
- Date cards and results show state: "needs X more", "enough players",
  "full" (based on yes votes; maybe counts toward "possible").
- Results ranking prefers viable dates (yes-count >= min) before the
  existing sort.

Acceptance criteria:
- States update live as votes come in; polls without capacity set
  behave exactly as today.

### 8. Game voting

Status: done (15 Jul 2026). Optional `games` array on the poll
document (capped at 30, validated in rules; manual deploy needed).
New GameVoting section ("What shall we play?") between the matrix
and results: named participants suggest games (title up to 80 chars,
optional http(s) link) and toggle one vote per game by voter ID; the
suggester auto-votes their own suggestion; duplicates are rejected
case-insensitively. The list sorts by votes with a LEADING badge,
shows voter names, and the creator can remove suggestions (two-step
confirm). Game actions lock when the poll is closed. The finalize
banner shows the leading game with its vote count. The leading game
lives in the GameVoting card and finalize banner rather than on each
results card (kept the cards compact). Legacy polls without a games
field work unchanged.
Depends on: creator controls recommended first (creator may want to
curate suggestions).

Goal: decide what to play, not only when.

Scope:
- Second section on the poll page: game suggestions. Any named
  participant can suggest a game (title, optional BoardGameGeek URL)
  and vote for game suggestions (one vote per game per voter, by
  voter ID).
- Stored on the poll document as a `games` array; writes in
  transactions; Firestore rules extended for the new field.
- Results show the leading game next to the winning date; finalize
  banner (feature 3) includes the chosen game if one exists.

Acceptance criteria:
- Suggesting, voting, and unvoting work live for multiple users;
  legacy polls without a games field keep working.

### 12. BoardGameGeek game search (added 15 Jul 2026 on Adam's request)

Status: done (16 Jul 2026, commit f5d413a; completed 23 Jul 2026
after BGG approved Adam's application: token configured, live API
verified in the browser, official "Powered by BGG" logo added to the
game voting card linking back to boardgamegeek.com as their terms
require). Implemented end to end:
`api/bgg-search.js` (the repo's first serverless function) proxies BGG
XML API2 search and returns trimmed JSON; the same handler is mounted
on the Vite dev server by vite.config.js, so `npm run dev` serves it
too. GameSearchInput adds debounced (300ms, min 2 chars) autocomplete
to the game suggestion form: keyboard and mouse selection fill title
plus BGG link, Escape dismisses, plain Enter still submits free text,
and any BGG failure fails silent. Editing the title after picking a
suggestion clears the auto-filled link so it cannot point at the
wrong game.
IMPORTANT: since July 2025 BGG requires a registered application and
a Bearer token (the roadmap's "needs no API key" assumption is
outdated, see https://boardgamegeek.com/using_the_xml_api). Until
Adam registers at https://boardgamegeek.com/applications (approval
can take a week or more) and sets BGG_API_TOKEN in Vercel env and in
.env locally, BGG answers 401 and the UI falls back to plain
free-text entry, which was verified to work. The dropdown UI was
verified in the browser against a temporary canned-data mock; the
proxy's parsing, ranking, 202-retry and error paths were verified
with mocked BGG responses. Live BGG responses remain unverified
until a token exists. Public-facing apps must also show the
"Powered by BGG" logo per their terms; revisit once the token works.

Depends on: game voting (feature 8, done).

Goal: when suggesting a game, typing its name shows live suggestions
from the BoardGameGeek database; picking one fills the title and the
BGG link automatically.

Scope:
- Autocomplete on the GameVoting title input: debounce keystrokes
  (~300ms, min 2-3 chars), query BGG, show a dropdown of matches
  (name + year to disambiguate editions), keyboard and click
  selection, and a way to dismiss and keep free text (typing a game
  BGG does not know must keep working).
- On selection, fill the title and set the link to
  https://boardgamegeek.com/boardgame/<id>.
- BGG XML API2 (https://boardgamegeek.com/xmlapi2/search?query=...&
  type=boardgame) needs no API key BUT sends no CORS headers, so the
  browser cannot call it directly. Add a Vercel serverless function
  (api/bgg-search.js) that proxies the query, parses the XML and
  returns trimmed JSON ({id, name, year}[]). This is the repo's
  first backend code; note that `npm run dev` alone will not serve
  it (use `vercel dev`, or a small Vite dev proxy fallback).
- Be polite to BGG: cancel stale requests, cap results (~10), and
  handle their 202 "try again" responses and rate limiting
  gracefully (fail silent to free-text entry, never block the form).
- Optional nice-to-have if cheap: fetch min/max players for the
  selected game (xmlapi2/thing) and hint the creator about the
  capacity setting (feature 7).

Acceptance criteria:
- Typing shows relevant BGG suggestions; selecting one fills title
  and link; free-text suggestions still work when BGG is down or has
  no match; the deployed app works on Vercel (proxy function included
  in the deployment).

## Phase 4: Reach

### 9. Polish + i18n

Status: done (16 Jul 2026, commit b153d1f). Dependency-free i18n in
src/i18n/:
translations.js (all UI strings for en and pl, {param} interpolation,
plural forms with proper Polish rules), LanguageProvider + context +
useTranslation hook exposing t(), lang, setLang and the matching
date-fns locale. EN/PL toggle in the header; persisted under the
localStorage key `language`; default from navigator.language. All
date formatting goes through date-fns with the active locale, format
patterns live in the dictionary (Polish gets "d MMMM yyyy" style and
24h times), and the calendar starts weeks per locale (Monday in
Polish, Sunday in English) with translated weekday letters. Errors
thrown by pollHelpers now carry a `code` translation key (message
stays English for the console) and translateError() renders them;
getCapacityStatus returns {key, needed} instead of an English label;
usePoll returns error keys. Verified in the browser in both
languages: create form, poll page, calendar (week start + month
names), matrix, game voting, results, date modal, voting flow,
AdminBar, capacity plurals, relative times, toggle persistence
across reload.

Goal: full UI in Polish and English.

Scope:
- Lightweight i18n (a small dictionary module + context hook is fine;
  avoid heavy dependencies unless clearly better).
- Language toggle in the header; persisted in localStorage; default
  from browser language.
- Translate all UI strings including date formatting (date-fns has a
  `pl` locale).

Acceptance criteria:
- No hardcoded English strings left in components; dates render in
  the active locale; toggle persists across reloads.

### 10. PWA install

Status: done (16 Jul 2026, commit b472f70). vite-plugin-pwa
(generateSW, autoUpdate)
with a full manifest: name, standalone display, theme color #2563eb,
and generated dice icons (192/512 any + 512 maskable + 180 Apple
touch icon; produced by a dependency-free Node PNG script, blue die
with white pips). The precached app shell is served for all
navigations (navigateFallback to index.html, /api/ excluded so BGG
search fails cleanly), poll data stays live from Firestore. A
translated OfflineBanner (navigator.onLine + online/offline events)
shows a clear notice when the connection drops. Verified against the
production build (vite preview): SW activated, manifest correct,
shell + deep poll links load with the server killed, banner appears
and clears in both languages, live data still flows through the SW.
Installability criteria checked programmatically (SW + valid
manifest with required icons); a full Lighthouse run was not
performed. Housekeeping in the same change: `npm audit fix` cleared
all 11 reported vulnerabilities (firebase 12.11, react-router-dom
7.18.1, vite 7.3.6; semver-compatible bumps only).

Goal: installable app that feels native on phones.

Scope:
- Web manifest (name, icons, theme color) and a service worker with
  an offline app shell (vite-plugin-pwa is the standard choice).
- Poll data is live from Firestore, so offline mode only needs a
  graceful "you are offline" state, not offline voting.

Acceptance criteria:
- Lighthouse recognizes the app as installable; installed app opens
  to the homepage; offline visit shows the shell with a clear
  offline notice.

## Phase 5: Accounts + public launch

Planned with Adam on 23 Jul 2026. Goal: the app is safe and complete
enough to share publicly. Decisions made: sign-in methods are Google
plus email magic link (no passwords, ever); sign-in stays fully
optional for everyone (voting and creating keep working signed out);
account features include cross-device "my polls", owner poll
deletion, and poll auto-expiry; the full hardening package ships in
the same phase (rules rewrite, Firebase App Check, privacy note in
PL and EN).

Known ceiling, accepted: because anonymous voting stays allowed,
Firestore rules can only enforce true per-vote ownership for
signed-in users. Anti-abuse for anonymous traffic rests on App
Check, shape validation, and size caps. Poll deletion requires
being signed in as the owner (a browser token is too weak to
authorize permanent deletion; anonymous creators sign in first and
ownership is claimed automatically).

Work through the sub-features in order; each follows the usual
rules (status updates, browser verification, lint/build green).

### 11a. Auth foundation

Status: done (26 Jul 2026, commit 7d575ad). Implemented: `auth`
exported from firebase.js, AuthProvider (src/auth/) with
onAuthStateChanged user state, Google popup sign-in, magic link
send/complete including the cross-device email re-prompt and URL
param cleanup, and an AccountMenu in the header (sign-in modal with
Google + email link, avatar menu with name/email and sign-out),
fully translated EN/PL. Signed-out app is byte-for-byte unchanged.
Verified end to end in the browser with Adam: Google popup sign-in
(avatar + account menu, session survives reload, sign-out works)
and a real magic-link sign-in from the email (same Firebase account
as the Google sign-in, auth state propagated across tabs). Error
paths verified too: disabled-provider errors show a friendly
banner, an invalid/spent link shows the link-invalid error, the
cross-device confirm-email modal auto-opens on a link URL and
dismissing it strips the link params.
Known quirk, accepted: Firebase sign-in emails land in spam (the
default noreply@<project>.firebaseapp.com sender). The link-sent
confirmation warns about this in bold in both languages; the real
deliverability fix is a post-launch follow-up (see note above the
phase acceptance criteria).
The Gmail MCP connector cannot see the spam folder, useful to know
when debugging this in future sessions.

Firebase Auth with Google and email-link providers. Header UI:
sign-in button, account menu with avatar/name and sign-out. Magic
link flow: enter email, click the link from the inbox, signed in
(handle the return URL and the cross-device email re-prompt). An
AuthContext exposes the current user app-wide. Signed-out behavior
is byte-for-byte today's app.
MANUAL (Adam, Firebase console): enable Google and Email link
(passwordless) sign-in providers; confirm the Vercel domain is in
Auth's authorized domains.

### 11b. Identity merge and ownership claim

Status: done (26 Jul 2026, commit f655689). Implemented: votes,
comments, game suggestions and game votes carry the signed-in
user's `uid` (kept alongside voterId/voterName; a signed-out
re-vote preserves a claimed uid). claimPollIdentity() runs on every
signed-in poll visit inside a transaction: it stamps the uid onto
this browser's anonymous activity and attaches ownerUid when the
browser holds the creator token and the poll is unowned; it writes
nothing when there is nothing to claim and never breaks the page.
Identity matching (isVoteByVoter/findUserVote) is uid-aware with
uid comparison decisive when both sides have one; participant
dedupe in the calendar and matrix keys by uid first so one person
on two devices counts once. Creator access and all creator actions
(runCreatorUpdate) authorize by ownerUid OR legacy token; polls
created signed-in get ownerUid at creation. Firestore rules updated
and applied by Adam: ownerUid allowed on create only as the
requester's own uid, set-once on update, immutable afterwards.
Verified in the browser end to end: anonymous vote claimed on
signed-in visit (other voters untouched), signed-in creation owns
immediately, REST-created anonymous poll claimed on visit, and with
the browser token deleted the creator tools still appear and a
rename persists (uid-only authorization through the new rules).
Test polls created for this: utY99RDlyn and 8BJoLEAHEA (both
labeled, safe to ignore, deletable once 11d ships).

Signed-in users act under their UID: new votes/comments/games carry
it. On visiting a poll while signed in, votes matching the local
anonymous voterId are claimed (transaction) by the UID, and if the
browser holds the poll's creatorToken, an ownerUid is attached to
the poll (one-time claim). Creator tools then key off ownerUid when
signed in, token as the legacy fallback.

### 11c. My polls synced to account

Status: done (26 Jul 2026, commit ae56655). Implemented: cloud copy
of the my-polls list in users/{uid} (utils/userPolls.js), entries in
a `polls` map keyed by poll ID so per-entry setDoc merges are safe
across devices; createdByMe is only ever written as true so the
flag stays sticky under merge semantics. Poll visits (throttled to
real changes, not every vote snapshot) and creations upsert the
account list; the homepage shows the union of local and cloud
(newest lastSeen wins the title), shows a "synced to your account"
hint, uploads local-only history once per account per mount
(syncLocalPollsUp, also trims past the 50-entry cap oldest-first),
and removal deletes from both lists. Signed-out behavior unchanged
(local list only). firebase-rules.txt gained a users/{userId} block
(owner-only read/create/update, polls map only, no delete), applied
by Adam. Verified in the browser: anonymous REST read of a user doc
gets PERMISSION_DENIED; with the local list cleared the homepage
restored all entries from the cloud with correct YOURS badges;
removing an entry stayed gone after reload (cloud deletion
confirmed); local backup restored afterwards.

Per-user poll list in Firestore (users/{uid} document), merged with
the localStorage list; the homepage shows the union and syncs new
visits/creations for signed-in users. Rules: only the owner reads
and writes their user document.

### 11d. Poll deletion by owner

Status: done (27 Jul 2026, commit ae56655). Implemented: deletePoll()
(plain deleteDoc; authorization lives in the rules), a danger zone
in the AdminBar with a two-step confirm delete button shown only to
the signed-in owner (other creators see "requires signing in as its
owner"), deletion navigates home and scrubs the poll from the local
and cloud my-polls lists, and a poll page hitting errPollNotFound
now drops the dead entry from both lists so dangling links self
clean. Rules: allow delete only when request.auth.uid equals the
poll's ownerUid (unclaimed anonymous polls stay undeletable);
applied by Adam. CLAUDE.md's "polls cannot be deleted" gotcha
updated. Verified in the browser: anonymous REST delete gets
PERMISSION_DENIED; two-step UI delete removed the poll from
Firestore (confirmed NOT_FOUND) and from the homepage list; a
fabricated dead list entry self-cleaned on visit. Cleanup done with
the new feature: test polls 8BJoLEAHEA, utY99RDlyn and the legacy
jH4ll0Viah ("Deadline test", auto-claimed on visit thanks to 11b)
all deleted; only the unclaimable RjwDCzmNa8 remains.

Signed-in owners can delete their poll (two-step confirm in the
AdminBar). Rules allow delete only when request.auth.uid matches
the poll's ownerUid. The my-polls lists handle dangling entries
gracefully.

### 11e. Poll auto-expiry

Status: done (28 Jul 2026, commits d091138 + 9f2e533). api/expire-polls.js
(Firebase Admin SDK, FIREBASE_SERVICE_ACCOUNT + CRON_SECRET Vercel
env vars set by Adam) deletes polls whose latest offered date is
older than EXPIRY_MONTHS (default 12, env-overridable); polls with
unreadable dates are skipped, batches capped at Firestore's 500.
vercel.json runs it daily at 03:14 UTC; Vercel sends the bearer
secret automatically, everything else gets 401 (verified). Verified
live end to end: a planted expired bait poll was deleted by a
manually triggered run (scanned 41, deleted exactly 1), real polls
untouched. Debugging note for posterity: a regenerated CRON_SECRET
was saved with trailing whitespace, which makes every Vercel BUILD
fail ("environment variable contains leading or trailing
whitespace"), silently pinning production to the old deploy; the
fix is a clean value plus redeploy. Deleted-poll list entries
self-clean via the 11d dangling-entry cleanup.

A Vercel cron (vercel.json) hits a serverless function using the
Firebase Admin SDK to delete polls whose latest date is more than
12 months in the past (window adjustable). Admin SDK bypasses
rules, so the function must verify a shared secret (CRON_SECRET)
sent by Vercel cron.
MANUAL (Adam): generate a Firebase service-account key and set it
plus CRON_SECRET in Vercel env vars.

### 11f. Hardening: rules + App Check

Status: done (27 Aug 2026). App Check ENFORCEMENT is ON for Cloud
Firestore. Full rollout completed with Adam: classic reCAPTCHA v3
key created (attached to the board-game-scheduler-81820 GCP
project; the project picker is now a normal part of key creation),
secret registered in Firebase App Check, VITE_RECAPTCHA_SITE_KEY
set in Vercel Production (marked Config/public, correctly so) and
local .env, redeployed. Verified BEFORE enforcing: real App Check
JWT minted (right aud, 1h TTL, auto-refresh), create/vote/delete
all green in the live app. Verified AFTER enforcing: tokenless
REST read now gets 403 PERMISSION_DENIED (previously 200/404),
while the live app still works end to end (test poll 8V5b3HWqXw
created, voted, owner-deleted under enforcement; the earlier
pre-enforcement test poll 4rAoKJ7wGz likewise cleaned up,
NOT_FOUND confirmed). Authentication API is in Monitoring mode
only, deliberately not enforced. Note: since REST reads are now
blocked by App Check, future sessions cannot use anonymous REST
probes to inspect polls; verify through the app or Admin SDK.
No code changes in this final rollout, so no commit was needed
(the .env change is local and gitignored).

History. Done earlier (29 Jul 2026), committed and pushed:
- Part 1 (commit 1c7a514): Firestore rules rewritten and APPLIED by
  Adam in the console. Owned polls (ownerUid present) are protected
  server-side (management, dates-list resize, game removal need the
  owner account); non-owners may only vote/comment (date count
  preserved), add <=1 game per write, or claim votes; deletion
  owner-only; identity immutable; ownerUid set-once; shapes/caps
  validated; create tightened; users/{uid} owner-only + map cap.
  Optional-field checks are presence-guarded so the pre-closed/
  pre-creatorToken legacy poll (RjwDCzmNa8) stays votable. Client
  (PollView, pollHelpers) mirrors the rules. VERIFIED: 16/16
  forged-vs-legit write cases pass against the live rules; owner
  rename works through the app.
- Part 2 (commit 1ba6134): App Check client wired in src/firebase.js
  (reCAPTCHA v3), DORMANT until VITE_RECAPTCHA_SITE_KEY is set, so
  current prod is unchanged. Debug token enabled in dev.

Decision history: on 29 Jul 2026 Adam doubted App Check was needed
and skipping enforcement (dormant wiring, budget alert, revisit on
abuse) was recommended; on 11 Aug 2026 Adam explicitly chose the
FULL rollout instead. Stage 1 below was explained to him click by
click on 11 Aug (classic key at google.com/recaptcha/admin/create,
score-based v3, the five domains, and a warning about the Google
Cloud Enterprise detour) but as of 18 Aug he has NOT yet reported
creating the key. Resume by asking whether the key exists, then
continue with the numbered steps. The secret key must never be
pasted into chat (Adam pastes it straight into the Firebase
console); the site key is public and fine to share.

Reference: reCAPTCHA v3 site key (public)
6LcVIZstAAAAALS9QqARyZ0SxVUhCIojMukw2-s9; the secret lives only in
the Firebase App Check console. Ops gotchas kept for posterity: the
PWA service worker serves the old bundle for one load after each
deploy (the update lands on the next reload); Vercel env values
must have no leading/trailing whitespace or every build fails.

### 11g. Privacy note

Status: done (27 Aug 2026, NOT yet committed; Adam commits/pushes
when ready and the push auto-deploys both Vercel projects).
Implemented: /privacy route (PrivacyPage.jsx on the shared card
style), fully translated EN/PL via the i18n dictionary, covering
what is stored (incl. optional account email and Google profile),
where (Google Firebase / Google Cloud, EU visitors included, plus
the reCAPTCHA v3 / App Check mention with the Google-required
"protected by reCAPTCHA" attribution links), how long (12-month
auto-expiry, constant mirrors api/expire-polls.js default), and
removal (owner deletion in the app; everything else by email). The
app gained its first global footer (MeppleTime + privacy link,
rendered on all routes; feature 15's donation link rides along
here later). Landing footer TODO slot filled with a bilingual
Prywatnosc/Privacy link to app.meppletime.today/privacy. Contact
email used: adam.jastrzebski@codelabs.pl (swap in PrivacyPage.jsx
if Adam prefers another address). Verified in the browser in both
languages (dev server, /privacy deep link, footer on the homepage,
landing link and its EN/PL toggle); vercel.json's SPA rewrite
already covers /privacy; lint and build green.

A short /privacy page in Polish and English: what is stored (poll
titles, dates, first names or nicks, votes, comments, optional
account email), where (Google Firebase, EU visitors included), how
long (auto-expiry window), and how to get data removed (contact
Adam; owners can delete their polls). Footer link on both pages.

Email deliverability follow-up: DONE (27 Aug 2026). Firebase Auth
now sends from noreply@meppletime.today: domain customized in
Authentication -> Templates, four DNS records added in Vercel
(apex SPF TXT v=spf1 include:_spf.firebasemail.com ~all, apex
firebase=... verification TXT, firebase1/2._domainkey DKIM CNAMEs
to firebasemail.com; adding them intentionally disables wildcard
matching for the _domainkey branch, which is harmless), Firebase
verification passed same day. Verified live by Adam: magic link
arrived IN THE INBOX (not spam) from the proper sender. The
Firebase public-facing name was also corrected from
"boardgame-scheduler" to "MeppleTime" (Project settings ->
General), which fixes the app name in the email subject and body.
The check-your-spam hint in the UI stays as a harmless safety net.

Acceptance criteria for the phase: signed-out experience unchanged;
sign-in works via Google and via magic link on desktop and phone;
identity and creator rights follow the account across devices;
owners can delete polls and deletion is rules-enforced; expired
polls disappear on schedule; App Check enforcement is on without
breaking real users; privacy page reachable in both languages.

## Phase 6: Pre-launch polish

### 13. Design system alignment (added 23 Jul 2026)

Status: blocked, waiting on Adam's visual identity work

Status update 27 Jul 2026: Adam delivered the design system as the
Claude Design project "Organic" (read directly via DesignSync:
theme.json + styles.css tokens). Pulled forward before 11e-11g on
purpose: the remaining phase 5 features are backend-only except the
privacy page, which should be born styled. Implemented: all Organic
tokens as Tailwind v4 @theme in src/index.css (ground/surface/ink,
neutral + terra + sage ramps, gold and danger semantic colors,
Caprasimo/Figtree via self-hosted @fontsource imported in main.jsx
because the Tailwind CSS pipeline does not rebase font URLs, radii
16/28px, ink-tinted shadows), full component sweep across all 17
JSX files (terra primary, sage creator tools and success, gold
maybe/warning, brick danger, pill buttons and inputs), dice burst
recolored, PWA icons regenerated (scripts/generate-icons.mjs,
terracotta die with cream pips), manifest theme #c67139 on #f5ead8,
fonts added to the SW precache (22 entries). Verified in the
browser: home, poll page, calendar both modes, matrix, game voting,
results, date modal, creator tools, EN and PL.
RESOLVED (27 Jul 2026, done, commit 780c29d): Caprasimo has NO
Polish diacritics (confirmed against both the fontsource build and
Google's hosted copy), so with Adam's approval the heading face was
swapped to Baloo 2 at weight 700, the closest Polish-capable match
to Caprasimo's chunky rounded personality. All Polish diacritics
verified present and headings render uniformly in both languages.
The Claude Design "Organic" project still names Caprasimo; if the
design system gets reused elsewhere, update it there too.

Brand addendum (27 Jul 2026, commit 722b281): Adam exported the
full brand doc to design-assets/MeppleTime Design System.html (the
Claude Design UI renders brand assets on the fly; they are not
files in the design project, hence the export). The product brand
is MeppleTime: a split calendar tile (sage left = the calendar,
terracotta right = the commitment, binder rings on top) with a
cream meeple straddling the seam, wordmark always Caprasimo with
Mepple in sage-700 and Time in terracotta-600. Implemented: the
mark as a faithful SVG port (src/components/shared/Logo.jsx, rings
auto-drop below 32px per the rules), header lockup replacing the
text title, Caprasimo reinstated for the wordmark only (pure ASCII,
so the Polish issue does not apply; UI headings stay Baloo 2),
ringless-SVG favicon, PWA icons regenerated from the real mark, app
renamed MeppleTime in index.html title/meta and the manifest.
NOTE: the brand doc also contains component specs and two full
product screens (sections 07-10) that diverge from the current app,
including features rejected on 15 Jul 2026 (time slots) and
unplanned ones (groups, nudges, auto-lock, batched voting). Not
implemented; awaiting Adam's decision on whether deeper alignment
becomes a new roadmap item.

Logotype refresh (3 Aug 2026): Adam delivered a new illustrated
logotype (design-assets/good-logotype.svg and .png): a shaded,
textured version of the split-calendar mark with the meeple, and
the wordmark set in Bogart Extrabold. scripts/generate-icons.mjs
was rewritten to derive every brand asset from that file via
headless Chrome: mark-only SVGs (the wordmark is live Bogart text
inside the SVG, which browsers cannot render, so it is stripped)
for the app header (src/assets/mepple-mark.svg via Logo.jsx), the
favicon (public/favicon.svg) and the landing page
(landing/assets/mepple-mark.svg, used in nav, hero and footer),
plus regenerated PWA icons (192/512 transparent, maskable 512 and
apple-touch 180 on cream). Wordmarks in the app and landing remain
Caprasimo live text: Bogart is a commercial font and is not
licensed for embedding. DECIDED (27 Aug 2026): Caprasimo stays
permanently (it is on Google Fonts under the SIL Open Font
License, free for commercial use and embedding); Bogart will not
be licensed. This is closed, not an open decision.
The old flat-geometry mark is fully retired. Verified in headless
Chrome (app header at desktop and 390px, landing hero/nav/footer,
favicon served); lint and build green.

### 14. Domain move + landing page (added 28 Jul 2026)

Status: done (29 Jul 2026, commit a21baf8; SPA-routing hotfix
c393387 discovered and shipped during this feature). Live layout:
www.meppletime.today serves the bilingual landing (its own Vercel
project, root directory landing/, framework Other, no build);
meppletime.today 308-redirects to www (www ended up primary, fine);
app.meppletime.today serves the app, deep links verified 200. The
landing is a self-contained landing/index.html on the Organic
tokens: EN/PL auto-detect plus toggle, brand hero, three steps,
washed real screenshots (scripts/capture-landing-shots.mjs staged
a demo poll, captured cards headlessly via puppeteer-core and the
demo poll was deleted), chips, sage brand band, footer with TODO
slots for 11g privacy and 15 donations. Verified live on desktop
and mobile in both languages.

Adam is buying meppletime.today. Target architecture: the apex (and
www) serve a small static landing page presenting MeppleTime as a
product; the app itself moves to app.meppletime.today as-is (own
Vercel project, poll links become app.meppletime.today/poll/...).
The landing is a separate tiny Vercel project built from the brand
doc (design-assets/) and the Organic landing template: product
pitch, screenshots, a big CTA into the app, marketing lockup rules
per the brand doc (sage-only lockup on marketing bands).
Sequencing: do this BEFORE 11f (App Check registers domains with
reCAPTCHA) and before 11g (the privacy page should name the real
domain). Recommended order: 11e -> 14 -> 11f -> 11g -> 15.
MANUAL (Adam): buy the domain (Vercel Domains is the zero-config
option; Porkbun or Cloudflare are the cheap ones, DNS-only mode on
Cloudflare); then in Vercel assign meppletime.today + www to the
landing project and app.meppletime.today to the app project; add
app.meppletime.today to Firebase Auth authorized domains. The old
boardlabs-scheduler.vercel.app URL keeps working for old links.

### 15. Optional donations (added 28 Jul 2026)

Status: done (27 Aug 2026, NOT yet committed; ships with 11g in one
push). PLATFORM CHANGE the same day: Adam dropped Ko-fi and chose
Buy Me a Coffee for the English side, so the pair is
https://buymeacoffee.com/halfhide (EN) and
https://buycoffee.to/halfhide (PL). On Adam's request the links are
visually distinct branded buttons, not text links, using each
platform's official identity, self-hosted in the repo (works
offline, no third-party requests): EN = Buy Me a Coffee's official
yellow button (cdn.buymeacoffee.com/buttons/v2/default-yellow.png,
saved as src/assets/bmc-button.png and landing/assets/); PL =
buycoffee.to's official white wordmark (their /img/brand/bc-logo.svg,
saved as buycoffee-logo.svg in the same places) on a black pill,
matching their own presentation. App: DonateButton.jsx renders the
right button from the i18n lang, URL still carried by the
dictionary's per-language donateUrl; footer is now button above a
"MeppleTime · Privacy" line. Landing: support section between FAQ
and the brand band plus a footer button, both buttons present in
markup and toggled per language via html[lang] CSS (.don-en /
.don-pl). Verified in the browser in both languages on both
surfaces, all images loading locally; lint and build green.
History note: Ko-fi was implemented first but its CDN refuses
hotlinked embeds (and this network cannot fetch it for
self-hosting), which Adam resolved by switching platforms.
Refinement (27 Aug 2026, on Adam's feedback): BOTH buttons now
show in BOTH languages (a Polish speaker may still prefer BMC and
vice versa), each prefixed with an emoji marker (earth for Buy Me
a Coffee = international, Polish flag for buycoffee.to = BLIK);
the buycoffee pill background changed from flat black (looked bad
on the cream theme) to the platform's signature green-to-magenta
brand gradient (#009052 -> #b43899; no other official logo color
variants exist, only the white wordmark); and the landing #support
section got the same 88px/56px top margin as the other sections
(it previously sat cramped under the FAQ). donateUrl left the i18n
dictionary; URLs live in DonateButton.jsx and the landing markup.
Final placement (same day, Adam's call): the support section moved
ABOVE the FAQ, so the landing order is hero -> three steps ->
features -> feature grid -> support -> FAQ -> brand band -> footer.

Monetization stays donation-only and fully optional: no payments in
the app itself, just links out to donation platforms, so no payment
processing or consumer-law burden lands on the app. Pragmatic combo
agreed with Adam: Ko-fi for the English UI, buycoffee.to for the
Polish UI (BLIK matters for Polish donors); the i18n dictionary
carries the per-language URL. Placement: a small "Support
MeppleTime" link in the app footer (the footer arrives with 11g's
privacy link; this rides along) and a support section on the
landing page (feature 14). Ships last, right before launch.
MANUAL (Adam): create the Ko-fi account and the buycoffee.to
account, then provide both links.

### 17. Bring a friend (added 10 Aug 2026 on Adam's request)

Status: done (10 Aug 2026). Votes carry an optional `guests` int
(0..MAX_GUESTS, capped at 9): a voter can bring along extra players
who count toward the player count without being named. Implemented:
addVote accepts a guests param (re-votes keep the count, a 'no'
clears it, omitted when 0 so legacy votes are untouched);
voteWeight() (1 + guests) drives getVoteSummary, getBestDates and
getCapacityStatus, so heatmap shading and counts, matrix totals,
results ranking and capacity badges all speak player counts now. UI:
a quiet "Bringing extra players?" minus/plus stepper in the date
modal (visible only for your own yes/maybe vote while voting is
open; no dice, no banner), "+N" suffixes on names in the voter
breakdown, matrix cells (✓+2), results cards and the finalize
banner, and "(+N)" on the you-voted chip. EN/PL strings added. NO
Firestore rules change needed: rules cannot inspect per-vote fields
(documented ceiling), so the existing shape validation already
admits the new field. Verified in the browser end to end on a
staged poll: voting yes then stepping to +2 showed 3 Yes in the
modal, 3(checkmark) in the heatmap cell and matrix totals, "Adam T
+2" in breakdown/matrix/results, and "Coming (3): Adam T +2" on the
finalize banner; test poll expired via the cron path afterwards.

Goal: reflect that people sometimes bring a spouse or friend; only
the player count matters, not who the guest is.

### 18. Branded splash screen (added 18 Aug 2026 on Adam's request)

Status: done (18 Aug 2026; extended same day on Adam's request:
display floor doubled to ~1.4s and the MeppleTime wordmark added
below the mark, Caprasimo with sage/terra split, system-font
fallback on cold first visits until the bundle's font loads). A
static splash lives directly in index.html (cream #f5ead8
full-viewport overlay, the illustrated mark at min(38vw, 170px)
with a gentle scale pulse, disabled under prefers-reduced-motion):
it paints with the app shell before React boots, which is exactly
the blank gap on mobile/PWA cold starts. main.jsx fades it out
after first paint once the floor has passed; the node is removed
after the transition. The mark is
referenced as /favicon.svg (already SW-precached), so installed
PWAs show it instantly; on a slow first-ever visit the cream paints
first and the mark pops in when loaded (accepted tradeoff to keep
the HTML shell lean). Android's native PWA splash already matched
(manifest background_color cream + icon). Verified in the browser
at 390px and desktop: splash shows, crossfades into the app, and
the DOM node is gone afterwards; lint and build green.

## Phase 6b: Pre-launch SEO (added 27 Aug 2026)

Source of truth for the reasoning: `SEO-AUDIT.md` (full audit of
27 Aug 2026, finding codes C1-C4, H1-H4, M1-M5, L1-L4 referenced
below). Adam approved the three features and their order as
proposed: 19 -> 20 -> 21 -> public launch. Public launch waits for
this phase.

### 19. SEO launch foundation

Status: done (27 Aug 2026, commit a6f8412). Live production
verification passed all acceptance criteria: X-Robots-Tag noindex
present on the app root and poll routes, ABSENT on /privacy;
app robots.txt serves as text/plain; landing robots.txt +
sitemap.xml live (application/xml); og-card.png 200 on both
hosts; canonical, OG tags and both JSON-LD blocks in the live
landing HTML. Implementation details: landing robots.txt +
sitemap.xml (static files in landing/); app public/robots.txt
(served before the SPA rewrite, crawl allowed so the noindex
headers are visible); vercel.json X-Robots-Tag noindex headers on
every app path EXCEPT /privacy; new branded 1200x630 share card
(scripts/generate-og-image.mjs -> landing/assets/og-card.png,
copied to app public/og-card.png); full OG + Twitter tags on the
landing (localized-alternate og:locale) and a generic card on the
app shell so shared poll links preview; JSON-LD WebApplication +
FAQPage on the landing (parse-validated); keyword-targeted titles
and descriptions in EN and PL, em-dashes removed from live
strings; landing self-canonical, and a CanonicalTag component in
the app (root -> landing, /privacy -> self, poll routes none,
verified in the browser). Lint + build green. AFTER the push:
verify X-Robots-Tag on app routes (must be absent on /privacy),
robots/sitemap live on both hosts, and a messenger link preview.

The crawler-facing blockers, in one feature (audit findings C2, C3,
C4, H1, H2, M4):
- robots.txt + sitemap.xml on the landing; a real static
  robots.txt in the app's public/ so the SPA rewrite stops serving
  HTML for it (C2).
- Open Graph + Twitter Card tags with a branded share image on the
  landing, and a generic branded card on the app shell so shared
  poll links preview properly (C3). Note: this deliberately
  un-rejects only the OG-tags slice of the "richer share options"
  rejection of 15 Jul 2026; QR codes and share buttons stay
  rejected. Per-poll dynamic previews are NOT in scope (phase 7
  candidate).
- noindex the app (robots meta + X-Robots-Tag), keep /privacy
  indexable, canonical app root -> landing (C4).
- JSON-LD on the landing: FAQPage from the existing FAQ,
  WebApplication, Organization with logo (H1).
- Keyword-targeted title + meta description, no em-dashes, under
  ~60/155 chars (H2); self-canonicals (M4).

Acceptance criteria: robots.txt and sitemap.xml return valid
content on both hosts; a landing link pasted into a messenger
shows a branded card; Google's Rich Results test recognizes the
FAQPage; the app root is noindexed and canonicalized while
/privacy stays indexable.

### 20. Bilingual landing URLs

Status: done (27 Aug 2026, commit 61cda34; live-verified: static
Polish HTML at /pl/, 3 hreflang links on both pages, PL title,
2 sitemap URLs). Architecture:
landing/index.html stays the single source of truth (EN markup +
the STRINGS dictionary); scripts/generate-pl-landing.mjs loads it
in headless Chrome, applies setLang('pl'), localizes the head
(canonical /pl/, og:url and locales, PL OG/Twitter copy, PL
JSON-LD WebApplication + FAQPage) and writes the fully static
landing/pl/index.html, which is COMMITTED (the landing project
has no build step). IMPORTANT for future sessions: after ANY
landing copy change, re-run node scripts/generate-pl-landing.mjs
or the Polish page goes stale. Asset paths switched to absolute
(/assets/...) so both URLs share them. hreflang links (en, pl,
x-default) on both pages; both URLs in sitemap.xml. The language
toggle now NAVIGATES between / and /pl/ and saves the choice; a
head script routes by saved choice, and only a first-visit Polish
browser on / is auto-sent to /pl/. The PL page never redirects on
browser language alone, so Googlebot (en-US) can index it.
Verified locally in the browser: static Polish via curl (no JS),
toggle both directions, saved-choice routing both directions, PL
JSON-LD parse-validated. Verify live after push.

Fixes C1, the biggest strategic gap: Polish content is invisible
to crawlers. Build a real /pl/ version of the landing with the
Polish translations baked into the HTML (title, meta, body,
localized JSON-LD), correct lang attributes, hreflang link pairs
(en, pl, x-default) on both versions, and both URLs in the
sitemap. The existing JS language toggle stays as a convenience
(switching navigates between the two URLs). The translation
dictionary already in landing/index.html is the content source.

Acceptance criteria: fetching /pl/ with JS disabled shows full
Polish content; hreflang validates; both versions self-canonical;
the language toggle navigates between URLs and preserves scroll
position sensibly; sitemap lists both.

### 21. Performance pass

Status: done (27 Aug 2026, commit 763f194). PRODUCTION Lighthouse
mobile: both / and /pl/ score 98 performance / 100 accessibility /
100 SEO with FCP 1.2s and LCP 1.5s (real network beats the local
emulation on LCP thanks to Vercel's CDN). Phase 6b complete;
MeppleTime is launch-ready. Local Lighthouse
mobile results during development: EN landing performance 100 /
accessibility 100
(was 84 / 96), FCP 1.1s (was 2.9s), LCP 1.9s (was 3.7s), CLS 0;
PL landing 98 / 100 / 100. Acceptance criteria exceeded. Done:
- Fonts self-hosted (12 woff2 subsets copied from @fontsource
  into landing/assets/fonts/, @font-face with unicode-range and
  font-display swap inlined into the page CSS, Google Fonts
  stylesheet removed, 3 critical latin faces preloaded).
  Curiosity: Caprasimo now SHIPS a latin-ext subset upstream
  (it lacked Polish diacritics in July); included, though the
  wordmark is ASCII anyway.
- Screenshots converted to WebP via headless Chrome canvas
  (scripts/convert-shots-webp.mjs, 234KB -> 88KB); all imgs got
  width/height, below-fold ones loading=lazy, the hero mark
  fetchpriority=high; mepple-mark.svg SVGO'd (-8%, it is mostly
  irreducible path data); landing apple-touch-icon added.
- Contrast (WCAG AA): primary buttons and active lang toggle
  moved from terra to terra-700 with terra-800 hover, kickers to
  terra-700, the brand band deepened to sage-700, footer text to
  neutral-700, footer wordmark raised to 24px (large-text
  threshold keeps the brand terracotta-600 legal). Verified
  visually: reads as a richer version of the same identity.
- landing/pl/index.html regenerated (remember: ALWAYS re-run
  scripts/generate-pl-landing.mjs after landing edits).
- Stretch item H4 (app code-splitting) deliberately NOT done:
  risky refactor days before launch for a surface that is
  noindexed; revisit post-launch if voters complain.
Old PNG screenshots kept on disk (unreferenced) for the capture
history; the pages load only the WebPs.

Audit findings H3, M1, M2, L1, L2 plus optional H4:
- Self-host the landing fonts (subset, font-display swap, preload
  the two critical faces) instead of render-blocking Google Fonts
  CSS; ~2s estimated LCP savings (H3).
- Optimize mepple-mark.svg with SVGO and preload it (it is the LCP
  element, 36KB used three times) (L1); add an apple-touch-icon to
  the landing (L2).
- Screenshots to WebP with width/height attributes, loading=lazy
  below the fold (M1).
- Fix the WCAG AA contrast failures (terra buttons, kickers,
  language toggle on cream) (M2).
- Stretch, only if time allows: app code-splitting and lazy
  Firebase init to cut the 7.2s mobile first paint (H4).

Acceptance criteria: landing Lighthouse mobile performance >= 95
with FCP < 1.5s and LCP < 2.5s; accessibility 100; both themes of
buttons pass AA contrast; no regression in either language.

## Copy quality pass (27 Aug 2026, evening)

A copywriter-agent audit (files in marketing-mcp/projects/meppletime/)
drove a product-wide copy pass, implemented per its brief with these
notable outcomes beyond string edits:
- Results.jsx voter dedupe bug fixed (was voterId-first, now
  uid-first like the matrix and calendar; one person on two devices
  no longer counts twice) and VoteMatrix now shows each
  participant's most recent name by vote timestamp.
- Landing /pl/ deep links always win over the stored language
  preference (the saved-en bounce was removed); only the toggle
  writes the preference.
- Cross-origin language handoff: all landing links to the app carry
  ?lang=en|pl, which the app reads once, persists, and strips.
- Localized document titles: app home, /privacy, and per-poll tab
  titles ({poll title} | MeppleTime), language-toggle safe.
- EN app copy sentence-cased and aligned with the (better) PL copy;
  "Un-finalize" family became "Undo the pick"; capacity became
  player count; landing feature H3s promoted to H2; landing title
  tags now carry the secondary phrase; EN support section names the
  maker.
- OPS NOTE: localhost dev now requires a registered App Check debug
  token (enforcement!). This session registered this Mac's Chrome
  token as "Adam MacBook localhost dev" in Firebase console ->
  App Check -> Apps -> Manage debug tokens. A fresh browser profile
  prints a new token in the console; register it the same way.

## Phase 7: Post-launch

Post-launch SEO candidates (from SEO-AUDIT.md, 27 Aug 2026): a
small content layer of EN/PL guides linking to the app (finding L4;
built in feature 24), and per-poll dynamic OG previews so each
shared poll renders its own card (still not scheduled).

### 16. Enriched my-polls list (added 29 Jul 2026)

Status: not started (post-launch; prioritize against real usage data
once the app is public)

Origin: a "dashboard as the main view" idea from Adam, evaluated
critically on 29 Jul 2026 and rejected in that form (see rejected
list). MeppleTime is link-first (most users arrive via a shared poll
link and never see the homepage), a typical user has one or two
active polls, and the homepage already carries the create form plus
the "Your polls" list. But the underlying need is real: "which of my
polls need something from me, and when am I playing next?" This
feature captures most of the dashboard's value inside the existing
list instead of a new main view.

Scope:
- Enrich the existing "Your polls" homepage list entries with poll
  status: voting open and you have not voted yet; voting closes soon
  (deadline approaching); voting closed; and, most valuable, an
  upcoming finalized game night line ("You're playing Wingspan on
  Friday"), with the leading/chosen game when one exists.
- No live per-poll reads on homepage load: store a small status
  snapshot on the list entry (localStorage and the users/{uid} cloud
  map) whenever a poll is visited, refreshed opportunistically on
  later visits. Staleness between visits is the accepted tradeoff.
- Same screen and mental model as today; no new route, no dashboard
  view. If groups or recurring nights ever become features, revisit
  a true dashboard then, seeded by this list.

Acceptance criteria:
- Entries show correct status after visiting a poll, survive reload,
  and sync across devices for signed-in users; entries without a
  snapshot render exactly as today; homepage load performs no poll
  document reads; works in EN and PL.

### 22. Availability table UX notes (added 24 Sep 2026 on Adam's request)

Status: done (28 Sep 2026). Adam chose, from three options each:
compact columns plus a scroll cue, and tap-to-cycle voting in your
own row. Day columns are 32 px (weekday, day number, month stacked),
the name column is capped at 96 px (full name on hover), so 21 days
fit on desktop without scrolling. When the table still overflows
(phones, longer polls) a right fade, a left fade after scrolling,
arrow buttons and a "+N more days" count show the hidden days.
Tapping a cell in your own row cycles yes, maybe, no (no "remove
vote", matching the date window), shown instantly and saved through
the existing addVote transaction; one write per date in flight and
only the latest answer is sent after it, so rapid taps cannot commit
out of order. Guests are kept from yes to maybe and cleared on no.
A named voter without votes gets an empty own row. Other people's
cells and the date headers open the date window; closed polls are
read-only. Verified with a 45-check headless Chrome run against the
local emulator (evidence in projects/meppletime/feature-22-2026-09-28/).

Observed on a real 21-day poll (screenshot from Adam, 24 Sep 2026).
Component: `src/components/PollView/VoteMatrix.jsx`.

- Long ranges look cut off. On desktop only 14 day columns fit; the
  remaining days sit in a horizontal scroll container
  (`overflow-x-auto`), and macOS hides scrollbars, so users do not
  know more days exist. Think of improvements, e.g. a visible
  scroll cue (fade edge, arrows, "+7 more days"), a sticky
  participant column, narrower columns, week-by-week paging, or
  wrapping into week rows. Check phone width too.
- Users try to vote by clicking the table cells. Today only the date
  header opens the details/voting view; cells are not interactive.
  Allow voting from the table: at least the current user's own row
  (e.g. click to cycle yes / maybe / no, or open the voting view for
  that date), while other participants' cells stay read-only or open
  the date details. Writes must go through the existing
  `runTransaction` helpers and vote identity rules.

### 23. MeppleTime date picker (added 12 Oct 2026 on Adam's request)

Status: done (13 Oct 2026). The browser's native date/datetime popup
could not be styled, clashed with the design language and ignored the
app language (English month names and "Clear/Today" on Polish screens,
dd/mm/yyyy in the field). Replaced in all five places (create: start,
end, deadline; creator tools: add date, deadline) by
`src/components/shared/DatePicker.jsx`, modelled on the poll calendar
(`Calendar.jsx`): surface panel, rounded-sm day cells, terra for the
selected day, terra-400 outline for today, locale week start and
`weekDays`/`monthHeaderFormat` strings, 24 h time with hour/minute
selects. Values keep the native string formats, so callers and
validation are unchanged. Extras: the poll range is tinted in the
start/end pickers, the end picker blocks days before the start, the
deadline picker blocks past days, "add date" blocks days already in
the poll; keyboard (arrows, PageUp/Down, Home/End, Enter, Escape).
Browser suites pick dates through the real UI
(`tests/security/pick-date.mjs`). Known limit: the hour/minute
dropdown lists are still the OS-native menus.

### 24. SEO + GEO pass (added 17 Nov 2026 on Adam's request)

Status: done (17 Nov 2026, commit 1f615d4, PR #15). Verified on
production the same day; Search Console verified (Domain property,
TXT in Vercel DNS) and the sitemap accepted. Adam: "this badly needs SEO
and GEO optimisation". Findings that day: no search engine returned
anything for "meppletime"; Search Console was never set up; asked for
a "Doodle alternative for board game groups" (EN and PL), AI search
answered that no tool picks the date and the game together and
recommended Doodle, Rallly, EventMoot and others. The technical base
from features 19 to 21 was fine (AI and search crawlers get 200).

Built (landing project only, no app change, no rules change):
- Six guide pages, EN and PL, plus two hub pages: how to schedule a
  board game night, a Doodle alternative for game nights (dated
  comparison with Doodle, Rallly and chat polls, every claim sourced
  to the vendor's own pages, checked 17 Nov 2026), how to choose a
  game as a group. Answer-first "In short" box, anchored headings
  with a contents list, Article + BreadcrumbList JSON-LD, hreflang
  pairs. Generated by `scripts/generate-guides.mjs` from
  `scripts/guides/content.mjs`; shared CSS is copied from the landing.
- Landing: FAQ 6 -> 10 (how to schedule, game voting, Doodle
  alternative, data stored, who makes it), guides section, footer
  links (guides, source code), localized image alts and toggle label,
  `<main>` landmark, Polish logo link now goes to /pl/ (it went to /).
  JSON-LD is now a graph: WebSite, Organization (sameAs GitHub),
  WebApplication (featureList, screenshots, isAccessibleForFree);
  `generate-pl-landing.mjs` fails if the EN JSON-LD and STRINGS drift.
- `llms.txt`, branded bilingual `404.html`, `favicon.ico`
  (`scripts/generate-favicon-ico.mjs`), sitemap with all 10 URLs,
  lastmod and hreflang alternates; `landing/vercel.json` adds trailing
  slashes and redirects /index.html and /pl/index.html.
- CI: new step fails when the generated landing files are stale.

Off-page steps for Adam (not code): Google Search Console and Bing
Webmaster Tools with the sitemap, then listings at announcement time
(AlternativeTo, BGG forum, r/boardgames, Product Hunt). Re-check the
comparison table against the vendors' pages whenever that guide is
edited; plans change.

### 25. Website analytics (added 17 Nov 2026 on Adam's request)

Status: done (17 Nov 2026, PR #16, a03907f; verified live: a real
browser visit is accepted by /_vercel/insights/view). Vercel Web Analytics on the landing
project only (landing, PL page, guides, 404); the app got none until
feature 26 (17 Dec 2026) added it there too. Goal:
see visits, top pages and referrers (ChatGPT, Perplexity, Reddit, BGG)
that Search Console cannot show. Chosen over GA4 because GA4 sets
cookies (consent banner) and contradicts the "no tracking" promise.
Facts from Vercel's docs (17 Nov 2026): free on Hobby up to 50,000
events/month, one-month reporting window, custom events Pro only;
visitors are identified by a hash of the request instead of
third-party cookies, discarded after 24 hours, not tied to a person or
IP address. Vercel does not claim GDPR compliance or that no consent
banner is needed, so our texts do not claim it either. Privacy page
(app), landing FAQ 9 and llms.txt now say the app has no analytics
and the website counts page views anonymously. Analytics must be
enabled in the meppletime-landing project BEFORE this ships, or the
script path does not exist.

### 26. Usage stats page (added 17 Nov 2026; built 17 Dec 2026 on Adam's request)

Status: done (live 17 Dec 2026, PR #20 c151989; Adam opened the page
with real data the same day). Adam: "build the stats page, turn
visit counting on, and also measure what games are most popular".
Question it answers: are people actually using the app?

- Private page app.meppletime.today/stats, loaded on demand. The
  server answers only accounts whose verified email is listed in the
  Vercel env var STATS_ADMIN_EMAILS (comma-separated; Production, and
  Preview to check it on a preview). Everyone else, signed in or not,
  gets the same "page not found", and the tab title stays plain.
- GET /api/stats (server/stats-handler.mjs): App Check proof, then the
  Firebase ID token (revocation checked), not anonymous, verified
  email on the list. Reads every poll in `polls` and `pollsV2`, the
  stored weeks and the Auth user list; returns counts only, no names,
  poll titles, comments or ids. Read-only, so previews may call it.
- What it shows: game nights with a date picked (the headline),
  polls created, people who voted (per browser or account), open
  polls; the last 12 weeks as a stacked column chart (date picked or
  not) with a readout and a table view; share of polls with 3+
  voters, game voting, a deadline, player limits, comments; average
  voters, votes, comments, game suggestions; accounts, new accounts
  this week, organizers (with an account), organizers who came back
  (polls in 2+ different weeks), guests, older unclaimed polls; the
  top 15 games by number of polls (BoardGameGeek games count as one
  whatever the typed title, and link to BGG; free-text games are
  matched by title; user-supplied links are never shown); links to
  the Vercel Analytics dashboards for app and website visits.
- History: the nightly expiry cron counts every poll in the same scan,
  before deleting expired ones, and stores the weekly totals in
  `_statsWeeks/{monday}` (UTC weeks). A stored week keeps the highest
  value ever seen, so deleted polls never lower it; the page merges
  stored and live weeks the same way. Totals come from the weeks;
  people, organizers, guests and open polls cover stored polls only.
  A failed snapshot is reported in the cron response and never blocks
  the expiry.
- Visit counting: the app now loads the same cookie-free Vercel Web
  Analytics snippet as the website (src/analytics.js), on
  app.meppletime.today only. Before sending, poll links become
  /poll/[id], query strings and fragments are dropped (email sign-in
  links carry one-time codes) and /stats is not counted; Vercel's
  script itself drops same-site referrers. Web Analytics must be
  enabled in the Vercel app project (boardlabs-scheduler) BEFORE this
  ships, or the script path does not exist. vercel.json keeps
  /_vercel/ out of the SPA rewrite: before this change that path
  answered with the app's HTML (checked 17 Dec 2026), which would load
  as a broken script. Privacy page (EN/PL),
  landing FAQ 9 and llms.txt now say both app and website count page
  views anonymously, and that weekly totals are kept.
- Firestore rules: NO change. `_statsWeeks` matches no rule, so
  clients are denied; the server uses the Admin SDK.
- Cost note: the page and the cron each read every poll. Fine at
  today's size; past roughly 20,000 polls switch the page to the
  stored weeks only.
- Tests: server/stats.test.js and src/analytics.test.js (unit), the
  cron snapshot case in server/expire-polls.test.js, and the emulator
  suite tests/security/stats-browser.mjs (access refusals, counts,
  empty, full, stale and not-found states at 1440 and 390 in EN/PL).

### 27. Landing visual pass, "AbramsX treatment" (added 17 Nov 2026 on Adam's request)

Status: done (17 Nov 2026, PR #17, e5a7027; the sprigs and vines were
later replaced by ivy in feature 28). Adam: give the website the AbramsX
treatment (the codelabs.rocks name for "2026 standards, keep the
identity, add fairy dust", 30 Oct 2026) and make it storybook, fairy
tale, full of board-game imagination: "It needs to POP!" Built on the
design system (two halves: sage = state, terracotta = the one action,
never decoration; logo untouched; Caprasimo for display), with candle
gold from the app palette as light. Landing only, plus shared parts
the guides inherit (paper background, frosted floating nav, button
sheen, star kickers). Hero: Caprasimo headline with a gold swash, the
mark floating in a candlelit portal with SVG rings, drifting game
pieces, fairy dust, a blooming sprig, popping stickers, pointer
parallax; trust chips. How it works: a board track that draws itself
with game-token numbers (step 3 terracotta = commitment). Screenshots
as collectible cards with foil sheen and 3D tilt. Bento grid with
drawn icons, a countdown and a player stack. Candlelit support card
with a tumbling die. FAQ beside a question meeple. Guides as quest
cards. The closing band is a night sky (twinkling stars, moon,
fireflies, a meeple constellation that draws itself). Motion respects
prefers-reduced-motion; without JavaScript everything is visible
(reveals only hide content under html.js). Caprasimo has no Polish
diacritics except o-acute: only the H1 uses it, other headings stay in
Baloo 2. generate-pl-landing.mjs strips the motion script's runtime
state (html.js, is-in, scrolled) before saving the Polish page.
Round 2 (Adam's review, 17 Nov 2026): calmer hero parallax; buttons
are carved wood with leaf sprigs that grow from opposite corners on
hover (no glass sheen); four dice of different sizes tumble onto the
support card; leaves and branches drawn as SVG symbols grow on the
steps, screenshot cards, wide tiles, support card corners, guide
numerals, under the FAQ meeple, as dark foliage in the night sky and
as a flowering branch above the footer; switching language regrows
the page from the toggle (cross-document view transition plus a hero
sprout, regrow flag in sessionStorage).

### 28. Ivy on the website and the app (added 1 Dec 2026 on Adam's request)

Status: done (live 1 Dec 2026, PR #18 8161604; hotfix PR #19 228f108
restored the sign-in dialog and removed the wood grain from buttons). Adam: the branches "must be much more
diverse and they need to entangle elements that they're attached to
more, like poison ivy vines ... make it into ivy", and "the same style
should be applied to the app itself, not only the website".

Ivy is generated, not hand drawn: scripts/generate-ivy.mjs draws
English ivy leaves (five and three lobed, heart shaped young leaves)
and poison ivy trefoils in the sage ramp on woody vines with tendrils,
deterministically, into SVG symbols: three corner wraps, a runner, a
ring for the hero portal, a sprout and two dark silhouettes. Outputs:
the defs block at the end of landing/index.html and
src/ivy/ivy.generated.js; CI fails when they are stale. Corner pieces
sit on an element's rounded corner and follow and cross its border;
on the landing a wrapped card sits one layer below its neighbours, so
its vine slips behind them (visible through the translucent cards).

Website: ivy replaces every sprig, vine, branch and night foliage
(hero ring, headline sprout, How it works track, screenshot cards,
bento tiles, support corners, FAQ meeple, guide cards, night
silhouettes, footer); button hover and green label leaves are ivy.

App (src/ivy/Ivy.jsx, src/index.css "Storybook layer"): paper
background, frosted header with an ivy edge below the logo, ivy corner
wraps on the create card, your polls, the poll title card, the
"playing on" banner and the privacy page (pushed slightly outward so
leaves never cover text or inputs; pointer-events none), ivy above the
footer, carved wood primary buttons with ivy growing on hover (the
header sign-in button gets the texture only: its ::after is the 44 px
tap area), and the language toggle regrows the page through a
same-document view transition. Lessons: Mepple in sage-700 vanishes in
front of same-coloured leaves, so ivy stays clear of the logo; wood
grain needs stitchTiles or wide buttons show seams. The browser suites
still hard-code September/October 2026 poll dates; they pass because
start dates may lie in the past, but update them when that changes.

### 29. Rename to MeepleTime (added 17 Dec 2026 on Adam's request)

Status: done (switched 18 Dec 2026, PR #21, 899aba2), except the old
app address redirect, due after 16 Jan 2027 (see below). Adam: "name meppletime is a mistake, i
wanted to name it meepletime ... lay out a plan how to do it without
hurting the app and current seo". Plan with the facts behind it:
projects/meppletime/rename-meepletime/PLAN.md (outside the repo).

- New domain meepletime.today: www for the website, app for the app.
- Every visible name, URL, canonical, hreflang, JSON-LD id, the
  sitemap, llms.txt, OG image, PWA name and wordmark use MeepleTime.
- The JSON-LD keeps "MeppleTime" as alternateName, the website has
  FAQ 11 on the spelling, and llms.txt names the former spelling and
  says it is not the Meepletime playtest timer.
- Internal identifiers stay on purpose, so no browser state breaks:
  - browser storage keys (`meppletime-pending-transfer`,
    `meppletime-v2-request:`)
  - the emulator project `demo-meppletime-local`
  - `MEPPLE_EMULATORS`
  - the Vercel project names
- Overlap: app.meppletime.today keeps serving existing poll links
  (src/legacyHost.js):
  - It shows a notice. Guests are told to sign in, so their polls move
    with them through the existing transfer.
  - Its start page lists the user's polls, and new polls are created
    only on the new address.
  - The server origin allowlist and analytics accept both hosts.
- The production build gate now requires app.meepletime.today among
  Firebase's authorized domains.
- Switch steps (Adam with Claude), all done and checked 18 Dec 2026:
  1. meepletime.today bought in Vercel (Vercel DNS). Landing project:
     www.meepletime.today (Production), meepletime.today 308 to www.
     App project: app.meepletime.today.
  2. Firebase authorized domains: app.meepletime.today.
  3. reCAPTCHA v3 key domains: meepletime.today (covers subdomains).
  4. Merge of PR #21.
  5. Old website hosts (www and apex meppletime.today) 308 to
     www.meepletime.today, path and query kept; all 10 pages on both
     hosts checked, one hop.
  6. Search Console: Domain property meepletime.today (TXT in Vercel
     DNS), sitemap, Change of Address confirmed.
  7. Bing: new site imported from Search Console, sitemap and the 10
     URLs submitted. Bing's new console has no Site Move tool; the
     redirects carry the move.
- Checked on production: website EN/PL and guides at 1440 and 390 px
  without console errors, failed requests or overflow; the app on the
  new host passes App Check in a real browser; the old app address
  shows the notice (returning visitors from their second load, because
  of the PWA cache).
- The old app address redirects (308, path kept) only once no poll
  created there is still open: not before 16 Jan 2027 (open polls on
  17 Dec end 31 Dec and 15 Jan; both organizers are guests). Calendar
  reminder for 18 Jan 2027. Then remove the old host from the code.
- Keep meppletime.today renewed for at least 2 to 3 years.

### 30. Finalize nudges and a split headline (added 17 Dec 2026 on Adam's request)

Status: not started (after feature 29). Finding on 17 Dec 2026: only 2
of 52 polls ever got a date picked; of the 6 polls with 3+ voters, 4
never did. Organizers likely agree in chat and never press Finalize.
Adam's decisions:

1. Make Finalize easy to find once voting ends.
2. Prompt the organizer to pick the date after the deadline (or when
   the dates have passed).
3. Do not merge the numbers. The stats page tracks two separate
   figures, "date picked" and "dates passed with votes but no date
   picked", over time, to see whether the changes work in real life.

### 31. SEO tech batch (added 18 Dec 2026 on Adam's request)

Status: done (live 18 Dec 2026, PR #23, e2d4d68). Checked on
production: IndexNow answered 202 for the 10 pages after the deploy,
the key file is served, app /sitemap.xml returns 404, fallback fonts
and srcset are live. Adam chose features 31 to 34 from the
17 Dec SEO/GEO audit (projects/meppletime/seo-geo-audit-2026-12-17/
AUDIT.md, outside the repo). This one covers its section 6 and the
IndexNow item from section 5:
- IndexNow: public key file `landing/<key>.txt`;
  `scripts/indexnow.mjs` sends the sitemap URLs whose lastmod is
  within the last 3 days; `.github/workflows/indexnow.yml` runs it
  after every successful production deployment of meppletime-landing
  (Vercel reports deployments to GitHub), or by hand with an option to
  send every page. Google does not use IndexNow; Bing and others do.
- Metric-matched fallback fonts: local Arial with size-adjust and
  ascent/descent overrides measured against Figtree, Baloo 2 and
  Caprasimo, so the font swap cannot reflow text. Lighthouse showed
  CLS 0.109 once on 17 Nov; on 18 Dec it was 0 in three runs both
  locally and on production, so this is a safeguard.
- Landing screenshots: srcset with 480/800 px (heatmap) and 640/1040 px
  (matrix, games) versions from `scripts/convert-shots-webp.mjs`. A 1x
  desktop now loads about 25 KB for the three instead of 88 KB.
- App: `/sitemap.xml` returns 404 instead of the app shell (excluded
  from the SPA rewrite).
- Left as is: http to https is Vercel's own first hop, and unknown
  website URLs get a trailing-slash redirect before the 404.

### 32. Voter link and poll link previews (added 18 Dec 2026 on Adam's request)

Status: done (live 18 Dec 2026, PR #24, 8e00045; link-spam guard in a
follow-up PR on 20 Dec). Checked on production on 20 Dec: WhatsApp and
Facebook user agents get the preview page (og:url filled in, noindex),
a normal browser gets the plain app. Adam chose it on 18 Dec 2026 and said
the poll title may appear in chat previews. This deliberately reverses the
"OG tags" part of the 15 Jul 2026 rejection below, for poll links only.
- Poll pages: a light "Plan your own game night" link to the website,
  because every voter is a potential organizer.
- Server-rendered Open Graph and Twitter tags for `/poll/<id>` on the
  app, so a pasted link previews as the poll title plus MeepleTime.
  Poll pages stay noindex.
- Built: vercel.json sends `/poll/<id>` to `api/poll-preview.js`
  (`server/poll-preview.mjs`) only for link-preview robots, by user
  agent (Facebook/Messenger, WhatsApp and Signal, iMessage, X, Slack,
  Telegram, Discord, LinkedIn, Teams, Viber and others). People get the
  app exactly as before. The function reads only the poll title (v2 and
  legacy polls) and answers with the deployed index.html with the
  title, description, og:url and og:locale filled in, so a person
  mistaken for a robot still gets the app. Wording is English or Polish,
  guessed from the title (polls store no language). Unknown polls keep
  the generic tags. Shared caches may keep a preview for 5 minutes.
- A title containing a web address (link spam; one such poll was seen
  on 18 Dec 2026) keeps the generic preview, so the app never shows
  someone else's site in a chat preview.
- Poll pages show non-creators "Planning a game night of your own? See
  how MeepleTime works" (PL too), linking to the website in a new tab.
- The privacy page says chat apps may fetch the poll title for previews.
- Tests: server/poll-preview.test.js, emulator suite
  tests/security/poll-preview-browser.mjs. The user-agent routing can
  only be checked on production (previews sit behind Vercel
  Authentication).

### 33. Competitor comparison pages (added 18 Dec 2026 on Adam's request)

Status: done (live 20 Dec 2026, PR #25, e818a6f; IndexNow answered 200
for all 14 sitemap URLs). Extend the Doodle-alternative guide
with the tools ChatGPT recommends today (EventMoot, Can We Play?,
Framadate, When2meet), and add head-to-head pages against Rallly and
EventMoot, EN and PL. Every claim from the vendor's own pages, dated;
say honestly where each tool is better.
- Research (vendor pages only, 18 Dec 2026):
  projects/meppletime/seo-geo-2026-12-18/competitors.md (outside the
  repo). EventMoot is the closest tool (date poll plus a game poll;
  organizer account, 5 events a month on free, no BoardGameGeek or
  player counts found, English only seen). Can We Play? is a
  sign-in-only availability calendar without game voting.
- Built: the comparison guide's table gains an EventMoot column and
  the page gains short sections on EventMoot, Can We Play?, Framadate
  and When2meet; new guides `vsrallly` (/guides/meepletime-vs-rallly/,
  /pl/poradniki/meepletime-czy-rallly/) and `vseventmoot`
  (/guides/meepletime-vs-eventmoot/, /pl/poradniki/meepletime-czy-eventmoot/)
  with their own source lists. Two-tool tables (`table.compare.pair`)
  fit a 390 px phone without sideways scrolling.

### 34. Guides: tabletop RPG sessions and a regular game group (added 18 Dec 2026 on Adam's request)

Status: done (live 20 Dec 2026, PR #26, 60dd4bd; IndexNow answered 200
for all 18 sitemap URLs). Two new guides, EN and PL: scheduling
a tabletop RPG (D&D) session, and running a recurring weekly or
monthly game group. Answer-first summary, FAQ JSON-LD only for real
questions, links to and from the related guides.
- Built: `rpg` (/guides/how-to-schedule-a-dnd-session/,
  /pl/poradniki/jak-umowic-sesje-rpg/) and `regular`
  (/guides/how-to-run-a-regular-game-night/,
  /pl/poradniki/jak-prowadzic-stala-grupe-planszowkowa/). No FAQ
  JSON-LD (no real question list yet). The RPG guide says honestly
  that online groups across time zones need a tool with time slots,
  and that BoardGameGeek search covers board games only (other titles
  are typed in). Guide order is now how-to guides first, then the
  comparisons.

### 35. Feedback prompts and easier sharing (added 20 Dec 2026 on Adam's request)

Status: in review (20 Dec 2026). Adam: "since we are seeing first
traffic ... some super simple mechanism that will allow me to gather
feedback, and will allow people to easily spread the app"; he chose all
of it including the phone share menu.
- Feedback (anonymous: no name, account or poll is sent or stored):
  - Voters, right below the calendar after their first vote: "Was
    voting easy?" 👍 / 👎; organizers, at the top of their poll once
    every date has passed: "Will you use MeepleTime for your next game
    night?" Yes / Maybe / No. One tap stores the answer; an optional
    comment follows as a follow-up entry (not counted twice). Answered
    or dismissed ("Not now") prompts stay away (localStorage).
  - `POST /api/feedback` (server/feedback-handler.mjs, feedback.mjs):
    app origins only, no previews, App Check, no sign-in token, strict
    fields; stored in the server-only `_feedback` collection; deleted
    after 12 months by the nightly expiry job. No Firestore rules change.
  - /stats shows counts per answer and the 20 newest comments.
  - Privacy page: one sentence (EN/PL).
- Sharing:
  - "🔗 Share poll" opens the phone's share menu on touch devices
    (navigator.share) and elsewhere copies an invitation: "Vote on our
    next game night: <title> <link>" (PL: "Zagłosuj na termin naszych
    planszówek: ..."). With the link previews from feature 32 the chat
    shows the title too.
  - The voters' "See how MeepleTime works" link carries
    `utm_source=app&utm_medium=poll`; the website's Vercel Analytics
    also lists app.meepletime.today as a referrer.
- Tests: server/feedback.test.js; emulator suite
  tests/security/feedback-share-browser.mjs; stats-browser covers the
  feedback section.

## Rejected features (do not build unless Adam changes his mind)

- Time slots (time-of-day options): rejected 15 Jul 2026.
- Calendar export (.ics / Google Calendar): rejected 15 Jul 2026.
- Richer share options (QR, WhatsApp buttons, OG tags): rejected
  15 Jul 2026.
  Exception: per-poll link previews (OG tags on poll links) were
  chosen by Adam on 18 Dec 2026 as feature 32.
  Exception: the phone's own share menu on the poll's Share button was
  chosen by Adam on 20 Dec 2026 as feature 35 (no QR or app-specific
  buttons).
- Dark mode: rejected 15 Jul 2026.
- Dashboard as the main view: rejected 29 Jul 2026. Link-first app,
  few active polls per user, homepage list already covers the need;
  the useful core was scoped down into feature 16 instead.

## Changelog
- 28 Sep 2026: feature 22 (availability table UX) done: compact
  columns so 21 days fit on desktop, scroll cue on overflow, and
  tap-to-cycle voting in your own row. No rules change.
- 28 Sep 2026: fix (no roadmap feature): <html lang> now follows
  the chosen language (it stayed "en" in Polish, misleading screen
  readers and search engines), and the header's EN/PL toggle,
  sign-in button and account avatar get invisible 44 px tap areas
  (they were 24 to 32 px) without changing how they look.
- 28 Sep 2026: fix (no roadmap feature): on phones the header logo
  collided with the language toggle and the Polish sign-in button
  (wordmark cut to "MeppleTim" at 390 px; 360 and 320 px also
  scrolled sideways). Found by the 28 Sep visual review. Phones now
  get a smaller lockup (32 px mark, 18 px wordmark), and below
  375 px the header shows the mark alone. Desktop unchanged.
- 28 Sep 2026: fix (no roadmap feature): polls closed by a passed
  deadline showed "Close voting" in the creator tools, so they could
  not be reopened without removing the deadline by hand. The toggle
  now treats a passed deadline as closed, offers "Reopen voting",
  and reopening clears the passed deadline. No rules change.

- 15 Jul 2026: roadmap created from the feature review session.
- 15 Jul 2026: feature 1 (creator controls) implemented and verified
  in the browser; firebase-rules.txt updated (manual deploy needed).
- 15 Jul 2026: feature 2 (voting deadline) implemented and verified
  in the browser, including watching a live deadline pass and the
  poll close itself; firebase-rules.txt updated again.
- 15 Jul 2026: feature 3 (finalize a date) implemented and verified
  in the browser; phase 1 complete. firebase-rules.txt updated again
  (one manual deploy covers all of phase 1).
- 15 Jul 2026: all confetti replaced with 3D CSS dice bursts on
  Adam's request; canvas-confetti dependency removed (commit 6512c96).
- 15 Jul 2026: feature 4 (availability heatmap) implemented and
  verified in the browser. No data model or rules changes.
- 15 Jul 2026: feature 5 (Doodle-style matrix) implemented and
  verified in the browser, including a 46-date poll and a 390px
  viewport. No data model or rules changes.
- 15 Jul 2026: feature 6 (my polls list) implemented and verified in
  the browser; phase 2 complete. No data model or rules changes.
- 15 Jul 2026: feature 7 (player capacity) implemented and verified
  in the browser (all three states plus viable-first ranking);
  firebase-rules.txt updated again.
- 15 Jul 2026: feature 8 (game voting) implemented and verified in
  the browser with two voters; phase 3 complete. firebase-rules.txt
  updated again (one manual deploy covers everything to date).
- 15 Jul 2026: Adam requested a Game Voting extension: live game
  name autocomplete from the BoardGameGeek API. Added as feature 12
  in phase 3 (next in line before phase 4).
- 16 Jul 2026: feature 12 (BGG game search) implemented: serverless
  proxy plus autocomplete UI, verified in the browser (dropdown flows
  against canned data, silent free-text fallback against the real
  401). Discovered BGG now requires app registration and a Bearer
  token; Adam must register and set BGG_API_TOKEN before live
  suggestions work. No Firestore rules changes.
- 16 Jul 2026: feature 9 (Polish + i18n) implemented and verified in
  the browser in both languages, including locale-aware calendars
  (Monday-first Polish weeks), Polish plural forms, translated error
  paths, and a persisted EN/PL header toggle. No data model or rules
  changes.
- 16 Jul 2026: feature 10 (PWA install) implemented and verified
  against the production build: installable manifest with generated
  dice icons, service worker app shell (works with the server down,
  deep links included), translated offline notice. Phase 4 complete.
  npm audit fix applied alongside (0 vulnerabilities left). No data
  model or rules changes.
- 23 Jul 2026: BGG approved the API application. BGG_API_TOKEN set
  locally and in Vercel; live autocomplete verified in the browser
  (real search results, exact-match ranking, selection fills the
  real BGG link). Official "Powered by BGG" logo bundled and shown
  in the game voting card. Feature 12 fully closed.
- 23 Jul 2026: phase 5 planned with Adam and expanded into
  sub-features 11a-11g (Google + magic link sign-in, fully optional;
  identity merge; synced my-polls; owner deletion; auto-expiry;
  rules + App Check hardening; privacy note) targeting a public
  launch.
- 26 Jul 2026: feature 11a (auth foundation) implemented: Firebase
  Auth wiring, AuthProvider with Google popup + email magic link
  (cross-device re-prompt included), header sign-in modal and
  account menu, EN/PL strings. UI and error paths verified in the
  browser; real sign-in flows blocked until Adam enables the Google
  and Email link providers in the Firebase console. No Firestore
  rules changes in this sub-feature.
- 26 Jul 2026 (later): Adam enabled both providers; 11a verified end
  to end and marked done. Google popup sign-in, magic link sign-in
  (email fetched from spam), account menu, sign-out, and reload
  persistence all confirmed in the browser. Firebase auth emails
  land in spam: bold check-your-spam warning added to the link-sent
  confirmation (EN/PL), and a proper deliverability fix (custom
  sender domain or SMTP relay) recorded as a post-launch follow-up
  in phase 5.
- 26 Jul 2026: feature 11b (identity merge and ownership claim)
  implemented and verified end to end in the browser (vote claiming,
  signed-in creation, ownership claim from the browser token,
  creator tools running on the account alone with the token
  deleted). firebase-rules.txt extended for set-once ownerUid and
  ALREADY APPLIED by Adam in the console. Two labeled test polls
  added to the live database (utY99RDlyn, 8BJoLEAHEA); clean up
  after 11d.
- 26 Jul 2026: feature 11c (my polls synced to account) implemented
  and verified in the browser: users/{uid} cloud list, homepage
  union of local and cloud lists, one-time upload of local history,
  removal from both, owner-only access rules (applied by Adam,
  anonymous read confirmed PERMISSION_DENIED). Signed-out behavior
  unchanged.
- 27 Jul 2026: feature 11d (poll deletion by owner) implemented and
  verified: owner-only delete rule (applied by Adam), two-step
  confirm in the AdminBar, list scrubbing and dangling-entry self
  cleanup. All deletable test polls removed from the live database
  using the new feature; RjwDCzmNa8 remains (unclaimable).
- 27 Jul 2026: feature 13 (design system alignment) pulled forward
  and completed: Adam's "Organic" design system read directly from
  Claude Design, expressed as Tailwind @theme tokens, full component
  sweep, recolored dice, regenerated PWA icons and manifest colors,
  self-hosted fonts precached for offline. Heading font swapped
  Caprasimo -> Baloo 2 (Caprasimo lacks Polish diacritics), approved
  by Adam. Verified in the browser in both languages.
- 28 Jul 2026: planned with Adam: feature 14 (meppletime.today
  domain + landing page, app moves to app.meppletime.today) and
  feature 15 (donation links: Ko-fi on the English UI, buycoffee.to
  on the Polish UI). Launch order fixed as 11e -> 14 -> 11f -> 11g
  -> 15 -> public launch.
- 28 Jul 2026: feature 11e (poll auto-expiry) implemented and
  verified live (bait poll deleted by a manual cron-secret run,
  real polls intact, unauthorized calls 401). Domain hooked up
  early: app.meppletime.today and the apex both serve the app
  (Adam added both to Firebase authorized domains); the apex
  repoints to the landing in feature 14.
- 18 Aug 2026: feature 18 (branded splash screen) implemented and
  verified: static in-shell splash with the illustrated mark, fading
  into the app after first paint, instant on installed PWAs via the
  existing SW precache. Requested by Adam as pre-launch polish.
- 10 Aug 2026: investigated Adam's "cross-month polls only show one
  month" report. NOT a display bug: calendar, matrix and results all
  handle multi-month polls correctly (verified with a staged Aug-Sep
  poll and a form-created one, both months rendered with all dates).
  Root cause: Adam's real poll (5IuA3W_jpB) was created with end
  date 31 Aug, so September dates never existed; the segmented
  native date input makes such mis-entry easy and the form gave no
  feedback. Hotfix shipped: a live bilingual range preview under the
  date inputs ("Voters will see 14 dates: Mon, Aug 24, 2026 to Sun,
  Sep 6, 2026", proper Polish plurals, too-long warning inline).
  Repairing the live poll is owner-only (it has ownerUid): Adam adds
  the missing September dates via the AdminBar. Test polls expired
  via the cron path.
- 10 Aug 2026: feature 17 (bring a friend) implemented and verified
  in the browser: optional per-vote guest count feeding all player
  counts (heatmap, matrix, results, capacity, finalize banner) via
  voteWeight(), with a small stepper in the date modal. No rules
  change needed. Test poll routed through the cron cleanup.
- 3 Aug 2026: landing page expanded and visually reworked on Adam's
  request (feature 14 follow-up): kicker labels, hero stickers,
  tilted screenshot cards with blob backdrops, a six-cell "Everything
  for game night" grid replacing the chips row, and a six-question
  FAQ, all bilingual; landing favicon switched to the new mark. The
  heatmap screenshot was recaptured at a narrow viewport so the
  calendar fills its card (the old wide capture needed a hacky CSS
  crop, now removed). New reusable script scripts/stage-demo-poll.mjs
  stages the labeled demo poll for captures and afterwards rewrites
  its dates to Jan 2024 so the nightly expiry cron deletes it (poll
  nMmOKtqi69 staged and expired this way; gone after the next 03:14
  UTC run). Verified headlessly: desktop and 390px, EN and PL, no
  horizontal overflow.
- 3 Aug 2026: Adam's new illustrated logotype implemented across the
  app header, favicon, PWA icons and the landing page (recorded as a
  feature 13 addendum). generate-icons.mjs now derives all brand
  assets from design-assets/good-logotype.svg. Wordmarks stay
  Caprasimo text; the logotype's Bogart Extrabold face is
  commercial and unlicensed, flagged to Adam as an open decision.
- 27 Aug 2026: phase 6b COMPLETE, all in one day: feature 19 (SEO
  foundation), feature 20 (bilingual /pl/ landing with hreflang)
  and feature 21 (performance pass) shipped and live-verified.
  Production Lighthouse mobile for both landing URLs: 98 / 100 /
  100 with LCP 1.5s. Nothing remains before public launch.
- 27 Aug 2026: SEO audit run before public launch (report in
  SEO-AUDIT.md): Polish content unindexable, robots/sitemap
  missing or broken, no social preview tags, user polls indexable.
  Adam approved turning it into phase 6b (features 19, 20, 21,
  in that order) as the last gate before launch.
- 27 Aug 2026: email deliverability fixed: Firebase Auth mail now
  sends from noreply@meppletime.today (SPF + DKIM via four DNS
  records in Vercel, domain verified) and the Firebase
  public-facing name corrected to MeppleTime. Verified live: magic
  link in the inbox, proper sender. The last pre-launch loose end
  is closed.
- 27 Aug 2026: font decision closed: wordmarks stay Caprasimo
  permanently (SIL OFL via Google Fonts, free for commercial use);
  Bogart will not be licensed.
- 27 Aug 2026: feature 15 (donations) implemented and verified in
  both languages, then reworked the same day on Adam's request into
  branded buttons with official platform identities, and the EN
  platform switched from Ko-fi to Buy Me a Coffee
  (buymeacoffee.com/halfhide; PL stays buycoffee.to/halfhide).
  ALL pre-launch features are now done; MeppleTime is ready for
  public launch once Adam commits and pushes (one deploy covers
  11g + 15).
- 27 Aug 2026: feature 11g (privacy note) implemented and verified
  in both languages: /privacy page, the app's first global footer
  with the privacy link, landing footer link filled in. Phase 5 is
  complete pending Adam's commit/push. Only feature 15 (donations)
  remains before public launch.
- 27 Aug 2026: feature 11f completed and App Check ENFORCEMENT
  enabled on Cloud Firestore. reCAPTCHA v3 key created, provider
  registered, site key deployed via Vercel env; tokens verified
  flowing before enforcement, and after enforcement the live app
  was re-verified end to end (create/vote/delete green) while
  tokenless REST requests are now rejected with PERMISSION_DENIED.
  Remaining before launch: 11g (privacy note), 15 (donations).
- 29 Jul 2026: Adam's "dashboard as the main view" idea discussed
  and rejected in its full form; the useful core (poll status and
  next game night surfaced on the existing "Your polls" list) added
  as feature 16 in a new post-launch phase 7. Launch order and the
  remaining pre-launch work (11f, 11g, 15) unchanged.
- 1 Sep 2026: CI/CD loop established (ops work, no roadmap
  feature), done with Adam step by step across PRs #1-#4:
  GitHub Actions CI on every PR and push to main (npm ci, lint,
  vitest, build, and a landing/pl staleness check that regenerates
  the Polish landing and fails on any diff; generate-pl-landing.mjs
  now honors CHROME_PATH/CHROME_BIN); a 42-test vitest suite for
  src/utils (pollHelpers pure functions, dateHelpers, myPolls);
  the repo made PUBLIC (full history scanned clean of secrets
  first) so branch protection is enforced on the free plan: main
  requires a PR, a green `ci` check and an up-to-date branch,
  admins included, direct pushes rejected (verified), merged
  branches auto-delete; Vercel previews reach Firestore under App
  Check via a fixed Preview-scoped debug token (see CLAUDE.md)
  behind Vercel Authentication. Squash merge is the house style.
  Open follow-up: npm audit reports 13 vulnerabilities, all in
  firebase-admin's transitive deps (used only by the expiry cron);
  fix in a separate PR.
- 1 Sep 2026: copy brief decision D1 (Adam, 31 Aug: lowercase
  ty/twój in PL) applied. Sweep found exactly one remaining
  honorific capitalization in the whole product: magicLinkHelp on
  the sign-in screen, now "wyślemy ci e-mail z linkiem, który cię
  zaloguje". Everything else was already lowercase or is
  sentence-initial (normal grammar, kept). Verified in the browser
  on the preview build; lint and build green. Awaiting Adam's
  commit/push.
- 21 Oct 2026: reopening after a passed deadline restored. The
  trusted identity release (#11) had reverted the AdminBar half of
  #6, so a poll closed by its deadline showed "Close voting" instead
  of "Reopen voting". Restored, plus a regression check in
  tests/security/trusted-ui-browser.mjs (fails without the fix).

## Local security checkpoint, September 24, 2026

The separate emulator-only v2 prototype passed eight Google sign-in browser
checks: cancellation and consent, session persistence, interrupted migration and
retry, activity/history preservation and owner commands. No production app code,
data or rules changed. This is not a production release or real Google OAuth
verification. Seven additional v2 browser checks now cover cross-device email,
source-device recovery, shared transfer state and simultaneous-tab confirmations.
Six further browser scenarios now cover rejected final-switch/secondary-signout
calls and local marker read/write/remove exceptions, with reload/retry recovery.
No app-code fixes were needed. Next: in-flight account changes, revoked/expired
credentials and lost browser storage. Current security status and remaining release gates: `../../projects/meppletime/HANDOFF.md`.

## Local security checkpoint, September 28, 2026

All implementation remains in the separate emulator-only prototype. Auth now
checks that an in-flight transfer still belongs to the same guest and destination.
A deleted browser transfer marker is restored from the authenticated server job
before controls are enabled. The transfer panel follows the existing app layout
and fonts; its error, mobile controls and long account text were revised.

The visual review covers 40 reference/local screenshots, PL/EN at 1440 and 390 px.
Known gaps include the inherited PL phone header logo collision, native date
format, user-facing reauthentication, bounded discovery recovery and production
architecture. This is not a deployment candidate or whole-product quality signoff.
Final emulator regression: 55/55 across seven suites on September 28.
Unit tests: 42/42; lint/build pass with the existing bundle-size warning.
Detailed final regression evidence and restart steps: ../../projects/meppletime/HANDOFF.md.
Visual evidence and criticism list: ../../projects/meppletime/QUALITY-REVIEW-2026-09-28.md.
No production app code, rules or database writes in this checkpoint.


## Local security checkpoint, October 7, 2026

The separate emulator prototype now supports destination reauthentication through
Google or a new email link while the original guest session survives. A temporary
in-memory candidate must match the locked destination before replacing pendingAuth.
Wrong accounts, cancellation and primary-session changes leave migration locked.
Firebase sign-in link language metadata no longer switches the saved UI language.
Existing header/logo/tap-target fixes were ported into the local prototype.

49 browser scenarios and 42 unit tests pass; lint and trusted build pass with
existing bundle-size/Browserslist warnings. PL/EN quality run covers 56 full
screenshots plus 16 panel details at 1440/390; all full screenshots inspected.
Local logs retain six cancelled Firestore listeners during navigation, with no
local console/page errors or HTTP error responses in the quality run.
This is not a production release, real OAuth verification or full accessibility audit.
Bounded discovery above 500 items, legacy import and production rollout remain open.
The prototype has its own local Git repository with no remote or deploy integration;
its initial commit includes the earlier prototype and recovery changes.
Current details, commit pointer and evidence: ../../projects/meppletime/HANDOFF.md.
No production app code, rules, database writes or deployment changed here.


## Repository integration checkpoint, October 7, 2026

Supersedes the earlier prototype-only checkpoint above. Branch
feature/trusted-identity-release includes the current feature 22 base (48cf9cb)
and integrates trusted identity, guest-to-account transfer and destination recovery
into this repository. Deployable Vercel API handlers, App Check/token validation,
server-only v2 reads/writes, paged indexed migration with a worker lease, old-link
compatibility, merged legacy history and v2 expiry are included. Firestore rules
were not changed; do not deploy the standalone prototype rules.

54 unit tests, 48 integrated browser checks, six backend checks, lint and build
passed locally. The backend fixture includes 604 polls and 504 transferred records.
PL/EN UI review covers 72 screens at 1440/390, plus 16 panel details. Evidence is in
tests/results; release details and remaining gaps are in RELEASE.md.

No push, merge or production writes. Cloud settings remain unverified because
Vercel/Firebase are not authenticated in this session. The production build gate
reads provider/domain configuration and refuses missing prerequisites; it was not
run against live configuration. Real OAuth, email delivery, Safari and physical
phones remain unverified. Legacy arrays retain their existing direct-write risk.
Publish the combined branch through PR/CI/squash merge after these deployment
prerequisites are resolved. PR #10 is superseded only after that merge.
- 17 Nov 2026: feature 24 (SEO + GEO pass) in review: EN/PL guide
  pages with a sourced Doodle/Rallly comparison, FAQ 6 -> 10, richer
  JSON-LD, llms.txt, 404 page, favicon.ico, sitemap with hreflang,
  trailing-slash and index.html redirects. Landing project only.
- 17 Nov 2026: feature 24 live and verified on production; Search
  Console verified and sitemap accepted. Feature 25 (website
  analytics, Vercel Web Analytics on the landing only) in review;
  feature 26 (usage stats page) noted for later.
- 17 Nov 2026: feature 25 done; feature 27 (landing visual pass,
  "AbramsX treatment") in review.
- 1 Dec 2026: feature 27 marked done (live since 17 Nov); feature 28
  (generated ivy on the website and the storybook layer in the app)
  in review.
- 17 Dec 2026: feature 28 marked done (live since 1 Dec, hotfix #19);
  feature 26 (usage stats page, app visit counting, popular games)
  in review.
- 17 Dec 2026: feature 26 done (live, real data seen); feature 29
  (rename to MeepleTime) in review; feature 30 (finalize nudges and a
  split headline) added.
- 18 Dec 2026: feature 29 (rename to MeepleTime) done: new domain
  live, old website redirected, Search Console Change of Address and
  Bing submitted. The old app address stays until after 16 Jan 2027.
- 18 Dec 2026: features 31 to 34 added from the 17 Dec SEO/GEO audit
  (Adam chose all four); feature 31 (SEO tech batch) in review.
- 18 Dec 2026: feature 31 (SEO tech batch) done: live, IndexNow answered
  202 on the first production run.
- 18 Dec 2026: feature 32 (voter link and poll link previews) in review.
- 18 Dec 2026: feature 33 (competitor comparison pages) in review.
- 18 Dec 2026: feature 34 (guides on RPG sessions and a regular game
  group) in review.
- 20 Dec 2026: feature 32 done (live since 18 Dec, routing checked on
  production); follow-up: poll titles with a web address keep the
  generic preview.
- 20 Dec 2026: feature 33 done (live since 20 Dec, PR #25; IndexNow
  answered 200 for the 14 sitemap URLs including the new pages).
- 20 Dec 2026: feature 34 done (live, IndexNow answered 200 for the
  18 sitemap URLs). Features 31 to 34 from the 17 Dec SEO/GEO audit are
  all live; the off-site part of the audit (listings, announcement)
  waits for Adam.
- 20 Dec 2026: feature 35 (feedback prompts and easier sharing) added on
  Adam's request and in review.
