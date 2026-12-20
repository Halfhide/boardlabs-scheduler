// Usage stats (feature 26) against the local emulators: who may read the
// stats API, what it counts, and the private /stats page at desktop and
// phone width in both languages, including the empty, error and
// not-found states. Synthetic data only; everything is wiped at the end.
import { closeTestBrowser } from './close-test-browser.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, createUserWithEmailAndPassword } from 'firebase/auth';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb, adminAuth, closeService } from './admin.mjs';
const require = createRequire(new URL('../../package.json', import.meta.url));
const puppeteer = require('puppeteer-core');

const ADMIN = 'stats-admin@example.test';
process.env.STATS_ADMIN_EMAILS = `someone-else@example.test, ${ADMIN.toUpperCase()}`;
const children = [
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { cwd: process.cwd(), stdio: 'ignore', env: { ...process.env } }),
  spawn(process.execPath, ['tests/security/http.mjs'], { stdio: 'ignore', env: { ...process.env } }),
];
const base = 'http://127.0.0.1:15173';
const api = 'http://127.0.0.1:15175/api/stats';
const out = 'tests/results/stats';
const checks = [], shots = [], issues = [];
const pass = name => { checks.push(name); console.log(`PASS: ${name}`); };
let browser;

async function clientUser(name, { anonymous = false, verified = true } = {}) {
  const auth = getAuth(initializeApp({ projectId: 'demo-meppletime-local', apiKey: 'fake-key' }, name));
  connectAuthEmulator(auth, 'http://127.0.0.1:19099', { disableWarnings: true });
  if (anonymous) await signInAnonymously(auth);
  else await createUserWithEmailAndPassword(auth, `${name}@example.test`, 'Synthetic-password-123!');
  if (!anonymous && verified) await adminAuth.updateUser(auth.currentUser.uid, { emailVerified: true });
  return auth.currentUser.getIdToken(true);
}
const get = (token, init = {}) => fetch(api, { ...init, headers: token ? { authorization: `Bearer ${token}` } : {} });

function monitor(page, label) {
  page.on('console', m => { if (m.type() === 'error') issues.push({ label, kind: 'console', text: m.text() }); });
  page.on('pageerror', e => issues.push({ label, kind: 'pageerror', text: e.message }));
  page.on('requestfailed', r => issues.push({ label, kind: 'requestfailed', url: r.url(), text: r.failure()?.errorText }));
  page.on('response', r => { if (r.status() >= 400) issues.push({ label, kind: 'http', url: r.url(), status: r.status() }); });
}
async function newPage(label) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  monitor(page, label);
  await page.setRequestInterception(true);
  page.on('request', r => {
    const url = new URL(r.url());
    // Same allowance as the other browser suites: Google's sign-in library
    const googleLibrary = r.resourceType() === 'script' && url.origin === 'https://apis.google.com'
      && (url.pathname === '/js/api.js' || url.pathname.startsWith('/_/scs/'));
    if (['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) || googleLibrary) r.continue();
    else { issues.push({ label, kind: 'blocked-external', url: url.origin + url.pathname }); r.abort(); }
  });
  return page;
}
async function clickText(page, text) {
  await page.waitForSelector('#splash', { hidden: true });
  await page.waitForFunction(text => [...document.querySelectorAll('button,summary')].some(b => b.textContent.trim() === text && !b.disabled), {}, text);
  const handle = await page.evaluateHandle(text => [...document.querySelectorAll('button,summary')].find(b => b.textContent.trim() === text), text);
  await handle.asElement().click();
  await handle.dispose();
}
async function fill(page, selector, value) {
  await page.$eval(selector, (el, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}
async function emailSignIn(page, email) {
  await clickText(page, 'Sign in');
  await page.waitForSelector('#signin-email');
  await fill(page, '#signin-email', email);
  await clickText(page, 'Send sign-in link');
  await page.waitForFunction(() => document.body.innerText.includes('Check your inbox'));
  const codes = await (await fetch('http://127.0.0.1:19099/emulator/v1/projects/demo-meppletime-local/oobCodes')).json();
  const entry = codes.oobCodes.filter(c => c.email === email).at(-1);
  await page.goto(`${base}${new URL(page.url()).pathname}?${new URL(entry.oobLink).searchParams}`);
  await page.waitForFunction(() => !location.search.includes('oobCode') && !document.querySelector('.fixed.inset-0'));
  await page.waitForSelector('#splash', { hidden: true });
}
async function shot(page, label) {
  await page.waitForSelector('#splash', { hidden: true });
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390]) {
    await page.setViewport({ width, height: width === 1440 ? 900 : 844 });
    await new Promise(r => setTimeout(r, 150));
    const metrics = await page.evaluate(() => ({
      language: document.documentElement.lang,
      title: document.title,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      clipped: [...document.querySelectorAll('[data-testid="stats-page"] *')].filter(e => {
        const s = getComputedStyle(e);
        return e.children.length === 0 && e.textContent.trim() && (s.overflowX === 'hidden' || s.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 1;
      }).map(e => e.textContent),
    }));
    assert.equal(metrics.language, label.endsWith('-pl') ? 'pl' : 'en', label);
    assert.equal(metrics.overflow, 0, `${label} ${width} scrolls sideways`);
    assert.deepEqual(metrics.clipped, [], `${label} ${width} clips text`);
    const file = `${out}/${label}-${width}.png`;
    await page.screenshot({ path: file, fullPage: true });
    shots.push({ label, width, file, ...metrics });
  }
}

function day(offsetDays) { return Timestamp.fromMillis(Date.now() + offsetDays * 86400000); }
const vote = (uid, response = 'yes') => ({ id: `v-${uid}`, uid, voterId: uid, voterName: `Synthetic ${uid}`, response, guests: 0 });
async function seed() {
  await adminAuth.createUser({ uid: 'org-1', email: 'org-1@example.test', password: 'Synthetic-password-123!' });
  await adminAuth.createUser({ uid: 'org-guest' });
  const bgg = id => `https://boardgamegeek.com/boardgame/${id}/synthetic`;
  const polls = {
    'pollsV2/v2_statsseed0000001': { schemaVersion: 2, id: 'v2_statsseed0000001', ownerUid: 'org-1', title: 'Synthetic stats poll one', createdAt: day(0), closed: false,
      finalizedDateId: 'date0', deadline: day(3),
      dates: [{ id: 'date0', date: '2027-01-08', votes: ['a', 'b', 'c', 'd'].map(u => vote(u)), comments: [{ id: 'c1', uid: 'a', text: 'Synthetic' }, { id: 'c2', uid: 'b', text: 'Synthetic' }] }],
      games: [{ id: 'g1', title: 'Wingspan', url: bgg(266192), votes: [{ uid: 'a' }, { uid: 'b' }, { uid: 'c' }] }, { id: 'g2', title: 'Cascadia', url: bgg(295947), votes: [{ uid: 'd' }] }] },
    'pollsV2/v2_statsseed0000002': { schemaVersion: 2, id: 'v2_statsseed0000002', ownerUid: 'org-guest', title: 'Synthetic stats poll two', createdAt: day(0), closed: false,
      dates: [{ id: 'date0', date: '2027-01-10', votes: [vote('a'), vote('e', 'maybe')], comments: [] }],
      games: [{ id: 'g1', title: 'Wingspan (2019)', url: bgg(266192), votes: [{ uid: 'a' }, { uid: 'e' }] },
        { id: 'g3', title: 'A very long home-made party game name that keeps going and going to test wrapping', url: '', votes: [{ uid: 'e' }] }] },
    'pollsV2/v2_statsseed0000003': { schemaVersion: 2, id: 'v2_statsseed0000003', ownerUid: 'org-1', title: 'Synthetic stats poll three', createdAt: day(-7), closed: false,
      finalizedDateId: 'date0', minPlayers: 3, maxPlayers: 5,
      dates: [{ id: 'date0', date: '2026-12-12', votes: ['a', 'b', 'f'].map(u => vote(u)), comments: [] }],
      games: [{ id: 'g2', title: 'Cascadia', url: bgg(295947), votes: [{ uid: 'a' }, { uid: 'b' }] }] },
    'polls/statsseed4': { id: 'statsseed4', title: 'Synthetic legacy poll', createdAt: day(-22), closed: true, creatorToken: 'synthetic-token',
      dates: [{ id: 'd', date: '2026-11-30', votes: [{ id: 'l1', voterId: 'browser-1', voterName: 'Synthetic', response: 'yes' }], comments: [] }] },
    '_statsWeeks/2025-06-02': { week: '2025-06-02', polls: 4, lockedIn: 2, threePlus: 2, voters: 12, votes: 20, comments: 3, gameSuggestions: 3, gameVotes: 9,
      withGames: 2, withDeadline: 1, withLimits: 1, withComments: 2, games: [{ key: 't:catan', title: 'Catan', url: null, polls: 3, votes: 7 }] },
  };
  for (const [path, value] of Object.entries(polls)) await adminDb.doc(path).set(value);
  // Feature 35: anonymous feedback answers
  for (const entry of [
    { kind: 'voter', answer: 'up', comment: '', lang: 'en', followUp: false, createdAt: new Date(Date.now() - 3600000) },
    { kind: 'voter', answer: 'up', comment: 'Synthetic: voting took ten seconds', lang: 'en', followUp: true, createdAt: new Date(Date.now() - 3000000) },
    { kind: 'voter', answer: 'down', comment: '', lang: 'pl', followUp: false, createdAt: new Date(Date.now() - 2000000) },
    { kind: 'organizer', answer: 'yes', comment: 'Synthetic: please add reminders', lang: 'en', followUp: false, createdAt: new Date(Date.now() - 1000000) },
  ]) await adminDb.collection('_feedback').add(entry);
}

try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base)).ok && (await fetch(api)).status === 404) break; } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 100));
  }
  await mkdir(out, { recursive: true });
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
    args: ['--disable-background-networking', '--no-first-run'] });

  const admin = await clientUser('stats-admin');
  const unverifiedAdmin = await clientUser('stats-admin-unverified', { verified: false });
  const stranger = await clientUser('stats-stranger');
  const guest = await clientUser('stats-guest', { anonymous: true });
  assert.equal((await get(null)).status, 404);
  assert.equal((await get('not-a-token')).status, 404);
  assert.equal((await get(stranger)).status, 404);
  assert.equal((await get(guest)).status, 404);
  assert.equal((await get(unverifiedAdmin)).status, 404);
  assert.equal((await get(admin, { method: 'POST' })).status, 405);
  const empty = await get(admin);
  assert.equal(empty.status, 200);
  assert.equal(empty.headers.get('cache-control'), 'no-store');
  const emptyReport = await empty.json();
  assert.equal(emptyReport.totals.polls, 0);
  assert.equal(emptyReport.weeks.length, 12);
  pass('Only a verified listed account reads the stats; strangers, guests, unverified emails and bad tokens get the same 404');

  // The browser signs in by email link as the listed admin (the emulator marks the email verified)
  const page = await newPage('admin');
  await page.goto(`${base}/stats?lang=en`);
  await page.waitForSelector('[data-testid="stats-not-found"]');
  await shot(page, 'signed-out-en');
  assert.equal(await page.evaluate(() => document.title), 'MeepleTime');
  pass('Signed out, /stats looks like any missing page');

  await emailSignIn(page, ADMIN);
  await page.waitForSelector('[data-testid="stats-page"]');
  await page.waitForFunction(() => document.body.innerText.includes('No polls in the last 12 weeks yet.') && document.body.innerText.includes('No games suggested yet.') && document.body.innerText.includes('No feedback yet.'));
  assert.equal(await page.evaluate(() => document.title), 'Usage stats | MeepleTime');
  await shot(page, 'empty-en');
  pass('The admin sees the empty state before any poll exists');

  await seed();
  const report = await (await get(admin)).json();
  assert.deepEqual(
    { polls: report.totals.polls, lockedIn: report.totals.lockedIn, threePlus: report.totals.threePlus, gameSuggestions: report.totals.gameSuggestions },
    { polls: 8, lockedIn: 4, threePlus: 4, gameSuggestions: 8 },
  );
  assert.deepEqual(report.games.map(g => [g.title, g.polls, g.votes]).slice(0, 3), [['Catan', 3, 7], ['Wingspan', 2, 5], ['Cascadia', 2, 3]]);
  assert.equal(report.games[1].url, 'https://boardgamegeek.com/boardgame/266192');
  assert.equal(report.games[3].url, null);
  assert.equal(report.now.people, 7);
  assert.equal(report.now.openPolls, 1);
  assert.deepEqual([report.now.organizers, report.now.organizersWithAccount, report.now.returningOrganizers, report.now.unclaimedPolls], [2, 1, 1, 1]);
  assert.ok(report.now.accounts >= 3 && report.now.guests >= 2);
  assert.equal(report.since, '2025-06-02');
  assert.equal(report.weeks.at(-1).polls, 2);
  const body = JSON.stringify(report);
  assert.deepEqual(report.feedback.counts, { voter: { up: 1, down: 1 }, organizer: { yes: 1, maybe: 0, no: 0 } });
  assert.deepEqual(report.feedback.recent.map(r => r.comment), ['Synthetic: please add reminders', 'Synthetic: voting took ten seconds']);
  for (const secret of ['Synthetic stats poll', 'Synthetic a', 'org-1', 'org-guest', 'synthetic-token', '@example.test']) assert.ok(!body.includes(secret), secret);
  pass('Counts merge stored history with live polls, rank games across BGG titles, and carry no names, titles or ids; feedback counts first answers only and lists the newest comments');

  await clickText(page, 'Refresh');
  await page.waitForFunction(() => document.querySelector('[data-testid="stats-hero"]')?.textContent === '4');
  await page.waitForFunction(() => document.querySelector('[data-testid="stats-games"] tbody tr')?.textContent.includes('Catan'));
  await page.waitForFunction(() => document.querySelector('[data-testid="stats-feedback"]')?.innerText.includes('Synthetic: please add reminders'));
  await shot(page, 'full-en');
  await clickText(page, 'Show these weeks as a table');
  await page.waitForFunction(() => document.querySelector('details[open] table'));
  await page.setViewport({ width: 390, height: 844 });
  const bars = await page.$$('[data-testid="stats-page"] figure button');
  assert.equal(bars.length, 12);
  await bars[10].tap();
  await page.waitForFunction(() => document.querySelector('[data-testid="stats-readout"]').textContent.includes('Polls 1'));
  await shot(page, 'table-en');
  pass('Refresh shows the seeded numbers; tapping a week updates the readout; the table view opens');

  await page.goto(`${base}/stats?lang=pl`);
  await page.waitForFunction(() => document.querySelector('[data-testid="stats-hero"]')?.textContent === '4');
  await page.waitForFunction(() => document.body.innerText.includes('Wieczory z wybranym terminem') && document.body.innerText.includes('z 8 ankiet (50%)') && document.body.innerText.includes('Najnowsze komentarze'));
  assert.equal(await page.evaluate(() => document.title), 'Statystyki | MeepleTime');
  await shot(page, 'full-pl');
  pass('The page is fully Polish with ?lang=pl');

  await page.setRequestInterception(false);
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = (...args) => (args[0] === '/api/stats' ? Promise.resolve(new Response('{}', { status: 500 })) : original(...args));
  });
  await clickText(page, 'Odśwież');
  await page.waitForFunction(() => document.body.innerText.includes('Odświeżenie się nie udało'));
  assert.equal(await page.evaluate(() => document.querySelector('[data-testid="stats-hero"]').textContent), '4');
  await shot(page, 'stale-pl');
  pass('A failed refresh keeps the previous numbers and says so');

  const analytics = issues.filter(i => (i.url || '').includes('/_vercel/'));
  assert.deepEqual(analytics, [], 'the analytics script must not load outside the production host');
  assert.equal(await page.evaluate(() => !!document.querySelector('script[src*="_vercel"]') || 'va' in window), false);
  pass('Outside the production host the app loads no analytics script');
  await page.browserContext().close();

  const strangerPage = await newPage('stranger');
  await strangerPage.goto(`${base}/stats?lang=en`);
  await emailSignIn(strangerPage, 'stats-other@example.test');
  await strangerPage.waitForSelector('[data-testid="stats-not-found"]');
  await shot(strangerPage, 'stranger-en');
  await strangerPage.browserContext().close();
  pass('Another signed-in account sees "page not found"');

  // The only expected HTTP errors are the API's own 404 answers to the signed-out probe and the stranger
  const unexpected = issues.filter(i => !(i.kind === 'http' && i.status === 404 && i.url.endsWith('/api/stats'))
    && !(i.kind === 'console' && /404 \(Not Found\)/.test(i.text) && i.label === 'stranger'));
  await writeFile(`${out}/stats-check.json`, JSON.stringify({ testedAt: new Date().toISOString(), checks, shots, issues }, null, 2) + '\n');
  assert.deepEqual(unexpected, [], 'console errors or failed requests');
  pass('No console errors, failed requests or sideways scrolling on any screen');
  console.log(`Captured ${shots.length} screens in ${out}`);
} catch (error) {
  const pages = browser ? await browser.pages().catch(() => []) : [];
  const text = [];
  for (const context of browser ? browser.browserContexts() : []) {
    for (const p of await context.pages()) text.push({ url: p.url(), body: await p.evaluate(() => document.body.innerText.slice(0, 1500)).catch(e => String(e)) });
  }
  await writeFile(`${out}/stats-check-partial.json`, JSON.stringify({ error: String(error), checks, issues, text, pages: pages.length }, null, 2) + '\n');
  throw error;
} finally {
  await closeTestBrowser(browser);
  for (const child of children) child.kill('SIGTERM');
  await closeService();
  for (const url of ['http://127.0.0.1:18080/emulator/v1/projects/demo-meppletime-local/databases/(default)/documents', 'http://127.0.0.1:19099/emulator/v1/projects/demo-meppletime-local/accounts']) {
    await fetch(url, { method: 'DELETE' });
  }
}
