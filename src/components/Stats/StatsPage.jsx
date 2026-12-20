import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { auth, apiHeaders } from '../../firebase';
import { useAuth } from '../../auth/useAuth';
import { useTranslation } from '../../i18n/useTranslation';
import Ivy from '../../ivy/Ivy';
import Loading from '../shared/Loading';

// Usage stats (feature 26): a private page for the accounts listed in
// the STATS_ADMIN_EMAILS server setting. Everyone else, signed in or
// not, sees the same "page not found" the server answers with.

const VERCEL_ANALYTICS = {
  app: 'https://vercel.com/halfhides-projects/boardlabs-scheduler/analytics',
  site: 'https://vercel.com/halfhides-projects/meppletime-landing/analytics',
};

const card = 'relative bg-surface rounded-lg shadow-md p-5 sm:p-6';
const sectionTitle = 'text-xl font-bold text-ink';
const muted = 'text-sm text-neutral-700';
const secondaryButton = 'min-h-11 border border-neutral-400 text-neutral-800 hover:bg-ground rounded-full px-5 py-2 text-sm font-semibold';

export default function StatsPage() {
  const { user } = useAuth();
  // Signing in or out starts over with a fresh request
  return <StatsLoader key={user?.uid || 'signed-out'} />;
}

function StatsLoader() {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await auth.authStateReady();
      const current = auth.currentUser;
      let next;
      if (!current || current.isAnonymous) {
        next = { status: 'notFound' };
      } else {
        try {
          const response = await fetch('/api/stats', { headers: await apiHeaders(current) });
          if (response.status === 404) next = { status: 'notFound' };
          else if (!response.ok) next = { status: 'error' };
          else next = { status: 'ready', report: await response.json() };
        } catch {
          next = { status: 'error' };
        }
      }
      if (!cancelled) setState(previous => (next.status === 'error' && previous.report ? { ...previous, status: 'stale' } : next));
    })();
    return () => { cancelled = true; };
  }, [attempt]);

  const reload = () => {
    setState(previous => ({ ...previous, status: previous.report ? 'refreshing' : 'loading' }));
    setAttempt(n => n + 1);
  };

  if (state.status === 'notFound') {
    return (
      <div className={`${card} max-w-xl mx-auto text-center`} data-testid="stats-not-found">
        <h2 className="text-2xl font-bold text-ink mb-2">{t('statsNotFoundTitle')}</h2>
        <p className="text-neutral-800 mb-4">{t('statsNotFoundBody')}</p>
        <Link to="/" className="underline text-terra-700 hover:text-terra-800 font-semibold">{t('backToHome')}</Link>
      </div>
    );
  }
  if (state.status === 'loading') {
    return <div className={`${card} max-w-xl mx-auto`} role="status"><Loading message={t('statsLoading')} /></div>;
  }
  if (state.status === 'error') {
    return (
      <div className={`${card} max-w-xl mx-auto text-center`} role="alert">
        <p className="text-neutral-800 mb-4">{t('statsError')}</p>
        <button type="button" className={secondaryButton} onClick={reload}>{t('statsRetry')}</button>
      </div>
    );
  }
  return <StatsReport report={state.report} refreshing={state.status === 'refreshing'} stale={state.status === 'stale'} onRefresh={reload} />;
}

function useFormat() {
  const { lang, dateLocale } = useTranslation();
  const number = new Intl.NumberFormat(lang === 'pl' ? 'pl-PL' : 'en-GB');
  const decimal = new Intl.NumberFormat(lang === 'pl' ? 'pl-PL' : 'en-GB', { maximumFractionDigits: 1 });
  return {
    n: value => number.format(value ?? 0),
    d: value => decimal.format(value ?? 0),
    pct: (part, whole) => `${whole ? Math.round((part / whole) * 100) : 0}%`,
    week: iso => format(parseISO(iso), 'd MMM', { locale: dateLocale }),
    weekLong: iso => format(parseISO(iso), 'd MMMM yyyy', { locale: dateLocale }),
    time: ms => format(new Date(ms), 'd MMM yyyy, HH:mm', { locale: dateLocale }),
  };
}

function StatsReport({ report, refreshing, stale, onRefresh }) {
  const { t } = useTranslation();
  const f = useFormat();
  // Named only once access is confirmed; a refused visitor keeps the
  // plain "MeepleTime" title of any unknown address
  useEffect(() => {
    document.title = t('statsDocTitle');
    return () => { document.title = 'MeepleTime'; };
  }, [t]);
  const { totals, now, weeks, games } = report;
  const thisWeek = weeks.at(-1);

  return (
    <div className={`space-y-6 transition-opacity ${refreshing ? 'opacity-60' : ''}`} data-testid="stats-page" aria-busy={refreshing}>
      <section className={card}>
        <Ivy piece="corner-b" corner="tr" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <h2 className="text-2xl font-bold text-ink mb-2">{t('statsTitle')}</h2>
            <p className="text-neutral-800">{t('statsIntro')}</p>
            <p className={`${muted} mt-2`}>
              {t('statsUpdated', { time: f.time(report.generatedAt) })}
              {report.since && <> · {t('statsSince', { date: f.weekLong(report.since) })}</>}
            </p>
            {stale && <p className="text-sm text-danger-700 mt-2" role="alert">{t('statsStale')}</p>}
          </div>
          <button type="button" className={secondaryButton} onClick={onRefresh} disabled={refreshing}>{t('statsRefresh')}</button>
        </div>
      </section>

      <section aria-label={t('statsTitle')} className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`${card} col-span-2`}>
          <p className="text-sm font-semibold text-neutral-800">{t('statsLockedIn')}</p>
          <p className="font-body font-semibold text-ink text-5xl leading-tight mt-1" data-testid="stats-hero">{f.n(totals.lockedIn)}</p>
          {totals.polls > 0 && <p className={muted}>{t('statsLockedInOf', { count: totals.polls, total: f.n(totals.polls), percent: f.pct(totals.lockedIn, totals.polls) })}</p>}
        </div>
        <Tile label={t('statsPolls')} value={f.n(totals.polls)} note={t('statsOpenNow', { count: now.openPolls, value: f.n(now.openPolls) })} />
        <Tile label={t('statsPeople')} value={f.n(now.people)} note={t('statsPeopleNote')} />
      </section>

      <section className={card}>
        <h3 className={sectionTitle}>{t('statsWeeksTitle')}</h3>
        <p className={`${muted} mb-4`}>{t('statsWeeksCaption')}</p>
        <WeeklyChart weeks={weeks} f={f} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h3 className={`${sectionTitle} mb-4`}>{t('statsUsageTitle')}</h3>
          <ul className="space-y-3">
            {[
              ['statsUsageThreePlus', totals.threePlus],
              ['statsUsageGames', totals.withGames],
              ['statsUsageDeadline', totals.withDeadline],
              ['statsUsageLimits', totals.withLimits],
              ['statsUsageComments', totals.withComments],
            ].map(([key, value]) => (
              <Share key={key} label={t(key)} value={value} total={totals.polls} f={f} />
            ))}
          </ul>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 mt-5 pt-4 border-t border-neutral-400">
            <Figure label={t('statsAvgVoters')} value={f.d(totals.polls ? totals.voters / totals.polls : 0)} />
            <Figure label={t('statsTotalVotes')} value={f.n(totals.votes)} />
            <Figure label={t('statsTotalComments')} value={f.n(totals.comments)} />
            <Figure label={t('statsTotalGames')} value={f.n(totals.gameSuggestions)} />
          </dl>
        </section>

        <section className={card}>
          <h3 className={`${sectionTitle} mb-4`}>{t('statsPeopleTitle')}</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Figure label={t('statsAccounts')} value={f.n(now.accounts)} />
            <Figure label={t('statsNewAccountsWeek')} value={f.n(thisWeek?.newAccounts ?? 0)} />
            <Figure label={t('statsOrganizers')} value={f.n(now.organizers)} note={t('statsOrganizersAccount', { value: f.n(now.organizersWithAccount) })} />
            <Figure label={t('statsReturning')} value={f.n(now.returningOrganizers)} />
            <Figure label={t('statsGuests')} value={f.n(now.guests)} />
            <Figure label={t('statsUnclaimed')} value={f.n(now.unclaimedPolls)} />
          </dl>
        </section>
      </div>

      <section className={card}>
        <h3 className={sectionTitle}>{t('statsGamesTitle')}</h3>
        <p className={`${muted} mb-4`}>{t('statsGamesCaption')}</p>
        <GamesTable games={games} f={f} />
      </section>

      <section className={card}>
        <h3 className={`${sectionTitle} mb-4`}>{t('statsFeedbackTitle')}</h3>
        <FeedbackSummary feedback={report.feedback} f={f} />
      </section>

      <section className={card}>
        <h3 className={`${sectionTitle} mb-2`}>{t('statsVisitsTitle')}</h3>
        <p className="text-neutral-800">{t('statsVisitsBody')}</p>
        <div className="flex flex-wrap gap-3 mt-4">
          <a className={`${secondaryButton} inline-flex items-center`} href={VERCEL_ANALYTICS.app} target="_blank" rel="noopener noreferrer">{t('statsVisitsApp')}</a>
          <a className={`${secondaryButton} inline-flex items-center`} href={VERCEL_ANALYTICS.site} target="_blank" rel="noopener noreferrer">{t('statsVisitsSite')}</a>
        </div>
        <p className={`${muted} mt-3`}>{t('statsVisitsNote')}</p>
      </section>

      <p className="text-sm text-neutral-700 max-w-3xl">{t('statsFootnote')}</p>
    </div>
  );
}

function Tile({ label, value, note }) {
  return (
    <div className={card}>
      <p className="text-sm font-semibold text-neutral-800">{label}</p>
      <p className="font-body font-semibold text-ink text-3xl leading-tight mt-1">{value}</p>
      {note && <p className={`${muted} mt-1`}>{note}</p>}
    </div>
  );
}

function Figure({ label, value, note }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-neutral-700">{label}</dt>
      <dd className="font-semibold text-ink text-2xl">{value}</dd>
      {note && <dd className="text-sm text-neutral-700">{note}</dd>}
    </div>
  );
}

function Share({ label, value, total, f }) {
  const { t } = useTranslation();
  const percent = total ? Math.round((value / total) * 100) : 0;
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-neutral-800">{label}</span>
        <span className="shrink-0 text-sm text-neutral-700">
          <strong className="text-ink text-base">{f.pct(value, total)}</strong> · {t('statsUsageShare', { value: f.n(value), total: f.n(total) })}
        </span>
      </div>
      <div className="h-2 rounded-full bg-terra-200 mt-1.5 overflow-hidden" aria-hidden="true">
        <div className="h-full rounded-full bg-terra-700" style={{ width: `${percent}%` }} />
      </div>
    </li>
  );
}

// Clean axis maximum: 1, 2, 5, 10, 20, 50...
function niceMax(value) {
  if (value <= 1) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find(m => m * power >= value);
  return step * power;
}

const PLOT = 144;

function WeeklyChart({ weeks, f }) {
  const { t } = useTranslation();
  const [active, setActive] = useState(weeks.length - 1);
  const top = niceMax(Math.max(...weeks.map(w => w.polls)));
  const peak = weeks.reduce((best, w, i) => (w.polls > weeks[best].polls ? i : best), 0);
  const current = weeks[active];
  const empty = weeks.every(w => w.polls === 0);

  return (
    <figure>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-neutral-800 mb-3">
        <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-[2px] bg-terra-700" aria-hidden="true" />{t('statsLegendLocked')}</span>
        <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-[2px] bg-gold" aria-hidden="true" />{t('statsLegendOpen')}</span>
      </div>
      <p className="text-sm text-neutral-800 min-h-15 sm:min-h-5 mb-2" aria-live="polite" data-testid="stats-readout">
        <strong className="text-ink">{t('statsWeekOf', { date: f.week(current.week) })}</strong>
        {': '}
        {t('statsColPolls')} {f.n(current.polls)} · {t('statsColLocked')} {f.n(current.lockedIn)} · {t('statsColVoters')} {f.n(current.voters)} · {t('statsColAccounts')} {f.n(current.newAccounts)}
      </p>
      <div className="flex gap-2">
        <div className="relative w-6 shrink-0 text-xs text-neutral-700 tabular-nums" style={{ height: PLOT }} aria-hidden="true">
          <span className="absolute right-0 top-0 -translate-y-1/2">{f.n(top)}</span>
          <span className="absolute right-0 bottom-0 translate-y-1/2">0</span>
        </div>
        <div className="relative flex-1 min-w-0">
          <div className="absolute inset-x-0 top-0 border-t border-neutral-400/70" aria-hidden="true" />
          <div className="relative flex items-end border-b border-neutral-500" style={{ height: PLOT }}>
            {weeks.map((week, i) => {
              // Segment heights in px; a 2px surface gap separates the two parts
              const height = Math.round((week.polls / top) * (PLOT - 4));
              const locked = Math.min(week.lockedIn, week.polls);
              const open = week.polls - locked;
              const gap = locked > 0 && open > 0 ? 2 : 0;
              const lockedHeight = locked > 0 ? Math.max(Math.round((locked / week.polls) * height), 2) : 0;
              const openHeight = open > 0 ? Math.max(height - lockedHeight - gap, 2) : 0;
              const showLabel = week.polls > 0 && (i === weeks.length - 1 || i === peak);
              return (
                <button
                  key={week.week}
                  type="button"
                  className={`relative flex-1 h-full flex flex-col justify-end items-center rounded-t focus-visible:outline-2 focus-visible:outline-terra-700 ${i === active ? 'bg-ink/5' : ''}`}
                  onPointerEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onClick={() => setActive(i)}
                  aria-label={`${t('statsWeekOf', { date: f.week(week.week) })}: ${t('statsColPolls')} ${week.polls}, ${t('statsColLocked')} ${locked}`}
                  aria-pressed={i === active}
                >
                  {showLabel && <span className="text-xs font-semibold text-ink mb-0.5 tabular-nums">{f.n(week.polls)}</span>}
                  <span className="flex flex-col w-3/5 max-w-6" aria-hidden="true">
                    {open > 0 && <span className="block bg-gold rounded-t" style={{ height: openHeight, marginBottom: gap }} />}
                    {locked > 0 && <span className={`block bg-terra-700 ${open > 0 ? '' : 'rounded-t'}`} style={{ height: lockedHeight }} />}
                  </span>
                </button>
              );
            })}
            {empty && <p className="absolute inset-0 flex items-center justify-center text-sm text-neutral-700">{t('statsNoPollsYet')}</p>}
          </div>
          <div className="flex mt-1.5 text-xs text-neutral-700" aria-hidden="true">
            {weeks.map((week, i) => (
              // Equal slots that never grow with their text; the label
              // overflows its slot evenly (the last one leftwards, so it
              // stays inside the card). Phones show every third week.
              <span key={week.week} className={`flex-1 min-w-0 flex whitespace-nowrap ${i === weeks.length - 1 ? 'justify-end' : 'justify-center'} ${(weeks.length - 1 - i) % 3 === 0 ? '' : 'invisible sm:visible'}`}>
                {f.week(week.week)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-semibold text-terra-700 hover:text-terra-800">{t('statsShowTable')}</summary>
        <div className="overflow-x-auto mt-2">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-neutral-700 border-b border-neutral-400">
                <th scope="col" className="py-1.5 pr-3 font-semibold">{t('statsColWeek')}</th>
                <th scope="col" className="py-1.5 pr-3 font-semibold text-right">{t('statsColPolls')}</th>
                <th scope="col" className="py-1.5 pr-3 font-semibold text-right">{t('statsColLocked')}</th>
                <th scope="col" className="py-1.5 pr-3 font-semibold text-right">{t('statsColVoters')}</th>
                <th scope="col" className="py-1.5 font-semibold text-right">{t('statsColAccounts')}</th>
              </tr>
            </thead>
            <tbody>
              {[...weeks].reverse().map(week => (
                <tr key={week.week} className="border-b border-neutral-300 last:border-0">
                  <th scope="row" className="py-1.5 pr-3 font-normal text-left text-neutral-800 whitespace-nowrap">{f.week(week.week)}</th>
                  <td className="py-1.5 pr-3 text-right">{f.n(week.polls)}</td>
                  <td className="py-1.5 pr-3 text-right">{f.n(week.lockedIn)}</td>
                  <td className="py-1.5 pr-3 text-right">{f.n(week.voters)}</td>
                  <td className="py-1.5 text-right">{f.n(week.newAccounts)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

// Feature 35: anonymous one-tap answers from voters and organizers
function FeedbackSummary({ feedback, f }) {
  const { t } = useTranslation();
  const counts = feedback?.counts ?? { voter: { up: 0, down: 0 }, organizer: { yes: 0, maybe: 0, no: 0 } };
  const recent = feedback?.recent ?? [];
  const label = { up: 'feedbackVoterYes', down: 'feedbackVoterNo', yes: 'feedbackOrgYes', maybe: 'feedbackOrgMaybe', no: 'feedbackOrgNo' };
  const total = Object.values(counts.voter).concat(Object.values(counts.organizer)).reduce((a, b) => a + b, 0);
  if (!total && !recent.length) return <p className="text-neutral-800" data-testid="stats-feedback">{t('statsFeedbackNone')}</p>;
  return (
    <div data-testid="stats-feedback" className="space-y-5">
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
        <div>
          <p className="text-sm font-semibold text-neutral-800">{t('statsFeedbackVoters')}</p>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 mt-2">
            {Object.entries(counts.voter).map(([answer, n]) => <Figure key={answer} label={t(label[answer])} value={f.n(n)} />)}
          </dl>
        </div>
        <div>
          <p className="text-sm font-semibold text-neutral-800">{t('statsFeedbackOrganizers')}</p>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 mt-2">
            {Object.entries(counts.organizer).map(([answer, n]) => <Figure key={answer} label={t(label[answer])} value={f.n(n)} />)}
          </dl>
        </div>
      </div>
      {recent.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-neutral-800 mb-2">{t('statsFeedbackComments')}</p>
          <ul className="space-y-2">
            {recent.map((entry, i) => (
              <li key={`${entry.day}-${i}`} className="bg-ground rounded-md p-3">
                <p className="text-ink break-words">{entry.comment}</p>
                <p className="text-xs text-neutral-700 mt-1">
                  {entry.day} · {t(entry.kind === 'voter' ? 'statsFeedbackVoterKind' : 'statsFeedbackOrgKind')} · {t(label[entry.answer])} · {entry.lang.toUpperCase()}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function GamesTable({ games, f }) {
  const { t } = useTranslation();
  if (!games.length) return <p className="text-neutral-800">{t('statsGamesEmpty')}</p>;
  const most = Math.max(...games.map(g => g.polls), 1);
  return (
    <table className="w-full text-sm" data-testid="stats-games">
      <thead>
        <tr className="text-left text-neutral-700 border-b border-neutral-400">
          <th scope="col" className="py-1.5 pr-2 font-semibold w-8">#</th>
          <th scope="col" className="py-1.5 pr-3 font-semibold">{t('statsColGame')}</th>
          <th scope="col" className="py-1.5 pr-3 font-semibold w-1/4 sm:w-2/5">{t('statsColPolls')}</th>
          <th scope="col" className="py-1.5 font-semibold text-right">{t('statsColVotes')}</th>
        </tr>
      </thead>
      <tbody>
        {games.map((game, i) => (
          <tr key={`${game.title}-${i}`} className="border-b border-neutral-300 last:border-0 align-middle">
            <td className="py-2 pr-2 text-neutral-700 tabular-nums">{i + 1}</td>
            <td className="py-2 pr-3 text-ink font-semibold break-words">
              {game.url
                ? <a href={game.url} target="_blank" rel="noopener noreferrer" className="underline decoration-neutral-500 hover:text-terra-700" aria-label={t('statsGameLink', { title: game.title })}>{game.title}</a>
                : game.title}
            </td>
            <td className="py-2 pr-3">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0" aria-hidden="true">
                  <div className="h-2.5 bg-terra-700 rounded-r" style={{ width: `${Math.max((game.polls / most) * 100, 4)}%` }} />
                </div>
                <span className="shrink-0 tabular-nums text-ink font-semibold">{f.n(game.polls)}</span>
              </div>
            </td>
            <td className="py-2 text-right tabular-nums text-neutral-800">{f.n(game.votes)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
