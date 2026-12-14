// Checks that the page and the functions give the same verdict.
//   node scripts/test-verdict.mjs            run on the saved fixtures in scripts/fixtures/*.json
//   node scripts/test-verdict.mjs save <mint> [origin]   save a live fixture through a running site's /gt proxy
// 1. the block mirrored into public/index.html is the same text as lib/verdict.js (minus comments and `export`)
// 2. that inline block, evaluated on its own, returns exactly what the module returns on every fixture
// 3. the card summary (lib/card.js summarize, used by /og, /t and the Blink) lands on the same word
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import * as mod from '../lib/verdict.js';
import { summarize, safeInput, blurb } from '../lib/card.js';
import { parts } from './sync-verdict.mjs';

const dir = new URL('fixtures/', import.meta.url);
if (process.argv[2] === 'save') {
  const mint = process.argv[3], origin = process.argv[4] || 'http://localhost:8811';
  const get = async p => { const r = await fetch(origin + '/gt' + p); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json() };
  const tk = await get(`/networks/solana/tokens/${mint}?include=top_pools`), pool = tk.included[0].attributes;
  const oh = await get(`/networks/solana/pools/${pool.address}/ohlcv/hour?aggregate=1&limit=1000&currency=usd&token=${mint}`);
  const info = await get(`/networks/solana/tokens/${mint}/info`).catch(() => null);
  const keep = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));
  const fx = { mint, saved: Date.now(),
    token: { data: { attributes: keep(tk.data.attributes, ['symbol', 'name', 'decimals', 'price_usd']) }, included: [{ attributes: keep(pool, ['address', 'name', 'reserve_in_usd', 'pool_created_at']) }] },
    ohlcv: oh, info: info && { data: { attributes: keep(info.data.attributes, ['gt_score', 'holders']) } } };
  mkdirSync(dir, { recursive: true });
  const name = `${String(tk.data.attributes.symbol).replace(/[^A-Za-z0-9]/g, '') || 'token'}-${mint.slice(0, 6)}.json`;
  writeFileSync(new URL(name, dir), JSON.stringify(fx));
  console.log('saved', name); process.exit(0);
}

let fail = 0; const ok = (c, msg) => { if (!c) { fail++; console.log('FAIL', msg) } };
const { want, have } = parts();
ok(want === have, 'public/index.html verdict block is out of step with lib/verdict.js: run node scripts/sync-verdict.mjs');
const page = new Function(have + '\nreturn {verdict, safety, events, BASE, TH, H, SAFE, WORD};')();
const strip = v => JSON.stringify(v);

const files = readdirSync(dir).filter(f => f.endsWith('.json')).sort();
ok(files.length >= 3, 'need at least 3 fixtures');
const seen = new Set();
for (const f of files) {
  const fx = JSON.parse(readFileSync(new URL(f, dir), 'utf8')), now = fx.saved;
  const o = fx.ohlcv.data.attributes.ohlcv_list.slice().sort((a, b) => a[0] - b[0]);
  const safe = safeInput(fx.token.included[0].attributes, fx.info && fx.info.data.attributes), price = +fx.token.data.attributes.price_usd;
  const a = mod.verdict(o, price, safe, now), b = page.verdict(o, price, safe, now);
  ok(strip(a) === strip(b), f + ': module and page copy differ');
  // the card path, fed from the same saved responses (clock pinned to the fixture so pool age is the same)
  const real = Date.now; Date.now = () => now;
  const s = await summarize({}, fx.mint, async (_, p) => p.includes('/ohlcv/') ? fx.ohlcv : p.endsWith('/info') ? (fx.info || Promise.reject(new Error('no info'))) : fx.token);
  Date.now = real;
  ok(s.code === b.code && s.word === b.word, `${f}: card says "${s.word}", page says "${b.word}"`);
  ok(Math.abs(s.ch6 - b.ch6) < 1e-12 && Math.abs(s.wait - b.wait) < 1e-12, f + ': card and page numbers differ');
  ok(s.canOrder === b.canOrder, f + ': order gate differs');
  seen.add(b.code);
  console.log(`${f.padEnd(28)} ${b.word.padEnd(18)} ${(b.ch6 * 100).toFixed(1).padStart(7)}%  pumps ${String(b.pumps).padStart(3)} (${b.cheaper} cheaper)  safety ${b.safety.chips.map(c => c.level).join('/')}  | ${blurb(s).title}`);
}
// synthetic edges of the safety rules
const S = (i) => mod.safety(i, 1e12).chips.map(c => c.level).join('/');
ok(S({}) === 'na/na/na', 'missing data must be n/a, never red');
ok(mod.safety({}, 1e12).ok, 'missing data must not block');
ok(S({ reserveUsd: 19999, createdAt: 1e12 - 3600e3, top10: '51' }) === 'red/red/red', 'all red');
ok(S({ reserveUsd: 50000, createdAt: 1e12 - 2 * 864e5, top10: '35' }) === 'amber/amber/amber', 'all amber');
ok(S({ reserveUsd: 5e6, createdAt: 1e12 - 400 * 864e5, top10: '80' }) === 'green/green/amber', 'established pool caps holders at amber');
ok(S({ reserveUsd: 5e5, createdAt: 1e12 - 400 * 864e5, gtScore: 20 }) === 'green/green/red', 'GT score stands in when holders are missing');
ok(strip(mod.safety({ reserveUsd: 1, top10: 99 }, 1e12)) === strip(page.safety({ reserveUsd: 1, top10: 99 }, 1e12)), 'safety copies differ');
console.log(fail ? `\n${fail} FAILED` : `\nall good: ${files.length} fixtures, verdicts seen: ${[...seen].join(', ')}`);
process.exit(fail ? 1 : 0);
