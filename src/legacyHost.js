// Rename (feature 29, Dec 2026): "MeppleTime" was a typo and the app now
// lives at app.meepletime.today. The old address keeps serving existing
// poll links until no poll created there is still open (not before
// 16 Jan 2027, see ROADMAP), because a guest's identity, poll list and
// creator controls live in their browser on that address. Meanwhile it
// shows a notice, and new polls are only created on the new address.
// After that, Vercel redirects the old address and this file can go.
import { emulatorMode } from './firebase';

export const LEGACY_HOST = 'app.meppletime.today';
export const APP_ORIGIN = 'https://app.meepletime.today';

// Local browser tests can switch the legacy mode on; production cannot
export function isLegacyHost() {
  if (typeof window === 'undefined') return false;
  if (window.location.hostname === LEGACY_HOST) return true;
  return emulatorMode && window.localStorage.getItem('meepletime-test-legacy-host') === '1';
}

// The same page on the new address, without the query (one-time sign-in
// codes) but keeping the language
export function newAddressFor(pathname, lang) {
  return `${APP_ORIGIN}${pathname}${lang ? `?lang=${lang}` : ''}`;
}
