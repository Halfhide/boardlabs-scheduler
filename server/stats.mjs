// Usage stats (feature 26): anonymous aggregates of the app's own data,
// no tracker. Pure counting lives here; the HTTP endpoint is
// server/stats-handler.mjs and the nightly snapshot runs inside
// api/expire-polls.js.
//
// Polls are grouped by the UTC week (Monday) they were created in. Each
// night the cron stores those weekly totals in `_statsWeeks/{monday}`
// (server-only: the Firestore rules match no such path, so clients are
// denied). Polls are deleted 12 months after their last date, so the
// stored weeks keep the history: a week's stored value is the highest
// value ever seen for it, and the report merges stored and live weeks
// the same way. Nothing personal is stored: counts and game titles only.

export const STATS_COLLECTION = '_statsWeeks';
export const POLL_COLLECTIONS = ['polls', 'pollsV2'];
const WEEK_FIELDS = ['polls', 'lockedIn', 'threePlus', 'voters', 'votes', 'comments',
  'gameSuggestions', 'gameVotes', 'withGames', 'withDeadline', 'withLimits', 'withComments'];
const GAME_FIELDS = ['polls', 'votes'];
const DAY = 86400000;
const list = value => (Array.isArray(value) ? value : []);

export function millis(value) {
  if (value == null) return null;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value._seconds === 'number') return value._seconds * 1000;
  return null;
}

// Monday of the UTC week, as YYYY-MM-DD. UTC has no DST, so plain
// millisecond arithmetic is safe here (poll dates themselves still go
// through date-fns in the client).
export function weekOf(ms) {
  const d = new Date(ms);
  const offset = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - offset)).toISOString().slice(0, 10);
}

export function recentWeeks(now, count) {
  const current = Date.parse(`${weekOf(now)}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(current - (count - 1 - i) * 7 * DAY).toISOString().slice(0, 10));
}

// One identity per voter: the account or guest uid (trusted polls), the
// per-browser voterId (legacy polls), or the typed name for the oldest
// legacy votes that predate voter IDs
function voterKey(vote) {
  if (typeof vote?.uid === 'string' && vote.uid) return `u:${vote.uid}`;
  if (typeof vote?.voterId === 'string' && vote.voterId) return `v:${vote.voterId}`;
  if (typeof vote?.voterName === 'string' && vote.voterName.trim()) return `n:${vote.voterName.trim().toLowerCase()}`;
  return null;
}

// Games picked from BoardGameGeek count as one game whatever the typed
// title; free-text games are matched by title. Only a link we build
// ourselves from the BGG id is kept, never a user-supplied URL.
export function gameKey(game) {
  const title = typeof game?.title === 'string' ? game.title.trim() : '';
  const bgg = typeof game?.url === 'string'
    ? game.url.match(/^https?:\/\/(?:www\.)?boardgamegeek\.com\/(?:boardgame|boardgameexpansion)\/(\d{1,9})(?:[/?#]|$)/)
    : null;
  if (bgg) return { key: `bgg:${bgg[1]}`, title, url: `https://boardgamegeek.com/boardgame/${bgg[1]}` };
  if (!title) return null;
  return { key: `t:${title.toLowerCase().replace(/\s+/g, ' ')}`, title, url: null };
}

function latestDate(poll) {
  let latest = null;
  for (const entry of list(poll.dates)) {
    if (typeof entry?.date === 'string' && (!latest || entry.date > latest)) latest = entry.date;
  }
  return latest;
}

const emptyWeek = week => ({ week, ...Object.fromEntries(WEEK_FIELDS.map(field => [field, 0])), games: [] });

export function createStatsAccumulator(now) {
  const today = new Date(now).toISOString().slice(0, 10);
  const weeks = new Map();
  const people = new Set();
  const organizers = new Map();
  let openPolls = 0;
  let unclaimedPolls = 0;

  return {
    add(poll) {
      if (!poll || typeof poll !== 'object') return;
      const created = millis(poll.createdAt);
      const week = created == null ? 'unknown' : weekOf(created);
      if (!weeks.has(week)) weeks.set(week, { ...emptyWeek(week), gameMap: new Map() });
      const bucket = weeks.get(week);

      const voters = new Set();
      let votes = 0;
      let comments = 0;
      for (const date of list(poll.dates)) {
        for (const vote of list(date?.votes)) {
          votes += 1;
          const key = voterKey(vote);
          if (key) { voters.add(key); people.add(key); }
        }
        comments += list(date?.comments).length;
      }
      const games = new Map();
      for (const game of list(poll.games)) {
        const identity = gameKey(game);
        if (!identity) continue;
        const entry = games.get(identity.key) || { ...identity, votes: 0 };
        entry.votes += list(game.votes).length;
        games.set(identity.key, entry);
      }

      bucket.polls += 1;
      if (typeof poll.finalizedDateId === 'string' && poll.finalizedDateId) bucket.lockedIn += 1;
      if (voters.size >= 3) bucket.threePlus += 1;
      bucket.voters += voters.size;
      bucket.votes += votes;
      bucket.comments += comments;
      if (comments) bucket.withComments += 1;
      if (poll.deadline != null) bucket.withDeadline += 1;
      if (poll.minPlayers != null || poll.maxPlayers != null) bucket.withLimits += 1;
      if (games.size) bucket.withGames += 1;
      for (const game of games.values()) {
        bucket.gameSuggestions += 1;
        bucket.gameVotes += game.votes;
        const total = bucket.gameMap.get(game.key) || { key: game.key, title: game.title, url: game.url, polls: 0, votes: 0 };
        total.polls += 1;
        total.votes += game.votes;
        bucket.gameMap.set(game.key, total);
      }

      const deadline = millis(poll.deadline);
      const latest = latestDate(poll);
      if (!poll.closed && !poll.finalizedDateId && !(deadline != null && deadline <= now) && latest && latest >= today) openPolls += 1;

      if (typeof poll.ownerUid === 'string' && poll.ownerUid) {
        const seen = organizers.get(poll.ownerUid) || new Set();
        seen.add(week);
        organizers.set(poll.ownerUid, seen);
      } else {
        unclaimedPolls += 1;
      }
    },
    weeks() {
      return [...weeks.values()].map(({ gameMap, ...week }) => ({ ...week, games: [...gameMap.values()] }));
    },
    live() {
      return { openPolls, people: people.size, organizers, unclaimedPolls };
    },
  };
}

function mergeGames(a, b) {
  const merged = new Map(list(a).map(game => [game.key, { ...game }]));
  for (const game of list(b)) {
    const current = merged.get(game.key);
    if (!current) { merged.set(game.key, { ...game }); continue; }
    for (const field of GAME_FIELDS) current[field] = Math.max(current[field] || 0, game[field] || 0);
    current.title ||= game.title;
    current.url ||= game.url;
  }
  return [...merged.values()];
}

// Highest value ever seen per field: expired (deleted) polls never lower
// a week that was already counted
export function mergeWeek(stored, live) {
  if (!stored) return live;
  if (!live) return stored;
  const merged = { week: live.week };
  for (const field of WEEK_FIELDS) merged[field] = Math.max(stored[field] || 0, live[field] || 0);
  merged.games = mergeGames(stored.games, live.games);
  return merged;
}

export function mergeWeeks(storedWeeks, liveWeeks) {
  const byWeek = new Map(list(storedWeeks).map(week => [week.week, week]));
  for (const week of list(liveWeeks)) byWeek.set(week.week, mergeWeek(byWeek.get(week.week), week));
  return [...byWeek.values()].sort((a, b) => a.week.localeCompare(b.week));
}

// users: [{ uid, anonymous, created (ms) }] from Firebase Auth
export function buildReport({ weeks, live, users, now, weekCount = 12, gameCount = 15 }) {
  const totals = Object.fromEntries(WEEK_FIELDS.map(field => [field, 0]));
  const games = new Map();
  for (const week of weeks) {
    for (const field of WEEK_FIELDS) totals[field] += week[field] || 0;
    for (const game of list(week.games)) {
      const entry = games.get(game.key) || { title: game.title, url: game.url, polls: 0, votes: 0 };
      entry.polls += game.polls || 0;
      entry.votes += game.votes || 0;
      entry.url ||= game.url;
      games.set(game.key, entry);
    }
  }

  const accounts = list(users).filter(user => !user.anonymous);
  const accountUids = new Set(accounts.map(user => user.uid));
  const guests = list(users).length - accounts.length;
  const newAccounts = new Map();
  for (const user of accounts) {
    if (user.created == null) continue;
    const week = weekOf(user.created);
    newAccounts.set(week, (newAccounts.get(week) || 0) + 1);
  }
  const byWeek = new Map(weeks.map(week => [week.week, week]));
  const series = recentWeeks(now, weekCount).map(week => ({
    week,
    polls: byWeek.get(week)?.polls || 0,
    lockedIn: byWeek.get(week)?.lockedIn || 0,
    voters: byWeek.get(week)?.voters || 0,
    newAccounts: newAccounts.get(week) || 0,
  }));

  let organizersWithAccount = 0;
  let returningOrganizers = 0;
  for (const [uid, seenWeeks] of live.organizers) {
    if (accountUids.has(uid)) organizersWithAccount += 1;
    if (seenWeeks.size >= 2) returningOrganizers += 1;
  }

  return {
    generatedAt: now,
    since: weeks.find(week => week.week !== 'unknown')?.week ?? null,
    totals,
    now: {
      openPolls: live.openPolls,
      people: live.people,
      organizers: live.organizers.size,
      organizersWithAccount,
      returningOrganizers,
      unclaimedPolls: live.unclaimedPolls,
      accounts: accounts.length,
      guests,
    },
    weeks: series,
    games: [...games.values()]
      .sort((a, b) => b.polls - a.polls || b.votes - a.votes || a.title.localeCompare(b.title))
      .slice(0, gameCount),
  };
}

// --- Firestore and Auth I/O (the db and auth instances are passed in) ---

export async function forEachPoll(db, documentId, visit, pageSize = 300) {
  for (const name of POLL_COLLECTIONS) {
    let cursor = null;
    while (true) {
      let query = db.collection(name).orderBy(documentId).limit(pageSize);
      if (cursor) query = query.startAfter(cursor);
      const snapshot = await query.get();
      for (const doc of snapshot.docs) visit(doc.data(), doc, name);
      if (snapshot.size < pageSize) break;
      cursor = snapshot.docs.at(-1).id;
    }
  }
}

export async function readStoredWeeks(db) {
  const snapshot = await db.collection(STATS_COLLECTION).get();
  return snapshot.docs.map(doc => doc.data()).filter(week => typeof week?.week === 'string');
}

// Called by the nightly cron with the weeks it counted while scanning
export async function saveWeeklySnapshot(db, liveWeeks, now) {
  const stored = new Map((await readStoredWeeks(db)).map(week => [week.week, week]));
  const writes = list(liveWeeks).filter(week => week.week !== 'unknown');
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    for (const week of writes.slice(i, i + 400)) {
      batch.set(db.collection(STATS_COLLECTION).doc(week.week), { ...mergeWeek(stored.get(week.week), week), updatedAt: new Date(now) });
    }
    await batch.commit();
  }
  return writes.length;
}

export async function listAllUsers(auth) {
  const users = [];
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const user of page.users) {
      const created = Date.parse(user.metadata?.creationTime ?? '');
      users.push({ uid: user.uid, anonymous: !user.providerData?.length, created: Number.isFinite(created) ? created : null });
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return users;
}
