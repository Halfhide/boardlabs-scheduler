// Rename overlap (feature 29): the old address app.meppletime.today keeps
// serving existing polls with a notice, and its start page sends new polls
// to app.meepletime.today. Emulator builds switch the legacy mode on with a
// localStorage flag (production decides by hostname only).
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
const out = 'tests/results/legacy-host';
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
const text = page => page.evaluate(() => document.body.innerText);
const href = (page, selector) => page.$eval(selector, a => a.getAttribute('href'));

try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 100));
  }
  await mkdir(out, { recursive: true });
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
    args: ['--disable-background-networking', '--no-first-run'] });
  await adminDb.doc('pollsV2/v2_legacyhost000001').set({ schemaVersion: 2, id: 'v2_legacyhost000001', ownerUid: 'synthetic-owner', title: 'Synthetic overlap poll',
    createdAt: Timestamp.now(), closed: false, games: [], dates: [{ id: 'date0', date: '2027-01-08', votes: [], comments: [] }] });

  const page = await newPage();
  await page.goto(`${base}/?lang=en`);
  await page.waitForSelector('#title');
  assert.equal(await page.$('[data-testid="legacy-host-notice"]'), null);
  pass('On the new address the start page is the normal poll form, without the notice');

  await page.evaluate(() => localStorage.setItem('meepletime-test-legacy-host', '1'));
  await page.goto(`${base}/?lang=en`);
  await page.waitForSelector('[data-testid="legacy-home"]');
  assert.equal(await page.$('#title'), null, 'no poll form on the old address');
  const body = await text(page);
  for (const phrase of ['MeppleTime is now MeepleTime', 'app.meepletime.today', 'Not signed in? Sign in here first', 'New polls are made there']) assert.ok(body.includes(phrase), phrase);
  assert.equal(body.split('MeppleTime is now MeepleTime').length, 2, 'the message appears once on the start page');
  assert.equal(await page.$('[data-testid="legacy-host-notice"]'), null);
  assert.equal(await href(page, '[data-testid="legacy-home"] a'), 'https://app.meepletime.today/?lang=en');
  await shot(page, 'home-en');
  pass('On the old address the start page explains the move and links to creating a poll on the new address');

  await page.goto(`${base}/poll/v2_legacyhost000001?lang=pl`);
  await page.waitForFunction(() => document.body.innerText.includes('Synthetic overlap poll'));
  const pl = await text(page);
  assert.ok(pl.includes('MeppleTime to teraz MeepleTime') && pl.includes('Otwórz tę stronę pod nowym adresem'));
  assert.equal(await href(page, '[data-testid="legacy-host-notice"] a'), 'https://app.meepletime.today/poll/v2_legacyhost000001?lang=pl');
  await shot(page, 'poll-pl');
  pass('An existing poll still opens on the old address, with the notice in Polish and a link to the same poll on the new address');

  await page.goto(`${base}/?lang=pl`);
  await page.waitForSelector('[data-testid="legacy-home"]');
  assert.ok((await text(page)).includes('Tam tworzy się nowe ankiety'));
  await shot(page, 'home-pl');
  pass('The old-address start page is fully Polish');

  const unexpected = issues.filter(i => i.kind !== 'blocked-external');
  await writeFile(`${out}/legacy-host-check.json`, JSON.stringify({ testedAt: new Date().toISOString(), checks, shots, issues }, null, 2) + '\n');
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
