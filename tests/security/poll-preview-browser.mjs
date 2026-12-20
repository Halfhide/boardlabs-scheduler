// Feature 32: voters see a light link to the website, and chat preview
// robots get the poll title from /api/poll-preview (in production
// vercel.json routes them there by user agent; here the function is
// called directly on the local API server).
import { closeTestBrowser } from './close-test-browser.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb, closeService } from './admin.mjs';
const require = createRequire(new URL('../../package.json', import.meta.url));
const puppeteer = require('puppeteer-core');

const children = [
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { cwd: process.cwd(), stdio: 'ignore', env: { ...process.env } }),
  spawn(process.execPath, ['tests/security/http.mjs'], { stdio: 'ignore', env: { ...process.env } }),
];
const base = 'http://127.0.0.1:15173';
const api = 'http://127.0.0.1:15175';
const out = 'tests/results/poll-preview';
const checks = [], shots = [], issues = [];
const pass = name => { checks.push(name); console.log(`PASS: ${name}`); };
let browser;

async function newPage() {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', m => { if (m.type() === 'error') issues.push({ kind: 'console', text: m.text() }); });
  page.on('pageerror', e => issues.push({ kind: 'pageerror', text: e.message }));
  page.on('response', r => { if (r.status() >= 400) issues.push({ kind: 'http', url: r.url(), status: r.status() }); });
  await page.setRequestInterception(true);
  page.on('request', r => {
    const url = new URL(r.url());
    const googleLibrary = r.resourceType() === 'script' && url.origin === 'https://apis.google.com';
    if (['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) || googleLibrary) r.continue();
    else { issues.push({ kind: 'blocked-external', url: url.origin + url.pathname }); r.abort(); }
  });
  return page;
}
async function shot(page, label) {
  await page.waitForSelector('#splash', { hidden: true });
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390]) {
    await page.setViewport({ width, height: width === 1440 ? 900 : 844 });
    await new Promise(r => setTimeout(r, 150));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0, `${label} ${width} scrolls sideways`);
    const file = `${out}/${label}-${width}.png`;
    await page.screenshot({ path: file, fullPage: true });
    shots.push({ label, width, file, overflow });
  }
}
const planOwnLink = page => page.evaluate(() => {
  const link = [...document.querySelectorAll('a')].find(a => a.href.startsWith('https://www.meepletime.today/'));
  return link ? { href: link.getAttribute('href'), text: link.closest('p').innerText, target: link.target, rel: link.rel } : null;
});
const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];

try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 100));
  }
  await mkdir(out, { recursive: true });
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
    args: ['--disable-background-networking', '--no-first-run'] });
  await adminDb.doc('pollsV2/v2_previewpoll00001').set({ schemaVersion: 2, id: 'v2_previewpoll00001', ownerUid: 'synthetic-owner', title: 'Planszówki w piątek',
    createdAt: Timestamp.now(), closed: false, games: [], dates: [{ id: 'date0', date: '2027-01-08', votes: [], comments: [] }] });
  await adminDb.doc('pollsV2/v2_previewpoll00003').set({ schemaVersion: 2, id: 'v2_previewpoll00003', ownerUid: 'synthetic-owner', title: 'https://spam.example.com/ Board game night',
    createdAt: Timestamp.now(), closed: false, games: [], dates: [{ id: 'date0', date: '2027-01-08', votes: [], comments: [] }] });
  await adminDb.doc('pollsV2/v2_previewpoll00002').set({ schemaVersion: 2, id: 'v2_previewpoll00002', ownerUid: 'synthetic-owner', title: 'Friday <games> & "snacks"',
    createdAt: Timestamp.now(), closed: false, games: [], dates: [{ id: 'date0', date: '2027-01-08', votes: [], comments: [] }] });

  const page = await newPage();
  await page.goto(`${base}/poll/v2_previewpoll00002?lang=en`);
  await page.waitForFunction(() => document.body.innerText.includes('Friday <games>'));
  const en = await planOwnLink(page);
  assert.deepEqual(en, { href: 'https://www.meepletime.today/?utm_source=app&utm_medium=poll', text: 'Planning a game night of your own? See how MeepleTime works', target: '_blank', rel: 'noopener' });
  await shot(page, 'poll-en');
  pass('A voter sees "Planning a game night of your own? See how MeepleTime works", linking to the English website in a new tab');

  await page.goto(`${base}/poll/v2_previewpoll00001?lang=pl`);
  await page.waitForFunction(() => document.body.innerText.includes('Planszówki w piątek'));
  const pl = await planOwnLink(page);
  assert.equal(pl.href, 'https://www.meepletime.today/pl/?utm_source=app&utm_medium=poll');
  assert.equal(pl.text, 'Planujesz własny wieczór z planszówkami? Zobacz, jak działa MeepleTime');
  await shot(page, 'poll-pl');
  pass('In Polish the link text is Polish and leads to the Polish website');

  await page.goto(`${base}/privacy?lang=en`);
  await page.waitForFunction(() => document.body.innerText.includes('link preview'));
  pass('The privacy page says chat apps may fetch the poll title for link previews');

  const plPreview = await (await fetch(`${api}/api/poll-preview?id=v2_previewpoll00001`)).text();
  assert.equal(meta(plPreview, 'property', 'og:title'), 'Głosowanie: Planszówki w piątek · MeepleTime');
  assert.equal(meta(plPreview, 'property', 'og:locale'), 'pl_PL');
  assert.equal(meta(plPreview, 'property', 'og:url'), 'https://app.meepletime.today/poll/v2_previewpoll00001');
  assert.match(plPreview, /<title>Głosowanie: Planszówki w piątek · MeepleTime<\/title>/);
  assert.match(plPreview, /<script type="module" src="\/src\/main.jsx"><\/script>/, 'the answer is still the app');
  pass('A chat preview robot gets the Polish poll title in the title and preview tags, inside the normal app page');

  const enResponse = await fetch(`${api}/api/poll-preview?id=v2_previewpoll00002`);
  const enPreview = await enResponse.text();
  assert.equal(meta(enPreview, 'property', 'og:title'), 'Vote: Friday &lt;games&gt; &amp; &quot;snacks&quot; · MeepleTime');
  assert.equal(enResponse.headers.get('x-robots-tag'), 'noindex');
  assert.equal(enResponse.headers.get('cache-control'), 'public, max-age=0, s-maxage=300');
  pass('An English title is escaped safely, and the preview is not indexable and caches for 5 minutes');

  const unknown = await (await fetch(`${api}/api/poll-preview?id=v2_doesnotexist00`)).text();
  assert.equal(meta(unknown, 'property', 'og:title'), 'MeepleTime');
  const invalid = await fetch(`${api}/api/poll-preview?id=..%2F..%2Fsecrets`);
  assert.equal(invalid.status, 200);
  assert.equal(meta(await invalid.text(), 'property', 'og:url'), 'https://app.meepletime.today/');
  const spam = await (await fetch(`${api}/api/poll-preview?id=v2_previewpoll00003`)).text();
  assert.equal(meta(spam, 'property', 'og:title'), 'MeepleTime');
  assert.ok(!spam.includes('spam.example.com'), 'a link in the title never reaches the preview');
  pass('Unknown or malformed poll links keep the generic MeepleTime preview, and so does a poll whose title contains a web address');

  const unexpected = issues.filter(i => i.kind !== 'blocked-external');
  await writeFile(`${out}/poll-preview-check.json`, JSON.stringify({ testedAt: new Date().toISOString(), checks, shots, issues }, null, 2) + '\n');
  assert.deepEqual(unexpected, [], 'console errors or failed requests');
  pass('No console errors, failed requests or sideways scrolling');
} finally {
  await closeTestBrowser(browser);
  for (const child of children) child.kill('SIGTERM');
  await closeService();
  for (const url of ['http://127.0.0.1:18080/emulator/v1/projects/demo-meppletime-local/databases/(default)/documents', 'http://127.0.0.1:19099/emulator/v1/projects/demo-meppletime-local/accounts']) {
    await fetch(url, { method: 'DELETE' });
  }
}
