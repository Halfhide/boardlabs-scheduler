// Feature 35: one-tap feedback for voters (after their first vote) and
// organizers (once the dates have passed), stored anonymously; Share
// copies an invitation on desktop and opens the phone's share menu on
// touch devices; the voter link to the website carries a utm tag.
import { closeTestBrowser } from './close-test-browser.mjs';
import { pickDate } from './pick-date.mjs';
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
const out = 'tests/results/feedback-share';
const checks = [], shots = [], issues = [];
const pass = name => { checks.push(name); console.log(`PASS: ${name}`); };
let browser;

async function newPage({ touch = false } = {}) {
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
  // Capture what Share hands to the clipboard or to the phone's share menu
  await page.evaluateOnNewDocument((touch) => {
    window.__copied = null; window.__shared = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } });
    if (touch) {
      navigator.share = async (data) => { window.__shared = data; };
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query) => (query === '(pointer: coarse)' ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} } : original(query));
    }
  }, touch);
  return page;
}
async function clickText(page, text) {
  await page.waitForFunction(text => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === text && !b.disabled), {}, text);
  await page.waitForSelector('#splash', { hidden: true });
  const handle = await page.evaluateHandle(text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text), text);
  await handle.asElement().click();
  await handle.dispose();
}
async function fill(page, selector, value) {
  await page.$eval(selector, (el, value) => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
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
async function voteYes(page, name, day) {
  await page.waitForSelector('input[placeholder]');
  const placeholder = await page.$eval('input[placeholder]', el => el.getAttribute('placeholder'));
  await fill(page, `input[placeholder="${placeholder}"]`, name);
  await clickText(page, await page.evaluate(() => document.documentElement.lang === 'pl' ? 'Dalej' : 'Continue'));
  await clickText(page, day);
  await clickText(page, await page.evaluate(() => document.documentElement.lang === 'pl' ? '✓ Tak' : '✓ Yes'));
  await page.waitForFunction(() => /Vote saved!|Głos zapisany/.test(document.querySelector('[role="dialog"]')?.innerText || ''));
  const close = await page.evaluate(() => document.documentElement.lang === 'pl' ? 'Zamknij' : 'Close');
  await page.click(`[role="dialog"] button[aria-label="${close}"]`);
  await page.waitForSelector('[role="dialog"]', { hidden: true });
}
const feedbackDocs = async () => (await adminDb.collection('_feedback').get()).docs.map(d => d.data());
const text = page => page.evaluate(() => document.body.innerText);

try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* starting */ }
    await new Promise(r => setTimeout(r, 100));
  }
  await mkdir(out, { recursive: true });
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
    args: ['--disable-background-networking', '--no-first-run'] });
  const poll = { schemaVersion: 2, ownerUid: 'synthetic-owner', title: 'Synthetic feedback night', createdAt: Timestamp.now(), closed: false, games: [],
    dates: [{ id: 'date0', date: '2027-01-08', votes: [], comments: [] }, { id: 'date1', date: '2027-01-09', votes: [], comments: [] }] };
  await adminDb.doc('pollsV2/v2_feedbackpoll0001').set({ ...poll, id: 'v2_feedbackpoll0001' });

  // Voter: no prompt before voting, prompt right after the first vote
  const voter = await newPage();
  await voter.goto(`${base}/poll/v2_feedbackpoll0001?lang=en`);
  await voter.waitForFunction(() => document.body.innerText.includes('Synthetic feedback night'));
  assert.equal(await voter.$('[data-testid="feedback-voter"]'), null, 'no prompt before voting');
  await voteYes(voter, 'Synthetic Voter', '8');
  await voter.waitForSelector('[data-testid="feedback-voter"]');
  assert.ok((await text(voter)).includes('Was voting easy?') && (await text(voter)).includes("Anonymous: we don't store your name or this poll."));
  const order = await voter.evaluate(() => {
    const prompt = document.querySelector('[data-testid="feedback-voter"]');
    const calendarHeading = [...document.querySelectorAll('h3')].find(h => /Available dates|Step 2/.test(h.textContent));
    return !!calendarHeading && (calendarHeading.compareDocumentPosition(prompt) & Node.DOCUMENT_POSITION_FOLLOWING) > 0;
  });
  assert.ok(order, 'the voter prompt sits below the calendar');
  await shot(voter, 'voter-prompt-en');
  pass('A voter sees "Was voting easy?" right below the calendar after the first vote, never before');

  await clickText(voter, '👍 Yes');
  await voter.waitForFunction(() => document.body.innerText.includes('Thanks! Anything we could make better?'));
  await fill(voter, '#feedback-comment-voter', 'Synthetic: voting was quick');
  await clickText(voter, 'Send');
  await voter.waitForFunction(() => document.body.innerText.includes('Thanks, that helps a lot!'));
  let docs = await feedbackDocs();
  assert.equal(docs.length, 2);
  assert.deepEqual(docs.map(d => [d.kind, d.answer, d.followUp, d.comment]).sort(), [['voter', 'up', false, ''], ['voter', 'up', true, 'Synthetic: voting was quick']]);
  for (const d of docs) assert.deepEqual(Object.keys(d).sort(), ['answer', 'comment', 'createdAt', 'followUp', 'kind', 'lang']);
  await shot(voter, 'voter-thanks-en');
  await voter.reload();
  await voter.waitForFunction(() => document.body.innerText.includes('Synthetic feedback night'));
  assert.equal(await voter.$('[data-testid="feedback-voter"]'), null, 'answered prompt stays away');
  pass('One tap stores the answer, the optional comment arrives as a follow-up, nothing names the person or the poll, and the prompt does not come back');

  // Dismissing, in Polish
  const dismisser = await newPage();
  await dismisser.goto(`${base}/poll/v2_feedbackpoll0001?lang=pl`);
  await dismisser.waitForFunction(() => document.body.innerText.includes('Synthetic feedback night'));
  await voteYes(dismisser, 'Synthetic Gość', '9');
  await dismisser.waitForSelector('[data-testid="feedback-voter"]');
  assert.ok((await text(dismisser)).includes('Czy głosowanie było proste?'));
  await shot(dismisser, 'voter-prompt-pl');
  await dismisser.click('[data-testid="feedback-voter"] button[aria-label="Nie teraz"]');
  await dismisser.waitForSelector('[data-testid="feedback-voter"]', { hidden: true });
  await dismisser.reload();
  await dismisser.waitForFunction(() => document.body.innerText.includes('Synthetic feedback night'));
  assert.equal(await dismisser.$('[data-testid="feedback-voter"]'), null);
  assert.equal((await feedbackDocs()).length, 2, 'dismissing stores nothing');
  pass('"Nie teraz" hides the Polish prompt for good and stores nothing');

  // Voter link carries a utm tag, in both languages
  const enHref = await voter.evaluate(() => [...document.querySelectorAll('a')].find(a => a.href.startsWith('https://www.meepletime.today/'))?.getAttribute('href'));
  const plHref = await dismisser.evaluate(() => [...document.querySelectorAll('a')].find(a => a.href.startsWith('https://www.meepletime.today/'))?.getAttribute('href'));
  assert.equal(enHref, 'https://www.meepletime.today/?utm_source=app&utm_medium=poll');
  assert.equal(plHref, 'https://www.meepletime.today/pl/?utm_source=app&utm_medium=poll');
  pass('The "plan your own game night" link carries utm_source=app&utm_medium=poll');

  // Share on desktop: an invitation sentence with the link
  await clickText(voter, '🔗 Share poll');
  await voter.waitForFunction(() => document.body.innerText.includes('✓ Copied!'));
  assert.equal(await voter.evaluate(() => window.__copied), `Vote on our next game night: Synthetic feedback night ${base}/poll/v2_feedbackpoll0001`);
  pass('On desktop, Share copies "Vote on our next game night: <title> <link>"');

  // Share on a phone: the system share menu
  const phone = await newPage({ touch: true });
  await phone.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await phone.goto(`${base}/poll/v2_feedbackpoll0001?lang=pl`);
  await phone.waitForFunction(() => document.body.innerText.includes('Synthetic feedback night'));
  await clickText(phone, '🔗 Udostępnij');
  await phone.waitForFunction(() => window.__shared);
  assert.deepEqual(await phone.evaluate(() => window.__shared), { title: 'Synthetic feedback night', text: 'Zagłosuj na termin naszych planszówek: Synthetic feedback night', url: `${base}/poll/v2_feedbackpoll0001` });
  assert.equal(await phone.evaluate(() => window.__copied), null, 'nothing copied when the share menu opened');
  pass('On a phone, Share opens the share menu with the Polish invitation, the title and the link');

  // Organizer: a poll with past dates asks "Will you use MeepleTime...?"
  const organizer = await newPage();
  await organizer.goto(`${base}/?lang=en`);
  await organizer.waitForSelector('#title');
  await fill(organizer, '#title', 'Synthetic past game night');
  await pickDate(organizer, 'startDate', '2026-09-20');
  await pickDate(organizer, 'endDate', '2026-09-21');
  await clickText(organizer, 'Create poll');
  await organizer.waitForFunction(() => location.pathname.startsWith('/poll/'));
  await organizer.waitForSelector('[data-testid="feedback-organizer"]');
  assert.ok((await text(organizer)).includes('Will you use MeepleTime for your next game night?'));
  await shot(organizer, 'organizer-prompt-en');
  await clickText(organizer, 'Maybe');
  await organizer.waitForFunction(() => document.body.innerText.includes('Thanks! Anything we could make better?'));
  docs = await feedbackDocs();
  assert.ok(docs.some(d => d.kind === 'organizer' && d.answer === 'maybe' && !d.followUp));
  assert.equal(await organizer.$('[data-testid="feedback-voter"]'), null, 'the organizer never gets the voter prompt');
  pass('The organizer of a poll whose dates have passed gets "Will you use MeepleTime for your next game night?" and the answer is stored');

  const unexpected = issues.filter(i => i.kind !== 'blocked-external');
  await writeFile(`${out}/feedback-share-check.json`, JSON.stringify({ testedAt: new Date().toISOString(), checks, shots, issues }, null, 2) + '\n');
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
