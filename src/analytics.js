// Vercel Web Analytics for the app (feature 26), the same cookie-free
// page counter the website has used since feature 25. Before anything is
// sent, every page address is reduced to its route:
// - poll links become /poll/[id], so poll addresses never leave the app
// - query strings and fragments are dropped (email sign-in links carry
//   one-time codes in the query)
// - the private /stats page is not counted at all
// Loads only on the production host: local, emulator and preview builds
// never request the script (it exists only where Analytics is enabled).

// The old address counts too while it still serves polls (feature 29)
export const ANALYTICS_HOSTS = ['app.meepletime.today', 'app.meppletime.today'];

export function maskPageview(event) {
  let url;
  try { url = new URL(event.url); } catch { return null; }
  if (url.pathname === '/stats' || url.pathname.startsWith('/stats/')) return null;
  const path = url.pathname.replace(/^\/poll\/[^/]+/, '/poll/[id]');
  return { ...event, url: `${url.origin}${path}` };
}

export function startAnalytics() {
  if (typeof window === 'undefined' || !ANALYTICS_HOSTS.includes(window.location.hostname)) return;
  window.va = window.va || function (...params) { (window.vaq = window.vaq || []).push(params); };
  window.va('beforeSend', maskPageview);
  if (document.querySelector('script[src="/_vercel/insights/script.js"]')) return;
  const script = document.createElement('script');
  script.src = '/_vercel/insights/script.js';
  script.defer = true;
  document.head.appendChild(script);
}
