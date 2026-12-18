// Converts the landing screenshot PNGs to WebP via headless Chrome's
// canvas encoder (feature 21), plus smaller widths for srcset so phones
// and the half-width desktop column do not download the full size
// (feature 31). Run: node scripts/convert-shots-webp.mjs
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';

// Displayed at most ~515 CSS px (matrix, games) and 400 CSS px
// (heatmap) on desktop; the smaller widths cover 1x to 2x screens.
const SHOTS = {
  'shot-heatmap': [480, 800],
  'shot-matrix': [640, 1040],
  'shot-games': [640, 1040]
};

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new'
});
const page = await browser.newPage();

for (const [name, widths] of Object.entries(SHOTS)) {
  const png = readFileSync(`landing/assets/${name}.png`).toString('base64');
  for (const width of [null, ...widths]) {
    const dataUrl = await page.evaluate(async (b64, width) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const w = width || img.naturalWidth;
      const h = Math.round(img.naturalHeight * (w / img.naturalWidth));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return c.toDataURL('image/webp', 0.82);
    }, png, width);
    const out = Buffer.from(dataUrl.split(',')[1], 'base64');
    const file = width ? `${name}-${width}.webp` : `${name}.webp`;
    writeFileSync(`landing/assets/${file}`, out);
    console.log(`${file} ${out.length}B`);
  }
}
await browser.close();
