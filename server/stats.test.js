import { describe, expect, it } from 'vitest';
import { buildReport, createStatsAccumulator, gameKey, mergeWeeks, recentWeeks, weekOf } from './stats.mjs';

const NOW = Date.parse('2026-12-17T12:00:00Z'); // a Thursday
const at = iso => ({ toMillis: () => Date.parse(iso) });

const trustedPoll = {
  id: 'v2_aaaaaaaaaaaaaaaa', schemaVersion: 2, ownerUid: 'owner-a', title: 'Friday games',
  createdAt: at('2026-12-15T09:00:00Z'), closed: false, finalizedDateId: 'date0',
  dates: [
    { id: 'date0', date: '2026-12-19', votes: [
      { uid: 'g1', voterId: 'g1', voterName: 'Ola', response: 'yes' },
      { uid: 'g2', voterId: 'g2', voterName: 'Piotr', response: 'maybe' },
      { uid: 'g3', voterId: 'g3', voterName: 'Kasia', response: 'no' },
    ], comments: [{ uid: 'g1', text: 'Bring snacks' }] },
    { id: 'date1', date: '2026-12-20', votes: [{ uid: 'g1', voterId: 'g1', voterName: 'Ola', response: 'yes' }], comments: [] },
  ],
  games: [
    { id: 'x', title: 'Wingspan', url: 'https://boardgamegeek.com/boardgame/266192/wingspan', votes: [{ uid: 'g1' }, { uid: 'g2' }] },
    { id: 'y', title: 'Our own quiz', url: 'https://example.com/evil', votes: [{ uid: 'g3' }] },
  ],
  minPlayers: 3,
};
const legacyPoll = {
  id: 'legacy0001', title: 'Old poll', createdAt: at('2026-12-16T20:00:00Z'), closed: false,
  deadline: at('2026-12-31T00:00:00Z'),
  dates: [{ id: 'd', date: '2026-12-28', votes: [
    { voterId: 'browser-1', voterName: 'Ola', response: 'yes' },
    { voterName: 'Old Name', response: 'yes' },
  ], comments: [] }],
  games: [{ id: 'z', title: 'wingspan ', url: 'https://www.boardgamegeek.com/boardgame/266192', votes: [] }],
};
const earlierPoll = {
  id: 'v2_bbbbbbbbbbbbbbbb', schemaVersion: 2, ownerUid: 'owner-a', title: 'Earlier',
  createdAt: at('2026-11-02T10:00:00Z'), closed: true, dates: [{ id: 'date0', date: '2026-11-10', votes: [], comments: [] }], games: [],
};

function collect(polls) {
  const acc = createStatsAccumulator(NOW);
  polls.forEach(poll => acc.add(poll));
  return acc;
}

describe('weeks', () => {
  it('groups by the Monday of the UTC week', () => {
    expect(weekOf(NOW)).toBe('2026-12-14');
    expect(weekOf(Date.parse('2026-12-14T00:00:00Z'))).toBe('2026-12-14');
    expect(weekOf(Date.parse('2026-12-13T23:59:59Z'))).toBe('2026-12-07');
    expect(weekOf(Date.parse('2027-01-01T00:00:00Z'))).toBe('2026-12-28');
  });
  it('lists the recent weeks oldest first, ending with this week', () => {
    expect(recentWeeks(NOW, 3)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
  });
});

describe('games', () => {
  it('treats a BGG game as one game whatever the title, and drops user links', () => {
    expect(gameKey({ title: 'Wingspan', url: 'https://boardgamegeek.com/boardgame/266192/wingspan' }).key).toBe('bgg:266192');
    expect(gameKey({ title: 'X', url: 'https://boardgamegeek.com/boardgame/266192' }).url).toBe('https://boardgamegeek.com/boardgame/266192');
    expect(gameKey({ title: 'Our   Quiz', url: 'javascript:alert(1)' })).toEqual({ key: 't:our quiz', title: 'Our   Quiz', url: null });
    expect(gameKey({ title: '  ' })).toBeNull();
  });
});

describe('counting polls', () => {
  it('counts locked-in nights, voters, votes, comments and feature use per week', () => {
    const weeks = collect([trustedPoll, legacyPoll, earlierPoll]).weeks();
    const december = weeks.find(week => week.week === '2026-12-14');
    expect(december).toMatchObject({
      polls: 2, lockedIn: 1, threePlus: 1, voters: 5, votes: 6, comments: 1,
      withComments: 1, withDeadline: 1, withLimits: 1, withGames: 2, gameSuggestions: 3, gameVotes: 3,
    });
    const wingspan = december.games.find(game => game.key === 'bgg:266192');
    expect(wingspan).toMatchObject({ polls: 2, votes: 2, url: 'https://boardgamegeek.com/boardgame/266192' });
    expect(weeks.find(week => week.week === '2026-11-02').polls).toBe(1);
  });
  it('counts open polls, distinct people and organizers', () => {
    const live = collect([trustedPoll, legacyPoll, earlierPoll]).live();
    // trusted poll is locked in, earlier is closed: only the legacy poll is open
    expect(live.openPolls).toBe(1);
    // g1, g2, g3, browser-1 and one name-only legacy vote
    expect(live.people).toBe(5);
    expect(live.organizers.get('owner-a').size).toBe(2);
    expect(live.unclaimedPolls).toBe(1);
  });
  it('ignores malformed polls instead of failing the whole report', () => {
    const acc = collect([null, { title: 'No dates' }, { createdAt: at('2026-12-15T00:00:00Z'), dates: 'x', games: [{}] }]);
    expect(acc.weeks().reduce((sum, week) => sum + week.polls, 0)).toBe(2);
  });
});

describe('history', () => {
  it('keeps the highest value per week so expired polls never lower the history', () => {
    const stored = [
      { week: '2025-01-06', polls: 4, lockedIn: 2, games: [{ key: 't:catan', title: 'Catan', url: null, polls: 3, votes: 7 }] },
      { week: '2026-12-14', polls: 1, lockedIn: 0, games: [] },
    ];
    const merged = mergeWeeks(stored, collect([trustedPoll, legacyPoll]).weeks());
    expect(merged.map(week => week.week)).toEqual(['2025-01-06', '2026-12-14']);
    expect(merged[0].polls).toBe(4);
    expect(merged[1]).toMatchObject({ polls: 2, lockedIn: 1 });
  });
});

describe('report', () => {
  it('sums all weeks, ranks games, splits accounts from guests and fills empty weeks', () => {
    const acc = collect([trustedPoll, legacyPoll, earlierPoll]);
    const stored = [{ week: '2025-01-06', polls: 4, lockedIn: 2, voters: 10, games: [{ key: 't:catan', title: 'Catan', url: null, polls: 3, votes: 7 }] }];
    const users = [
      { uid: 'owner-a', anonymous: false, created: Date.parse('2026-12-15T10:00:00Z') },
      { uid: 'g1', anonymous: true, created: Date.parse('2026-12-15T10:00:00Z') },
      { uid: 'acc-2', anonymous: false, created: Date.parse('2026-11-01T10:00:00Z') },
    ];
    const report = buildReport({ weeks: mergeWeeks(stored, acc.weeks()), live: acc.live(), users, now: NOW });
    expect(report.totals).toMatchObject({ polls: 7, lockedIn: 3, voters: 15 });
    expect(report.since).toBe('2025-01-06');
    expect(report.games.map(game => game.title)).toEqual(['Catan', 'Wingspan', 'Our own quiz']);
    expect(report.games[1]).toMatchObject({ polls: 2, votes: 2 });
    expect(report.now).toMatchObject({ accounts: 2, guests: 1, organizers: 1, organizersWithAccount: 1, returningOrganizers: 1, openPolls: 1 });
    expect(report.weeks).toHaveLength(12);
    expect(report.weeks.at(-1)).toEqual({ week: '2026-12-14', polls: 2, lockedIn: 1, voters: 5, newAccounts: 1 });
    expect(report.weeks.at(-2)).toEqual({ week: '2026-12-07', polls: 0, lockedIn: 0, voters: 0, newAccounts: 0 });
    // No names, poll titles or comment texts leave the server
    const json = JSON.stringify(report);
    for (const secret of ['Ola', 'Piotr', 'Friday games', 'Bring snacks', 'owner-a', 'example.com']) expect(json).not.toContain(secret);
  });
});
