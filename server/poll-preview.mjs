// Poll link previews (feature 32). Chat apps build a link preview from
// the page's HTML, and the app renders in the browser, so every poll link
// used to preview as plain "MeepleTime". vercel.json sends /poll/<id> to
// this function only for link-preview robots (by user agent); people get
// the app exactly as before. The answer is the app's own index.html with
// the poll title in the title and Open Graph tags, so even a person whose
// browser is mistaken for a robot simply gets the app.
//
// Adam agreed on 18 Dec 2026 that the poll title may show in previews:
// anyone with the link sees it on opening anyway. Poll pages stay noindex.
import { adminDb } from './admin.mjs';

export const APP_ORIGIN = 'https://app.meepletime.today';
const SHELL_URL = `${APP_ORIGIN}/index.html`;
const SHELL_TTL_MS = 5 * 60 * 1000;
const READ_TIMEOUT_MS = 2500;

const V2_ID = /^v2_[A-Za-z0-9_-]{1,61}$/;
const LEGACY_ID = /^[A-Za-z0-9_-]{6,40}$/;

const COPY = {
  en: {
    title: (poll) => `Vote: ${poll} · MeepleTime`,
    description: 'Vote on the dates and the game for this board game night. One link, no accounts.',
    locale: 'en_US'
  },
  pl: {
    title: (poll) => `Głosowanie: ${poll} · MeepleTime`,
    description: 'Zagłosuj na termin i grę na ten wieczór planszówkowy. Jeden link, bez zakładania konta.',
    locale: 'pl_PL'
  }
};
const GENERIC_TITLE = 'MeepleTime: poll for your game night';

// Polls do not store a language, so guess it from the title: Polish
// letters or common Polish game night words mean Polish, else English.
const POLISH_LETTERS = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;
const POLISH_WORDS = /\b(planszow\w*|plansz\w*|granie|granko|gramy|gra|gry|wiecz[oó]r\w*|spotkanie|pi[aą]tek|sobota|niedziela|[sś]wi[eę]t\w*|stycze\w*|luty|grudzie\w*|w|na|ze|dla)\b/i;
export function titleLanguage(title) {
  return POLISH_LETTERS.test(title) || POLISH_WORDS.test(title) ? 'pl' : 'en';
}

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function setMeta(html, attr, name, value) {
  const tag = new RegExp(`(<meta\\s+${attr}="${name}"\\s+content=")[^"]*(")`);
  return tag.test(html) ? html.replace(tag, `$1${value}$2`) : html.replace('</head>', `    <meta ${attr}="${name}" content="${value}" />\n  </head>`);
}

// A title with a web address is most likely link spam (seen 18 Dec
// 2026: a poll titled with a URL). Its preview stays generic, so the
// app never advertises someone else's site in a chat preview.
const LINK_LIKE = /(https?:\/\/|www\.)|\b[a-z0-9-]+\.(com|net|org|info|biz|io|co|xyz|top|site|online|shop|store|ru|pl|de|uk|me|app|dev|link|click|today)\b/i;
export function containsLink(title) {
  return LINK_LIKE.test(title);
}

// Puts the poll into the app's index.html. Without a usable title
// (unknown or unreadable poll, or a title with a web address) the page
// keeps the app's own generic tags.
export function previewHtml(shell, { title, pollUrl }) {
  let html = setMeta(shell, 'property', 'og:url', escapeHtml(pollUrl));
  if (!title || containsLink(title)) return html;
  const copy = COPY[titleLanguage(title)];
  const heading = escapeHtml(copy.title(title));
  const description = escapeHtml(copy.description);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${heading}</title>`);
  for (const [attr, name, value] of [
    ['property', 'og:title', heading],
    ['name', 'twitter:title', heading],
    ['property', 'og:description', description],
    ['name', 'twitter:description', description],
    ['name', 'description', description],
    ['property', 'og:locale', copy.locale]
  ]) html = setMeta(html, attr, name, value);
  return html;
}

// Minimal page in case the app shell cannot be fetched: robots only
// need the tags, and the link still leads a person to the poll.
function fallbackShell() {
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <meta property="og:site_name" content="MeepleTime" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${GENERIC_TITLE}" />
    <meta property="og:image" content="${APP_ORIGIN}/og-card.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <title>${GENERIC_TITLE}</title>
  </head>
  <body><a href="${APP_ORIGIN}/">MeepleTime</a></body>
</html>`;
}

let cachedShell = null;
export async function appShell(fetchImpl = fetch, now = Date.now()) {
  if (cachedShell && now - cachedShell.at < SHELL_TTL_MS) return cachedShell.html;
  try {
    const response = await fetchImpl(SHELL_URL, { redirect: 'error' });
    const html = response.ok ? await response.text() : '';
    if (!html.includes('</head>')) throw new Error('not-html');
    cachedShell = { html, at: now };
    return html;
  } catch {
    return cachedShell?.html ?? fallbackShell();
  }
}
export function resetShellCache() { cachedShell = null; }

export function pollPath(pollId) {
  if (V2_ID.test(pollId)) return `pollsV2/${pollId}`;
  if (LEGACY_ID.test(pollId) && !pollId.startsWith('v2_')) return `polls/${pollId}`;
  return null;
}

export async function pollTitle(pollId, db = adminDb) {
  const path = pollPath(pollId);
  if (!path) return null;
  const read = db.doc(path).get().then((snapshot) => {
    const title = snapshot.exists ? snapshot.data()?.title : null;
    return typeof title === 'string' && title.trim() ? title.trim().slice(0, 100) : null;
  });
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), READ_TIMEOUT_MS).unref?.());
  try {
    return await Promise.race([read, timeout]);
  } catch {
    return null;
  }
}

export async function pollPreviewHandler(req, res, { db = adminDb, fetchImpl = fetch } = {}) {
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    return res.end();
  }
  const pollId = typeof req.query?.id === 'string' ? req.query.id : '';
  const [title, shell] = await Promise.all([pollTitle(pollId, db), appShell(fetchImpl)]);
  const pollUrl = pollPath(pollId) ? `${APP_ORIGIN}/poll/${pollId}` : `${APP_ORIGIN}/`;
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Shared caches may keep a preview for 5 minutes; a renamed poll shows
  // its new title after that.
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300');
  res.end(req.method === 'HEAD' ? undefined : previewHtml(shell, { title, pollUrl }));
}
