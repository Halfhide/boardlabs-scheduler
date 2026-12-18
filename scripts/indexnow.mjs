// IndexNow ping for the website (feature 31). After a production deploy
// of the landing project, tells Bing and the other IndexNow engines
// (Yandex, Seznam, Naver and others) which pages changed, so they
// recrawl them soon instead of on their next scheduled visit. Google
// does not take part in IndexNow; it reads the sitemap.
//
// Changed pages are the sitemap entries whose <lastmod> falls within the
// last LOOKBACK_DAYS. lastmod only moves when a page's content changes
// (scripts/generate-guides.mjs), so unchanged pages are not resent.
//
// The key is public by design: engines verify it by fetching the key
// file from the site (landing/<key>.txt).
//
// Run: node scripts/indexnow.mjs            changed pages
//      node scripts/indexnow.mjs --all      every page in the sitemap
//      node scripts/indexnow.mjs --dry-run  list the pages, send nothing
import { readFileSync } from 'node:fs';

const HOST = 'www.meepletime.today';
const KEY = 'bc94264e482b53d4ae23812291f3b8c3';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const LOOKBACK_DAYS = 3;

const all = process.argv.includes('--all');
const dryRun = process.argv.includes('--dry-run');

if (readFileSync(`landing/${KEY}.txt`, 'utf8').trim() !== KEY) {
  throw new Error(`landing/${KEY}.txt must contain exactly the key`);
}

const sitemap = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
const entries = [...sitemap.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)]
  .map(([, loc, lastmod]) => ({ loc, lastmod }));
if (entries.length === 0) throw new Error('No <url> entries with <lastmod> found in the live sitemap');

const cutoff = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
const urls = entries.filter((e) => all || e.lastmod >= cutoff).map((e) => e.loc);
const foreign = urls.filter((u) => new URL(u).host !== HOST);
if (foreign.length) throw new Error(`Sitemap lists URLs on another host: ${foreign.join(', ')}`);

console.log(`${urls.length} of ${entries.length} sitemap URLs ${all ? '(all)' : `changed since ${cutoff}`}:`);
for (const u of urls) console.log(`  ${u}`);
if (urls.length === 0 || dryRun) process.exit(0);

// The engines fetch the key file to check ownership; fail early and
// clearly if this deploy does not serve it.
const keyResponse = await fetch(KEY_LOCATION, { redirect: 'manual' });
const served = keyResponse.ok ? (await keyResponse.text()).trim() : '';
if (served !== KEY) throw new Error(`${KEY_LOCATION} answered ${keyResponse.status}, not the key`);

const response = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: urls })
});
// 200 = accepted, 202 = accepted while the key is still being verified
console.log(`IndexNow answered ${response.status} ${response.statusText}`);
if (response.status !== 200 && response.status !== 202) {
  console.log(await response.text());
  process.exit(1);
}
