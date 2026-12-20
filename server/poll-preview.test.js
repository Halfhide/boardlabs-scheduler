import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('firebase-admin/app', () => ({ getApps: () => [{}], initializeApp: vi.fn(), cert: vi.fn() }));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({}) }));
import { appShell, containsLink, pollPath, pollPreviewHandler, previewHtml, resetShellCache, titleLanguage } from './poll-preview.mjs';

const SHELL = `<!doctype html>
<html lang="en">
  <head>
    <meta name="description" content="MeepleTime: create a poll." />
    <meta property="og:site_name" content="MeepleTime" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="MeepleTime" />
    <meta property="og:description" content="Vote on the date for our next board game night. One link, no accounts." />
    <meta name="twitter:title" content="MeepleTime" />
    <meta name="twitter:description" content="Vote on the date for our next board game night. One link, no accounts." />
    <title>MeepleTime</title>
    <script type="module" src="/assets/index-abc.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`;

const db = (polls) => ({ doc: vi.fn((path) => ({ get: async () => (path in polls ? { exists: true, data: () => polls[path] } : { exists: false }) })) });
const shellFetch = vi.fn(async () => ({ ok: true, text: async () => SHELL }));
const response = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, end: vi.fn() });
beforeEach(() => { resetShellCache(); shellFetch.mockClear(); });

it('guesses Polish from Polish letters or common words, English otherwise', () => {
  expect(titleLanguage('Przedświąteczne granko')).toBe('pl');
  expect(titleLanguage('Planszowki w piatek')).toBe('pl');
  expect(titleLanguage('Planszówki w codelabs - Haloween edition')).toBe('pl');
  expect(titleLanguage('Poker night')).toBe('en');
  expect(titleLanguage('Game night in January')).toBe('en');
  expect(titleLanguage('Can I bring a friend?')).toBe('en');
});

it('treats titles with a web address as link spam and keeps the generic preview', () => {
  for (const spam of ['https://copypastesymbolshub.com/ \u2014 Board game night: pick a date', 'www.example.org game night', 'Cheap pills at pills-shop.xyz', 'visit example.com now'])
    expect(containsLink(spam)).toBe(true);
  for (const fine of ['Catan 2.0 night', 'Mr. Jack and friends', 'Planszówki w piątek', 'Board Game December', 'Game Night(s) 14 - 31 December'])
    expect(containsLink(fine)).toBe(false);
  const html = previewHtml(SHELL, { title: 'https://copypastesymbolshub.com/ Board game night', pollUrl: 'https://app.meepletime.today/poll/v2_x' });
  expect(html).toContain('<meta property="og:title" content="MeepleTime" />');
  expect(html).toContain('<title>MeepleTime</title>');
  expect(html).not.toContain('copypastesymbolshub');
});

it('accepts only real poll id shapes', () => {
  expect(pollPath('v2_AbCdEfGhIjKlMnOp')).toBe('pollsV2/v2_AbCdEfGhIjKlMnOp');
  expect(pollPath('RjwDCzmNa8')).toBe('polls/RjwDCzmNa8');
  expect(pollPath('../secrets')).toBeNull();
  expect(pollPath('v2_')).toBeNull();
  expect(pollPath('')).toBeNull();
});

it('puts the escaped poll title into the title and preview tags and keeps the app', () => {
  const html = previewHtml(SHELL, { title: 'Friday <b>"games"</b>', pollUrl: 'https://app.meepletime.today/poll/v2_x' });
  expect(html).toContain('<title>Vote: Friday &lt;b&gt;&quot;games&quot;&lt;/b&gt; · MeepleTime</title>');
  expect(html).toContain('<meta property="og:title" content="Vote: Friday &lt;b&gt;&quot;games&quot;&lt;/b&gt; · MeepleTime" />');
  expect(html).toContain('<meta name="twitter:title" content="Vote: Friday');
  expect(html).toContain('<meta property="og:description" content="Vote on the dates and the game for this board game night. One link, no accounts." />');
  expect(html).toContain('<meta property="og:url" content="https://app.meepletime.today/poll/v2_x" />');
  expect(html).toContain('<meta property="og:locale" content="en_US" />');
  expect(html).toContain('<script type="module" src="/assets/index-abc.js"></script>');
  expect(html).not.toContain('<b>');
});

it('writes the preview in Polish for a Polish title', () => {
  const html = previewHtml(SHELL, { title: 'Przedświąteczne granko', pollUrl: 'https://app.meepletime.today/poll/v2_x' });
  expect(html).toContain('<meta property="og:title" content="Głosowanie: Przedświąteczne granko · MeepleTime" />');
  expect(html).toContain('Zagłosuj na termin i grę na ten wieczór planszówkowy. Jeden link, bez zakładania konta.');
  expect(html).toContain('<meta property="og:locale" content="pl_PL" />');
});

it('answers a preview robot with the poll title, cacheable and not indexable', async () => {
  const res = response();
  const store = db({ 'pollsV2/v2_AbCdEfGhIjKlMnOp': { title: 'Poker night' } });
  await pollPreviewHandler({ method: 'GET', query: { id: 'v2_AbCdEfGhIjKlMnOp' } }, res, { db: store, fetchImpl: shellFetch });
  expect(res.statusCode).toBe(200);
  expect(res.headers['Content-Type']).toBe('text/html; charset=utf-8');
  expect(res.headers['X-Robots-Tag']).toBe('noindex');
  expect(res.headers['Cache-Control']).toBe('public, max-age=0, s-maxage=300');
  expect(res.end.mock.calls[0][0]).toContain('content="Vote: Poker night · MeepleTime"');
  expect(store.doc).toHaveBeenCalledWith('pollsV2/v2_AbCdEfGhIjKlMnOp');
});

it('reads legacy polls too', async () => {
  const res = response();
  await pollPreviewHandler({ method: 'GET', query: { id: 'RjwDCzmNa8' } }, res, { db: db({ 'polls/RjwDCzmNa8': { title: 'Gramy w sobotę' } }), fetchImpl: shellFetch });
  expect(res.end.mock.calls[0][0]).toContain('Głosowanie: Gramy w sobotę · MeepleTime');
});

it('keeps the generic preview for unknown or invalid polls, without touching the database for invalid ids', async () => {
  const store = db({});
  const missing = response();
  await pollPreviewHandler({ method: 'GET', query: { id: 'v2_unknownPoll123' } }, missing, { db: store, fetchImpl: shellFetch });
  expect(missing.end.mock.calls[0][0]).toContain('<meta property="og:title" content="MeepleTime" />');
  const invalid = response();
  store.doc.mockClear();
  await pollPreviewHandler({ method: 'GET', query: { id: '../../x' } }, invalid, { db: store, fetchImpl: shellFetch });
  expect(store.doc).not.toHaveBeenCalled();
  expect(invalid.end.mock.calls[0][0]).toContain('<meta property="og:url" content="https://app.meepletime.today/" />');
});

it('still answers with tags when the database read fails', async () => {
  const res = response();
  const broken = { doc: () => ({ get: async () => { throw new Error('down'); } }) };
  await pollPreviewHandler({ method: 'GET', query: { id: 'v2_AbCdEfGhIjKlMnOp' } }, res, { db: broken, fetchImpl: shellFetch });
  expect(res.statusCode).toBe(200);
  expect(res.end.mock.calls[0][0]).toContain('<meta property="og:title" content="MeepleTime" />');
});

it('falls back to a minimal page when the app shell cannot be fetched, and caches a good shell', async () => {
  const failing = vi.fn(async () => { throw new Error('offline'); });
  expect(await appShell(failing)).toContain('<meta property="og:image" content="https://app.meepletime.today/og-card.png" />');
  expect(await appShell(shellFetch, 1000)).toBe(SHELL);
  expect(await appShell(shellFetch, 2000)).toBe(SHELL);
  expect(shellFetch).toHaveBeenCalledTimes(1);
  expect(await appShell(failing, 1000 + 6 * 60 * 1000)).toBe(SHELL);
});

it('refuses methods other than GET and HEAD', async () => {
  const res = response();
  await pollPreviewHandler({ method: 'POST', query: { id: 'v2_AbCdEfGhIjKlMnOp' } }, res, { db: db({}), fetchImpl: shellFetch });
  expect(res.statusCode).toBe(405);
});
