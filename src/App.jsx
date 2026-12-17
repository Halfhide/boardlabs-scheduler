import { lazy, Suspense, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import CreatePoll from './components/CreatePoll/CreatePoll';
import PollView from './components/PollView/PollView';
import LanguageProvider from './i18n/LanguageProvider';
import AuthProvider from './auth/AuthProvider';
import TransferPanel from './auth/TransferPanel';
import { useTranslation } from './i18n/useTranslation';
import OfflineBanner from './components/shared/OfflineBanner';
import AccountMenu from './components/shared/AccountMenu';
import Logo from './components/shared/Logo';
import PrivacyPage from './components/shared/PrivacyPage';
import DonateButton from './components/shared/DonateButton';
import LegacyHostNotice from './components/shared/LegacyHostNotice';
import LegacyHome from './components/CreatePoll/LegacyHome';
import { isLegacyHost } from './legacyHost';
import { IvyDefs, IvyEdge, IvyRunner } from './ivy/Ivy';

// The private usage stats page (feature 26) loads on demand, so the
// app everyone else uses does not carry its code
const StatsPage = lazy(() => import('./components/Stats/StatsPage'));

// The page regrows from the toggle when the language changes (feature
// 28): a same-document view transition where the browser supports it
function regrowTo(event, apply) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce) {
    apply();
    return;
  }
  const r = event.currentTarget.getBoundingClientRect();
  const root = document.documentElement;
  root.style.setProperty('--vt-x', `${Math.round(((r.left + r.width / 2) / window.innerWidth) * 100)}%`);
  root.style.setProperty('--vt-y', `${Math.round(((r.top + r.height / 2) / window.innerHeight) * 100)}%`);
  document.startViewTransition(() => flushSync(apply));
}

function LanguageToggle() {
  const { lang, setLang } = useTranslation();

  const button = (value, label) => (
    <button
      onClick={(e) => { if (value !== lang) regrowTo(e, () => setLang(value)); }}
      aria-pressed={lang === value}
      className={`relative px-2.5 py-1 text-xs font-semibold transition-colors first:rounded-l-full last:rounded-r-full after:absolute after:inset-x-0 after:-inset-y-2.5 ${
        lang === value
          ? 'bg-terra text-ground'
          : 'bg-surface text-neutral-700 hover:bg-ink/5'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="inline-flex rounded-full border border-neutral-400">
      {button('en', 'EN')}
      {button('pl', 'PL')}
    </div>
  );
}

// SEO plumbing (feature 19): the marketing site at
// www.meepletime.today is the ranking surface, so the app root
// canonicals there; /privacy is the one app page meant to be
// indexed (vercel.json exempts it from the X-Robots-Tag noindex)
// and self-canonicals. Other routes (polls) carry no canonical.
const CANONICALS = {
  '/': 'https://www.meepletime.today/',
  '/privacy': 'https://app.meepletime.today/privacy'
};

function RouteHead() {
  const { pathname } = useLocation();
  const { t } = useTranslation();

  useEffect(() => {
    const href = CANONICALS[pathname];
    let link = document.head.querySelector('link[rel="canonical"]');
    if (href) {
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', 'canonical');
        document.head.appendChild(link);
      }
      link.setAttribute('href', href);
    } else if (link) {
      link.remove();
    }

    // Localized document titles; poll pages start from the brand
    // title and PollView swaps in the poll's own title once loaded
    if (pathname === '/') document.title = t('appTitle');
    else if (pathname === '/privacy') document.title = t('privacyDocTitle');
    else document.title = 'MeepleTime';
  }, [pathname, t]);

  return null;
}

function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="max-w-4xl mx-auto px-4 py-8 flex flex-col items-center gap-4">
      <IvyRunner className="relative! block w-full max-w-xl h-16 -mb-2" />
      <DonateButton />
      <p className="text-sm text-neutral-600 flex items-center gap-2">
        <span>MeepleTime</span>
        <span aria-hidden="true">&middot;</span>
        <Link to="/privacy" className="underline hover:text-ink">
          {t('footerPrivacy')}
        </Link>
      </p>
    </footer>
  );
}

function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
      <Router>
        <RouteHead />
        <div className="min-h-screen overflow-x-clip">
          <IvyDefs />
          <OfflineBanner />
          <header className="relative z-20 bg-surface shadow-sm">
            <IvyEdge className="left-0 right-0 -bottom-11 h-14 w-full z-0 overflow-hidden" />
            <div className="relative z-10 max-w-4xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
              <h1 className="leading-none">
                <Link to="/" aria-label="MeepleTime home" className="inline-flex rounded-full">
                  <Logo />
                </Link>
              </h1>
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <LanguageToggle />
                <AccountMenu />
              </div>
            </div>
          </header>

          <main className="max-w-4xl mx-auto px-4 py-8">
            {isLegacyHost() && <LegacyHostNotice />}
            <TransferPanel />
            <Routes>
              <Route path="/" element={isLegacyHost() ? <LegacyHome /> : <CreatePoll />} />
              <Route path="/poll/:pollId" element={<PollView />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/stats" element={<Suspense fallback={null}><StatsPage /></Suspense>} />
            </Routes>
          </main>

          <Footer />
        </div>
      </Router>
      </AuthProvider>
    </LanguageProvider>
  );
}

export default App;
