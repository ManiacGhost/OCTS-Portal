/**
 * Writes src/theme/dark.generated.css: the portal's dark mode.
 *
 * The pages are styled with light-theme colour classes (bg-white, text-slate-900, border-slate-200, bg-navy-50 ...).
 * Rather than add a dark: variant to each of the thousands of them, this scans src/ for every colour class in use and
 * writes one rule per class, under html.dark, giving its dark equivalent. Classes that are already dark (navy buttons,
 * slate-900 code panels, text-white) are left alone. Variant classes (hover:, focus:, group-hover: ...) are always
 * written, even when unchanged, so a hover colour still wins over a remapped base colour.
 *
 * Runs before `npm run dev` and `npm run build`; run it by hand with `node scripts/gen-dark-css.mjs`.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'src');
const OUT = join(SRC, 'theme', 'dark.generated.css');

// ---------------------------------------------------------------- the dark palette
// screens are neutral greys; blue is kept for accents (buttons, links, highlights)
const surface = {
  white: '#1b1c1f', 'slate-50': '#121314', 'slate-100': '#232428', 'slate-200': '#2b2d31', 'slate-300': '#36383d',
  // the panels that were already dark (code, tooltips, overlays) go grey too
  'slate-800': '#26272b', 'slate-900': '#161719', 'slate-950': '#0d0e10',
};
const slateText = { 'slate-950': '#ececee', 'slate-900': '#ececee', 'slate-800': '#e0e0e3', 'slate-700': '#c9cacf', 'slate-600': '#b0b2b8', 'slate-500': '#9a9ca3', 'slate-400': '#7d8088', 'slate-300': '#5b5e66' };
const slateLine = { 'slate-50': '#26282c', 'slate-100': '#26282c', 'slate-200': '#2f3136', 'slate-300': '#3a3c42', 'slate-400': '#4a4d54', 'slate-700': '#3a3c42', 'slate-800': '#2b2d31' };
const navyRGB = '74 108 168';
const navyText = { 'navy-950': '#d6e0f2', 'navy-900': '#d6e0f2', 'navy-800': '#c3d1ea', 'navy-700': '#a9bde0', 'navy-600': '#93acd8', 'navy-500': '#8ba7d3' };
// status colours: [500 as "r g b", 300 hex]
const status = {
  red: ['239 68 68', '#fca5a5'], amber: ['245 158 11', '#fcd34d'], emerald: ['16 185 129', '#6ee7b7'], green: ['34 197 94', '#86efac'],
  sky: ['14 165 233', '#7dd3fc'], blue: ['59 130 246', '#93c5fd'], purple: ['168 85 247', '#d8b4fe'], violet: ['139 92 246', '#c4b5fd'],
  teal: ['20 184 166', '#5eead4'], orange: ['249 115 22', '#fdba74'], yellow: ['234 179 8', '#fde047'], rose: ['244 63 94', '#fda4af'],
  indigo: ['99 102 241', '#a5b4fc'], pink: ['236 72 153', '#f9a8d4'], cyan: ['6 182 212', '#67e8f9'], lime: ['132 204 22', '#bef264'],
};
const tint = (rgb, a) => `rgb(${rgb} / ${a})`;

/** the dark value for a colour used as a background, text or line; null = leave as it is */
function darkFor(kind, color) {
  const [hue, shadeS] = color.split('-');
  const shade = Number(shadeS);
  if (kind === 'bg') {
    if (color in surface) return surface[color];
    if (hue === 'navy') return { 50: tint(navyRGB, 0.14), 100: tint(navyRGB, 0.22), 200: tint(navyRGB, 0.32) }[shade] ?? null;
    if (status[hue]) return { 50: tint(status[hue][0], 0.12), 100: tint(status[hue][0], 0.2), 200: tint(status[hue][0], 0.3) }[shade] ?? null;
    return null;
  }
  if (kind === 'text') {
    if (hue === 'slate') return slateText[color] ?? null;
    if (hue === 'navy') return navyText[color] ?? null;
    if (status[hue] && shade >= 600) return status[hue][1];
    return null;
  }
  // lines: border, divide, ring
  if (color === 'white') return null;
  if (hue === 'slate') return slateLine[color] ?? null;
  if (hue === 'navy') return { 50: tint(navyRGB, 0.2), 100: tint(navyRGB, 0.25), 200: tint(navyRGB, 0.35), 300: tint(navyRGB, 0.5) }[shade] ?? null;
  if (status[hue]) return { 50: tint(status[hue][0], 0.25), 100: tint(status[hue][0], 0.3), 200: tint(status[hue][0], 0.35), 300: tint(status[hue][0], 0.5) }[shade] ?? null;
  return null;
}

// ---------------------------------------------------------------- scan
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx|ts|jsx|js)$/.test(f)) files.push(p);
  }
})(SRC);

const HUES = ['white', 'slate', 'navy', ...Object.keys(status)].join('|');
const RE = new RegExp(
  String.raw`(?<![\w-])((?:[a-z]+(?:-[a-z]+)*(?:\/[a-z]+)?:)*)(bg|text|border(?:-[trblxy])?|divide|ring|from|via|to|placeholder)-(${HUES})(?:-(\d{2,3}))?(?:\/(\d{1,3}))?(?![\w-])`,
  'g'
);
const found = new Set();
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(RE)) found.add(m[0]);

// fixed colour codes, e.g. the CM360 panels' Google blues: bg-[#f6f9fe], border-[#c6dafc], text-[#1a73e8]
const HEX_RE = /(?<![\w-])((?:[a-z]+(?:-[a-z]+)*(?:\/[a-z]+)?:)*)(bg|text|border(?:-[trblxy])?)-\[#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\](?:\/(\d{1,3}))?(?![\w-])/g;
const hexFound = new Set();
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(HEX_RE)) hexFound.add(m[0]);
const luminance = hex => {
  const h = hex.length === 3 ? hex.replace(/./g, c => c + c) : hex;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** light fills become a faint tint of themselves on the grey, light lines a dim one, dark text a lighter one */
function darkForHex(kind, hex) {
  const L = luminance(hex);
  if (kind === 'bg') return L > 0.6 ? `color-mix(in srgb, #${hex} 9%, #1b1c1f)` : null;
  if (kind === 'line') return L > 0.5 ? `color-mix(in srgb, #${hex} 28%, #2f3136)` : null;
  return L < 0.3 ? `color-mix(in srgb, #${hex} 55%, #ffffff)` : null;
}

// ---------------------------------------------------------------- write
const esc = s => s.replace(/[:/.[\]!]/g, c => `\\${c}`);
const withAlpha = (v, a) => (a == null ? v : `color-mix(in srgb, ${v} ${a}%, transparent)`);
const SCREENS = { sm: '40rem', md: '48rem', lg: '64rem', xl: '80rem', '2xl': '96rem' };
const PSEUDO = { hover: ':hover', focus: ':focus', 'focus-visible': ':focus-visible', 'focus-within': ':focus-within', active: ':active', disabled: ':disabled', checked: ':checked' };
const SIDE = { t: 'top', r: 'right', b: 'bottom', l: 'left' };

const rules = [];
let skipped = 0;
for (const cls of [...found].sort()) {
  const m = new RegExp(RE.source).exec(cls);
  const variants = m[1] ? m[1].slice(0, -1).split(':') : [];
  let util = m[2];
  const hue = m[3];
  const shade = m[4];
  const alpha = m[5];
  const color = shade ? `${hue}-${shade}` : hue;
  if (!shade && hue !== 'white') continue;

  let placeholder = false;
  if (util === 'placeholder') {
    // placeholder-slate-400 (old style) is a text colour of ::placeholder
    placeholder = true;
    util = 'text';
  }
  const kind = util === 'bg' || util === 'from' || util === 'via' || util === 'to' ? 'bg' : util === 'text' ? 'text' : 'line';
  // see-through white (bg-white/10 ...) is frosted glass on a navy band: it stays
  const mapped = color === 'white' && alpha != null && Number(alpha) < 50 ? null : darkFor(kind, color);
  // a base class that keeps its colour needs no rule; a variant is always written (it must beat a remapped base)
  if (!mapped && !variants.length) continue;
  const value = withAlpha(mapped ?? `var(--color-${color})`, alpha);

  // selector
  let sel = `.${esc(cls)}`;
  let prefix = 'html.dark ';
  let media = null;
  for (const v of variants) {
    if (SCREENS[v]) media = SCREENS[v];
    else if (PSEUDO[v]) sel += PSEUDO[v];
    else if (v === 'placeholder') placeholder = true;
    else if (/^group-hover(\/[a-z]+)?$/.test(v)) prefix += `.${esc(v.replace('-hover', ''))}:hover `;
    else if (/^group-focus-within(\/[a-z]+)?$/.test(v)) prefix += `.${esc(v.replace('-focus-within', ''))}:focus-within `;
    else {
      skipped++;
      sel = null;
      break;
    }
  }
  if (!sel) continue;
  if (placeholder) sel += '::placeholder';

  let body;
  if (util === 'bg') body = `background-color: ${value};`;
  else if (util === 'text') body = `color: ${value};`;
  else if (util === 'border') body = `border-color: ${value};`;
  else if (util.startsWith('border-')) {
    const s = util.slice(7);
    const sides = s === 'x' ? ['left', 'right'] : s === 'y' ? ['top', 'bottom'] : [SIDE[s]];
    body = sides.map(x => `border-${x}-color: ${value};`).join(' ');
  } else if (util === 'ring') body = `--tw-ring-color: ${value};`;
  else if (util === 'from') body = `--tw-gradient-from: ${value};`;
  else if (util === 'via') body = `--tw-gradient-via: ${value};`;
  else if (util === 'to') body = `--tw-gradient-to: ${value};`;
  else if (util === 'divide') {
    sel = `${sel} > :not(:last-child)`;
    body = `border-color: ${value};`;
  }
  const rule = `${prefix}${sel} { ${body} }`;
  rules.push(media ? `@media (width >= ${media}) { ${rule} }` : rule);
}

for (const cls of [...hexFound].sort()) {
  const m = new RegExp(HEX_RE.source).exec(cls);
  const variants = m[1] ? m[1].slice(0, -1).split(':') : [];
  const util = m[2];
  const kind = util === 'bg' ? 'bg' : util === 'text' ? 'text' : 'line';
  const mapped = darkForHex(kind, m[3]);
  if (!mapped && !variants.length) continue;
  const value = withAlpha(mapped ?? `#${m[3]}`, m[4]);
  let sel = `.${esc(cls.replace(/#/g, '#'))}`.replace(/#/g, '\\#');
  let ok = true;
  for (const v of variants) {
    if (PSEUDO[v]) sel += PSEUDO[v];
    else ok = false;
  }
  if (!ok) continue;
  const body =
    util === 'bg' ? `background-color: ${value};` : util === 'text' ? `color: ${value};` : util === 'border' ? `border-color: ${value};` : `border-${SIDE[util.slice(7)]}-color: ${value};`;
  rules.push(`html.dark ${sel} { ${body} }`);
}

// on the code panels and tooltips that stay dark, faint text keeps its light-theme shade
const keepOnDark = ['slate-300', 'slate-400', 'slate-500']
  .map(c => `html.dark :is(.bg-slate-800, .bg-slate-900, .bg-slate-950) .text-${c}, html.dark .text-${c}:is(.bg-slate-800, .bg-slate-900, .bg-slate-950) { color: var(--color-${c}); }`)
  .join('\n');

const css = `/* Generated by scripts/gen-dark-css.mjs from the colour classes in src/. Do not edit: run the script instead. */
/* ${rules.length} rules${skipped ? `, ${skipped} classes with unsupported variants left as they are` : ''} */

${rules.join('\n')}

${keepOnDark}
`;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, css);
console.log(`dark.generated.css: ${rules.length} rules${skipped ? `, ${skipped} skipped` : ''}`);
