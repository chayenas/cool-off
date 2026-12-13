// Renders the static home card (public/og.png) with the same code the edge uses.
//   node scripts/build-og.mjs                 -> public/og.png
//   node scripts/build-og.mjs sample out.png [hot|warm|cold]   -> a token card from fake candles (design work, no network)
//   node scripts/build-og.mjs <mint> out.png  -> a token card from live GeckoTerminal data
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { cardSVG, summarize, WORD } from '../lib/card.js';

const root = fileURLToPath(new URL('..', import.meta.url));
await initWasm(readFileSync(root + 'node_modules/@resvg/resvg-wasm/index_bg.wasm'));
const fontBuffers = ['CoNews', 'CoNewsItalic', 'CoMono'].map(f => new Uint8Array(readFileSync(`${root}public/og-fonts/${f}.ttf`)));

const [what, outArg, kindArg] = process.argv.slice(2);
let s = null;
if (what === 'sample') {
  const kind = kindArg || 'hot', closes = [];
  let p = 0.0123, r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 48; i++) { p *= 1 + (rnd() - .5) * .05 + (kind === 'hot' && i > 38 ? .035 : kind === 'warm' && i > 40 ? .012 : kind === 'cold' && i > 30 ? -.012 : 0); closes.push(p) }
  const ch6 = kind === 'warm' ? .093 : closes[47] / closes[41] - 1; if (kind === 'warm') p = closes[41] * (1 + ch6);
  s = { mint: 'So11111111111111111111111111111111111111112', symbol: kind === 'hot' ? 'WIFHAT' : kind === 'warm' ? 'BONK' : 'POPCAT', name: kind === 'hot' ? 'dogwifhat classic' : kind === 'warm' ? 'Bonk' : 'Popcat', price: p, ch6, kind, word: WORD[kind], wait: p * .92, closes, at: Date.now() };
} else if (what) s = await summarize({}, what);

const t0 = performance.now();
const svg = cardSVG(s);
const png = new Resvg(svg, { font: { fontBuffers, loadSystemFonts: false, defaultFontFamily: 'CoNews' } }).render().asPng();
const out = outArg || root + 'public/og.png';
writeFileSync(out, png);
console.log(out, png.length, 'bytes', 'svg', svg.length, 'render ms', Math.round(performance.now() - t0), s ? `${s.symbol} ${s.kind} ${(s.ch6 * 100).toFixed(1)}%` : 'home');
