import { useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { useTranslation } from '../../i18n/useTranslation';
import { newAddressFor } from '../../legacyHost';

// Shown on the old address only (see src/legacyHost.js)
function LegacyHostNotice() {
  const { t, lang } = useTranslation();
  const { user } = useAuth();
  const { pathname } = useLocation();
  // The start page carries the same message in its own card (LegacyHome)
  if (pathname === '/') return null;

  return (
    <section className="bg-gold-100 border border-gold-300 rounded-lg p-4 sm:p-5 mb-6 text-neutral-900" data-testid="legacy-host-notice">
      <h2 className="text-lg font-bold text-ink mb-1">{t('legacyTitle')}</h2>
      <p>{t('legacyBody')}</p>
      {!user && <p className="mt-2">{t('legacyGuest')}</p>}
      <a
        href={newAddressFor(pathname, lang)}
        className="inline-flex items-center min-h-11 mt-3 border border-neutral-400 bg-surface hover:bg-ground rounded-full px-5 py-2 text-sm font-semibold text-neutral-900"
      >
        {t('legacyOpenHere')}
      </a>
    </section>
  );
}

export default LegacyHostNotice;
