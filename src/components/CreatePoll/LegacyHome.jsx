import { useAuth } from '../../auth/useAuth';
import { useTranslation } from '../../i18n/useTranslation';
import { newAddressFor } from '../../legacyHost';
import Ivy from '../../ivy/Ivy';
import MyPolls from './MyPolls';

// The start page on the old address: no new polls here (they would get
// old-address links), but the poll list stays so guests find their polls
function LegacyHome() {
  const { t, lang } = useTranslation();
  const { user } = useAuth();
  return (
    <>
      <div className="relative bg-surface rounded-lg shadow-md p-6" data-testid="legacy-home">
        <Ivy piece="corner-c" corner="tr" />
        <h2 className="text-2xl font-bold text-ink mb-2">{t('legacyTitle')}</h2>
        <p className="text-neutral-800">{t('legacyCreateBody')}</p>
        {!user && <p className="text-neutral-800 mt-2">{t('legacyGuest')}</p>}
        <div className="mt-4" />
        <a
          href={newAddressFor('/', lang)}
          className="btn-wood carved inline-flex items-center min-h-11 bg-terra-700 hover:bg-terra-800 text-ground rounded-full px-6 py-3 font-semibold"
        >
          {t('legacyCreateButton')}
        </a>
      </div>
      <MyPolls />
    </>
  );
}

export default LegacyHome;
