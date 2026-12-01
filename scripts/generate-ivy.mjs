// Ivy for the landing and the app (feature 28, Adam 1 Dec 2026: "make
// it into ivy", vines that entangle the elements they grow on).
//
// Draws ivy procedurally and deterministically: English ivy leaves
// (five and three lobed, heart shaped juvenile leaves) and poison ivy
// trefoils in the sage ramp, on woody vines with curling tendrils.
// Pieces are drawn in pixels around an anchor: for the corner pieces
// the anchor is the element's rounded corner, and the vine follows and
// crosses the element's border so it reads as wrapped around it.
//
// Outputs (run after changing anything here):
//   node scripts/generate-ivy.mjs
// - src/ivy/ivy.generated.js   symbols + piece metadata for the app
// - landing/index.html         the <svg data-ivy-defs> block is refilled
// CI fails when either output is stale.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// Palette: the sage ramp only (state colour), woody stems in warm neutral
const LEAF_OLD = ['#3d472b', '#56633f'];
const LEAF_MID = ['#56633f', '#728157', '#8fa073'];
const LEAF_YOUNG = ['#8fa073', '#aebf92'];
const VEIN = '#e1eecc';
const STEM = '#5e5644';
const TENDRIL = '#56633f';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f1 = (n) => (Math.round(n * 10) / 10).toString();

// Leaf shapes, base of the stalk at (20, 40), pointing up
const LEAF_SYMBOLS = {
  'iv-a': 'M20 34C17 37 12 37 8 34L2 30C6 27 9 25 10 23L4 15C10 15 14 16 16 17L20 3 24 17C26 16 30 15 36 15L30 23C31 25 34 27 38 30L32 34C28 37 23 37 20 34Z',
  'iv-b': 'M20 34C14 38 6 36 3 30 6 26 10 24 12 22 8 16 10 10 14 8 17 12 19 6 20 2 21 6 23 12 26 8 30 10 32 16 28 22 30 24 34 26 37 30 34 36 26 38 20 34Z',
  'iv-c': 'M20 36C10 34 4 26 6 18 8 10 16 5 20 1 24 5 32 10 34 18 36 26 30 34 20 36Z',
  'iv-t': 'M20 22C14 18 13 8 20 1 27 8 26 18 20 22ZM17 27C10 30 3 27 1 21 6 16 13 18 17 27ZM23 27C30 30 37 27 39 21 34 16 27 18 23 27Z'
};
const VEINS = {
  'iv-a': 'M20 34V7M20 30 7 17M20 30 33 17M20 33 5 29M20 33 35 29',
  'iv-b': 'M20 34V6M20 31 8 22M20 31 32 22',
  'iv-c': 'M20 35V5M20 24 12 16M20 24 28 16',
  'iv-t': 'M20 21V4M16 26 4 21M24 26 36 21'
};
const STALK = { 'iv-a': 'M20 34V40', 'iv-b': 'M20 34V40', 'iv-c': 'M20 36V40', 'iv-t': 'M20 40V22M20 31 17 27M20 31 23 27' };

function symbols(silhouette = false) {
  return Object.entries(LEAF_SYMBOLS).map(([id, d]) => {
    const sid = silhouette ? id + '-s' : id;
    const veins = silhouette ? '' : `<path d="${VEINS[id]}" fill="none" stroke="${VEIN}" stroke-opacity=".55" stroke-width=".9" stroke-linecap="round"/>`;
    return `<g id="${sid}" transform="translate(-20 -40)"><path d="${STALK[id]}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="${d}"/>${veins}</g>`;
  }).join('');
}

// Smooth path through waypoints (Catmull-Rom as cubic Beziers)
function smooth(points) {
  let d = `M${f1(points[0][0])} ${f1(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f1(c1[0])} ${f1(c1[1])} ${f1(c2[0])} ${f1(c2[1])} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d;
}
function sample(points, step) {
  // dense polyline along the same Catmull-Rom curve
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    for (let t = 0; t < 1; t += 0.02) {
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push(points[points.length - 1]);
  // resample to even spacing
  const even = [out[0]];
  let acc = 0;
  for (let i = 1; i < out.length; i++) {
    const seg = Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]);
    acc += seg;
    if (acc >= step) { even.push(out[i]); acc = 0; }
  }
  return even;
}

function tendril(x, y, ang, r, rand) {
  // a small spiral curling away from the vine
  const pts = [];
  const turns = 1.4 + rand() * 0.8;
  const dir = rand() < 0.5 ? -1 : 1;
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const a = ang + dir * t * turns * Math.PI * 2;
    const rad = r * (1 - t) + 2;
    pts.push([x + Math.cos(ang) * t * r * 1.6 + Math.cos(a) * rad * t, y + Math.sin(ang) * t * r * 1.6 + Math.sin(a) * rad * t]);
  }
  return `<path d="M${pts.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L')}" fill="none" stroke="${TENDRIL}" stroke-width="1.1" stroke-linecap="round"/>`;
}

// One vine: woody stem, leaves alternating along it, tendrils
function vine(points, opts, rand) {
  const { width = 3.2, spacing = 17, leafScale = [0.55, 1.05], silhouette = false, tendrils = true } = opts;
  const pts = sample(points, spacing);
  const stem = silhouette ? 'currentColor' : STEM;
  let out = `<path d="${smooth(points)}" fill="none" stroke="${stem}" stroke-width="${width}" stroke-linecap="round"/>`;
  let side = rand() < 0.5 ? 1 : -1;
  const n = pts.length;
  for (let i = 1; i < n; i++) {
    const [x, y] = pts[i];
    const [px, py] = pts[i - 1];
    const tang = Math.atan2(y - py, x - px);
    const age = i / n; // 0 old, 1 tip
    if (rand() < 0.12 && i > 1) continue; // bare node
    side = rand() < 0.82 ? -side : side;
    const kinds = rand();
    const kind = kinds < 0.5 ? 'iv-a' : kinds < 0.68 ? 'iv-b' : kinds < 0.82 ? 'iv-t' : 'iv-c';
    const s = (leafScale[1] - (leafScale[1] - leafScale[0]) * age) * (0.8 + rand() * 0.35);
    const ang = (tang + side * (Math.PI / 2) * (0.65 + rand() * 0.5)) * 180 / Math.PI + 90 + (rand() - 0.5) * 30;
    const pal = age < 0.35 ? LEAF_OLD : age < 0.75 ? LEAF_MID : LEAF_YOUNG;
    const fill = silhouette ? 'currentColor' : pal[Math.floor(rand() * pal.length)];
    const id = silhouette ? kind + '-s' : kind;
    out += `<use href="#${id}"${silhouette ? '' : ` fill="${fill}"`} transform="translate(${Math.round(x)} ${Math.round(y)})rotate(${Math.round(ang)})scale(${(Math.round(s * 100) / 100)})"/>`;
    if (rand() < 0.22) {
      // a second, smaller leaf on the other side of the same node
      const a2 = (tang - side * (Math.PI / 2) * (0.7 + rand() * 0.4)) * 180 / Math.PI + 90;
      out += `<use href="#${silhouette ? 'iv-c-s' : 'iv-c'}"${silhouette ? '' : ` fill="${LEAF_YOUNG[Math.floor(rand() * 2)]}"`} transform="translate(${Math.round(x)} ${Math.round(y)})rotate(${Math.round(a2)})scale(${Math.round(s * 62) / 100})"/>`;
    }
    if (tendrils && !silhouette && rand() < 0.16) out += tendril(x, y, tang + side * 1.2, 7 + rand() * 6, rand);
  }
  // a curl at the growing tip
  if (tendrils && !silhouette) {
    const [x, y] = pts[n - 1];
    const [px, py] = pts[Math.max(0, n - 2)];
    out += tendril(x, y, Math.atan2(y - py, x - px), 9, rand);
  }
  return out;
}

// Pieces: size, anchor (the point the piece grows from and is
// positioned by), and the vines that make it
const PIECES = {
  // corner wraps: the element's rounded corner sits at the anchor
  'corner-a': {
    w: 290, h: 230, ax: 34, ay: 34, seed: 11,
    vines: [
      [[[40, 230], [28, 182], [40, 136], [27, 92], [36, 56], [44, 40], [62, 30], [100, 26], [140, 40], [182, 27], [224, 35], [262, 26], [284, 30]], {}],
      [[[42, 40], [24, 26], [14, 12], [4, 6]], { width: 2.2, leafScale: [0.45, 0.7], spacing: 13 }],
      [[[30, 150], [12, 160], [4, 178]], { width: 1.8, leafScale: [0.4, 0.6], spacing: 12 }]
    ]
  },
  'corner-b': {
    w: 380, h: 190, ax: 30, ay: 30, seed: 23,
    vines: [
      [[[32, 190], [24, 140], [36, 92], [27, 56], [38, 36], [58, 26], [96, 36], [140, 22], [188, 36], [236, 24], [284, 36], [330, 26], [374, 32]], { spacing: 16 }],
      [[[160, 28], [170, 10], [190, 4]], { width: 1.8, leafScale: [0.4, 0.62], spacing: 11 }],
      [[[284, 36], [300, 58], [312, 66]], { width: 1.6, leafScale: [0.35, 0.55], spacing: 10 }]
    ]
  },
  'corner-c': {
    w: 250, h: 320, ax: 30, ay: 30, seed: 37,
    vines: [
      [[[246, 34], [196, 24], [148, 36], [96, 25], [56, 34], [36, 44], [28, 72], [37, 118], [24, 164], [36, 212], [26, 258], [32, 300], [24, 318]], { spacing: 17 }],
      [[[30, 100], [12, 118], [8, 150], [14, 176], [6, 200]], { width: 1.9, leafScale: [0.42, 0.66], spacing: 13 }],
      [[[36, 44], [18, 22], [8, 8]], { width: 1.8, leafScale: [0.4, 0.6], spacing: 11 }]
    ]
  },
  // a long runner along a straight edge at y = 45
  runner: {
    w: 960, h: 90, ax: 0, ay: 45, seed: 5,
    vines: [
      [[[0, 48], [70, 36], [150, 54], [230, 38], [310, 52], [390, 36], [470, 54], [550, 38], [630, 52], [710, 36], [790, 52], [870, 40], [956, 48]], { spacing: 18, leafScale: [0.6, 0.95] }],
      [[[300, 48], [330, 66], [360, 72]], { width: 1.6, leafScale: [0.4, 0.55], spacing: 11 }],
      [[[640, 50], [668, 28], [700, 20]], { width: 1.6, leafScale: [0.4, 0.55], spacing: 11 }]
    ]
  },
  // the hero portal: ivy climbing the outer ring from bottom left
  ring: {
    w: 440, h: 440, ax: 60, ay: 400, seed: 41,
    vines: [
      [Array.from({ length: 13 }, (_, i) => { const a = (112 + i * 11) * Math.PI / 180; const r = 213 + (i % 2 ? 7 : -7); return [220 + Math.cos(a) * r, 220 + Math.sin(a) * r]; }), { spacing: 17 }],
      [[[118, 392], [140, 352], [158, 336], [176, 334]], { width: 2.2, leafScale: [0.45, 0.72], spacing: 13 }],
      [[[30, 170], [8, 150], [2, 128]], { width: 1.8, leafScale: [0.4, 0.6], spacing: 11 }]
    ]
  },
  // a small sprout for the headline swash, guide numerals and the FAQ
  sprout: {
    w: 90, h: 70, ax: 6, ay: 62, seed: 3,
    vines: [[[[6, 62], [22, 50], [36, 46], [52, 34], [70, 26], [86, 12]], { width: 2, leafScale: [0.38, 0.62], spacing: 12 }]]
  },
  // night silhouettes: dark ivy climbing from a bottom corner and
  // hanging from the top edge
  'sil-climb': {
    w: 280, h: 210, ax: 0, ay: 210, seed: 17, silhouette: true,
    vines: [
      [[[0, 206], [40, 180], [72, 150], [110, 132], [150, 104], [190, 84], [232, 52], [276, 34]], { width: 5, leafScale: [0.9, 1.6], spacing: 20 }],
      [[[70, 152], [80, 110], [74, 74], [90, 40]], { width: 3, leafScale: [0.8, 1.2], spacing: 18 }],
      [[[150, 104], [176, 128], [200, 132]], { width: 2.5, leafScale: [0.7, 1], spacing: 16 }]
    ]
  },
  'sil-hang': {
    w: 170, h: 270, ax: 80, ay: 0, seed: 29, silhouette: true,
    vines: [
      [[[80, 0], [70, 40], [86, 84], [70, 128], [84, 172], [72, 214], [80, 262]], { width: 3.5, leafScale: [0.7, 1.3], spacing: 19 }],
      [[[78, 60], [40, 86], [26, 124]], { width: 2.5, leafScale: [0.6, 1], spacing: 17 }]
    ]
  }
};

function piece(name) {
  const p = PIECES[name];
  const rand = rng(p.seed);
  const inner = `<g color="${p.silhouette ? 'currentColor' : STEM}"${p.silhouette ? ' fill="currentColor"' : ''}>` + p.vines.map(([pts, o]) => vine(pts, { ...o, silhouette: !!p.silhouette }, rand)).join('') + '</g>';
  return { ...p, svg: inner };
}

const built = Object.fromEntries(Object.keys(PIECES).map((n) => [n, piece(n)]));
const defsInner = symbols(false) + symbols(true)
  + Object.entries(built).map(([n, p]) => `<symbol id="ivy-${n}" viewBox="0 0 ${p.w} ${p.h}" overflow="visible">${p.svg}</symbol>`).join('');
const DEFS = `<svg data-ivy-defs width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>${defsInner}</defs></svg>`;

// App module
mkdirSync('src/ivy', { recursive: true });
const meta = Object.fromEntries(Object.entries(built).map(([n, p]) => [n, { w: p.w, h: p.h, ax: p.ax, ay: p.ay }]));
writeFileSync('src/ivy/ivy.generated.js', `// Generated by scripts/generate-ivy.mjs. Do not edit by hand.\nexport const IVY_DEFS = ${JSON.stringify(DEFS)};\nexport const IVY_PIECES = ${JSON.stringify(meta, null, 2)};\n`);

// Optional preview page for design review (not committed)
if (process.env.IVY_PREVIEW) {
  const cards = Object.entries(built).map(([n, p]) => {
    const dark = p.silhouette ? 'background:#3d472b;color:rgb(16 20 10 / .85);' : '';
    const corner = n.startsWith('corner') ? `<div style="position:absolute;left:${p.ax}px;top:${p.ay}px;width:${p.w + 120}px;height:${p.h + 80}px;border-radius:28px;background:#ebddc5;box-shadow:0 10px 24px rgb(46 43 37 / .12)"></div>` : '';
    return `<figure style="display:inline-block;margin:16px;vertical-align:top;font:13px sans-serif"><figcaption>${n}</figcaption><div style="position:relative;width:${p.w + 140}px;height:${p.h + 100}px;overflow:hidden;${dark}">${corner}<svg style="position:absolute;left:0;top:0;overflow:visible" width="${p.w}" height="${p.h}" viewBox="0 0 ${p.w} ${p.h}"><use href="#ivy-${n}" width="${p.w}" height="${p.h}"/></svg></div></figure>`;
  }).join('');
  writeFileSync(process.env.IVY_PREVIEW, `<!doctype html><html><body style="margin:0;background:#f5ead8">${DEFS}${cards}</body></html>`);
}

// Landing: refill the defs block in place
const html = readFileSync('landing/index.html', 'utf8');
const start = html.indexOf('<svg data-ivy-defs');
if (start < 0) throw new Error('landing/index.html: <svg data-ivy-defs> block not found');
const end = html.indexOf('</defs></svg>', start) + '</defs></svg>'.length;
writeFileSync('landing/index.html', html.slice(0, start) + DEFS + html.slice(end));
console.log('ivy: defs', DEFS.length, 'bytes;', Object.keys(PIECES).length, 'pieces');
