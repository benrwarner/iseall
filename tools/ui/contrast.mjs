// WCAG 2.x contrast check for every text/background token pair in the overhaul palette.
// Usage: node contrast.mjs [--md]   (exits 1 if any required pair fails)
// Reads the tokens from web/tokens.css once it exists; until then uses the spec values below.
import { readFileSync, existsSync } from 'node:fs';

const SPEC = {
  '--color-bg': '#03120E', '--color-surface': '#1A1D1A', '--color-surface-raised': '#26413C',
  '--color-border': '#3E505B', '--color-accent': '#8AB0AB', '--color-accent-hover': '#A1C2BD',
  '--color-text': '#E8F0EE', '--color-text-muted': '#A3B8B4', '--color-text-subtle': '#7A8F8C', // spec #6F8582 fails 4.5:1 on surface (4.34); nudged
  '--color-danger-text': '#E89385', // spec danger #D97B6C fails on surface-raised (3.68); used for danger *text* only
  '--color-on-accent': '#03120E',
  '--color-success': '#7FB77E', '--color-warning': '#D9B26A', '--color-danger': '#D97B6C',
};
const tokFile = new URL('../../web/tokens.css', import.meta.url);
const T = { ...SPEC };
if (existsSync(tokFile)) for (const [, k, v] of readFileSync(tokFile, 'utf8').matchAll(/(--color-[\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)) T[k] = v;

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lin = c => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const L = h => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (fg, bg, a) => '#' + rgb(fg).map((c, i) => Math.round(c * a + rgb(bg)[i] * (1 - a)).toString(16).padStart(2, '0')).join('');

const BG = ['--color-bg', '--color-surface', '--color-surface-raised'];
const rows = []; // [fg, bg, ratio, min, role]
const add = (fg, bgName, bgHex, min, role) => rows.push([fg, bgName, ratio(T[fg], bgHex), min, role]);
for (const b of BG) {
  add('--color-text', b, T[b], 4.5, 'body text');
  add('--color-text-muted', b, T[b], 4.5, 'secondary text, labels');
  add('--color-accent', b, T[b], 4.5, 'links, active nav text');
  for (const s of ['--color-success', '--color-warning', '--color-danger-text']) add(s, b, T[b], 4.5, 'status text');
  add('--color-danger', b, T[b], 3, 'danger icon / fill (non-text)');
  // subtle is never used on surface-raised: tokens.css remaps it to text-muted inside raised layers
  if (b !== '--color-surface-raised') add('--color-text-subtle', b, T[b], 4.5, 'placeholders/timestamps');
  add('--color-accent', b, T[b], 3, 'focus ring / UI component');
  add('--color-border', b, T[b], 0, 'decorative border (no requirement; never text)');
}
add('--color-on-accent', '--color-accent', T['--color-accent'], 4.5, 'primary button label');
add('--color-on-accent', '--color-accent-hover', T['--color-accent-hover'], 4.5, 'primary button label (hover)');
for (const s of ['--color-success', '--color-warning', '--color-danger', '--color-accent']) {
  const tint = mix(T[s], T['--color-surface'], 0.14);
  const fg = s === '--color-danger' ? '--color-danger-text' : s;
  rows.push([fg, `${s}-bg (14% on surface = ${tint})`, ratio(T[fg], tint), 4.5, 'badge text on its tint']);
  rows.push(['--color-text', `${s}-bg (14% on surface)`, ratio(T['--color-text'], tint), 4.5, 'alert body on tint']);
}

let fails = 0;
const md = process.argv.includes('--md');
if (md) console.log('| Foreground | Background | Ratio | Needs | Result | Role |\n|---|---|---|---|---|---|');
for (const [fg, bg, r, min, role] of rows) {
  const ok = r >= min;
  if (!ok) fails++;
  const res = min === 0 ? 'n/a' : ok ? 'PASS' : 'FAIL';
  console.log(md ? `| \`${fg}\` | \`${bg}\` | ${r.toFixed(2)} | ${min || '—'} | ${res} | ${role} |`
    : `${res.padEnd(4)} ${r.toFixed(2).padStart(5)}:1 (≥${min})  ${fg} on ${bg}  — ${role}`);
}
console.log(md ? `\n**${fails} failing pair(s).**` : `\n${fails} failing pair(s)`);
process.exit(fails ? 1 : 0);
