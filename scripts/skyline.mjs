// Builds the profile's animated SVGs from the real contribution calendar.
// Usage: GITHUB_TOKEN=… node scripts/skyline.mjs [--offline data.json]
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const LOGIN = process.env.PROFILE_LOGIN ?? 'Z4SLiDeR';
const ROOT = new URL('../', import.meta.url);

const BRAND = {
  jggl: { name: 'JGGL-OBS', color: '#CD4939', link: '#F0A488', url: 'jggl-obs.com', line: 'Our two-person studio: sites, apps and tools for local businesses.',
    logo: { file: 'jggl-icon.svg', ratio: 1 } },
  wezbook: { name: 'WezBook', color: '#EC8169', link: '#F4A594', url: 'wezbook.com', line: 'Online booking for salons and local businesses.',
    logo: { file: 'wezbook-wordmark.svg', ratio: 850.39 / 170.08 }, tower: ['#F8B9AA', '#EC8169', '#B65B47'] },
  unipadel: { name: 'UniPadel', color: '#FAC122', link: '#FBD46A', url: 'unipadel.fr', line: 'Find players and a padel match near you. iOS & Android.',
    // the official wordmark is near-black: lighten it for the dark background
    logo: { file: 'unipadel-wordmark.svg', ratio: 664 / 184, recolor: ['#121315', '#F5F3EE'] }, tower: ['#FDDB7A', '#FAC122', '#B58A12'] },
};

async function logoUri({ file, recolor }) {
  let svg = await readFile(new URL(`logos/${file}`, ROOT), 'utf8');
  // unclassed paths inherit the root fill, which defaults to black
  if (recolor) svg = svg.replaceAll(recolor[0], recolor[1]).replace('<svg ', `<svg fill="${recolor[1]}" `);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

// top / left / right faces, one row per GitHub contribution level
const RAMP = {
  NONE: ['#1F2332', '#171A26', '#12141D'],
  FIRST_QUARTILE: ['#6A3026', '#4E231C', '#3B1A15'],
  SECOND_QUARTILE: ['#9C4030', '#763024', '#59241B'],
  THIRD_QUARTILE: ['#C9452F', '#9A3424', '#73261A'],
  FOURTH_QUARTILE: ['#F08A6C', '#C9452F', '#9A3424'],
};

async function loadCalendar() {
  const offline = process.argv.indexOf('--offline');
  if (offline !== -1) return JSON.parse(await readFile(process.argv[offline + 1], 'utf8'));
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is required');
  const query = `query($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar {
    totalContributions weeks { contributionDays { date weekday contributionCount contributionLevel } } } } } }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-skyline' },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  });
  if (!res.ok) throw new Error(`GitHub GraphQL answered ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(json.errors.map((e) => e.message).join('; '));
  return json.data.user.contributionsCollection.contributionCalendar;
}

const font = async (file) => (await readFile(new URL(`fonts/${file}`, ROOT))).toString('base64');

async function fontFaces() {
  const [syne, instrument] = await Promise.all([font('syne.woff2'), font('instrument-sans.woff2')]);
  return `@font-face{font-family:Syne;font-weight:400 800;src:url(data:font/woff2;base64,${syne}) format('woff2')}
@font-face{font-family:'Instrument Sans';font-weight:400 700;src:url(data:font/woff2;base64,${instrument}) format('woff2')}`;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n1 = (v) => Math.round(v * 10) / 10;

// Greedy wrap: SVG text has no layout, so lines are cut by an average glyph width.
function wrap(text, maxChars) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > maxChars) { lines.push(line); line = word; }
    else line = (line + ' ' + word).trim();
  }
  return [...lines, line];
}

function skyline(calendar, faces, logos) {
  const W = 880, H = 740, s = 13, a = s * 0.866, b = s * 0.5, x0 = 190, y0 = 260;
  const days = calendar.weeks.flatMap((week, w) => week.contributionDays.map((d) => ({ ...d, w, d: d.weekday })));
  const max = Math.max(1, ...days.map((d) => d.contributionCount));

  // The two towers stand on the busiest day of each half of the year.
  const half = Math.floor(calendar.weeks.length / 2);
  const busiest = (list) => list.reduce((best, d) => (d.contributionCount > best.contributionCount ? d : best), list[0]);
  const towers = new Map([
    [busiest(days.filter((d) => d.w < half)), { ...BRAND.wezbook, key: 'wezbook', h: 205 }],
    [busiest(days.filter((d) => d.w >= half)), { ...BRAND.unipadel, key: 'unipadel', h: 180 }],
  ]);

  days.sort((p, q) => p.w + p.d - (q.w + q.d) || p.d - q.d);
  const bars = [], tags = [];
  for (const day of days) {
    const tower = towers.get(day);
    const h = tower ? tower.h : day.contributionCount === 0 ? 3 : 8 + 84 * Math.sqrt(day.contributionCount / max);
    const [top, left, right] = tower ? tower.tower : RAMP[day.contributionLevel];
    const sx = x0 + (day.w - day.d) * a, sy = y0 + (day.w + day.d) * b;
    const pts = (list) => list.map(([x, y]) => `${n1(x)},${n1(y)}`).join(' ');
    const g = sy - h; // y of the top face's centre
    bars.push(`<g class="bar" style="animation-delay:${((day.w + day.d) * 0.022).toFixed(3)}s">`
      + `<polygon fill="${left}" points="${pts([[sx - a, g], [sx, g + b], [sx, sy + b], [sx - a, sy]])}"/>`
      + `<polygon fill="${right}" points="${pts([[sx, g + b], [sx + a, g], [sx + a, sy], [sx, sy + b]])}"/>`
      + `<polygon fill="${top}" points="${pts([[sx, g - b], [sx + a, g], [sx, g + b], [sx - a, g]])}"/></g>`);
    if (tower) {
      const lh = 20, lw = lh * tower.logo.ratio, pw = lw + 36, ph = 40, ty = Math.max(64, g - b - 90);
      tags.push(`<g class="tag"><rect x="${n1(sx - pw / 2)}" y="${n1(ty)}" width="${n1(pw)}" height="${ph}" rx="${ph / 2}" fill="#0B0D14" stroke="${tower.color}" stroke-width="1.5"/>`
        + `<image href="${logos[tower.key]}" x="${n1(sx - lw / 2)}" y="${n1(ty + (ph - lh) / 2)}" width="${n1(lw)}" height="${lh}"/>`
        + `<rect class="beacon" x="${n1(sx - 1)}" y="${n1(ty + ph + 6)}" width="2" height="${n1(g - b - ty - ph - 14)}" fill="${tower.color}"/></g>`);
    }
  }

  const total = calendar.totalContributions.toLocaleString('en-US');
  const lines = wrap(`Co-founder of JGGL-OBS. This city is my last twelve months: ${total} contributions, and the two towers they built.`, 42);
  const para = lines.map((l, i) => `<tspan x="48" dy="${i ? 25 : 0}">${esc(l).replace('JGGL-OBS', '<tspan class="hl">JGGL-OBS</tspan>')}</tspan>`).join('');
  const paraTop = H - 48 - (lines.length - 1) * 25;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d">
<title id="t">Jérémy — co-founder of JGGL-OBS</title>
<desc id="d">An isometric city built from ${total} GitHub contributions over the last twelve months, one block per day, with two towers labelled WezBook and UniPadel.</desc>
<style>${faces}
.bar{transform-box:fill-box;transform-origin:50% 100%;animation:build .9s cubic-bezier(.16,1,.3,1) both}
@keyframes build{from{transform:scaleY(.04)}to{transform:none}}
.tag{animation:tag .6s 1.6s cubic-bezier(.16,1,.3,1) both}
@keyframes tag{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.beacon{animation:beacon 2.4s ease-in-out infinite}
@keyframes beacon{50%{opacity:.3}}
.meta{font:400 13px 'Instrument Sans',sans-serif;fill:#9AA0B4}
.name{font:800 72px Syne,sans-serif;letter-spacing:-.04em;fill:#ECEEF4}
.para{font:400 17px 'Instrument Sans',sans-serif;fill:#C9CDDA}
.hl{font-weight:500;fill:#F0A488}
@media (prefers-reduced-motion:reduce){.bar,.tag,.beacon{animation:none}}
</style>
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B0D14"/><stop offset=".55" stop-color="#151827"/><stop offset="1" stop-color="#1E1A22"/></linearGradient>
<clipPath id="frame"><rect width="${W}" height="${H}" rx="24"/></clipPath>
</defs>
<g clip-path="url(#frame)">
<rect width="${W}" height="${H}" fill="url(#sky)"/>
<text x="48" y="44" class="meta">Z4SLiDeR</text>
<text x="${W - 48}" y="44" class="meta" text-anchor="end">Last twelve months, one block per day</text>
${bars.join('\n')}
${tags.join('\n')}
<text x="44" y="${paraTop - 32}" class="name">Jérémy</text>
<text x="48" y="${paraTop}" class="para">${para}</text>
</g>
</svg>
`;
}

function card(brand, faces, logo) {
  const W = 280, H = 184;
  const lines = wrap(brand.line, 32).map((l, i) => `<tspan x="24" dy="${i ? 21 : 0}">${esc(l)}</tspan>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(brand.name)} — ${esc(brand.line)}">
<style>${faces}
.n{font:800 26px Syne,sans-serif;letter-spacing:-.02em;fill:#ECEEF4}
.l{font:400 14px 'Instrument Sans',sans-serif;fill:#B7BCCB}
.u{font:500 13px 'Instrument Sans',sans-serif;fill:${brand.link}}
</style>
<rect width="${W}" height="${H}" rx="16" fill="#0B0D14"/>
<rect x="24" y="24" width="32" height="3" fill="${brand.color}"/>
${brand.logo.ratio === 1
    ? `<image href="${logo}" x="24" y="38" width="32" height="32"/><text x="66" y="62" class="n" style="font-size:22px">${esc(brand.name)}</text>`
    : `<image href="${logo}" x="24" y="40" width="${n1(28 * brand.logo.ratio)}" height="28"/>`}
<text x="24" y="92" class="l">${lines}</text>
<text x="24" y="${H - 20}" class="u">${brand.url} ↗</text>
</svg>
`;
}

const calendar = await loadCalendar();
const faces = await fontFaces();
const out = new URL('assets/', ROOT);
await mkdir(out, { recursive: true });
const keys = Object.keys(BRAND);
const logos = Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await logoUri(BRAND[k].logo)])));
await writeFile(new URL('skyline.svg', out), skyline(calendar, faces, logos));
for (const key of keys) await writeFile(new URL(`card-${key}.svg`, out), card(BRAND[key], faces, logos[key]));
console.log(`skyline: ${calendar.totalContributions} contributions, ${calendar.weeks.length} weeks`);
