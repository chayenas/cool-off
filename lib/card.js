// Share cards for cool-off: the token summary (same verdict rules as check()/render() in index.html)
// and the 1200x630 engraving as an SVG string. No DOM, no canvas: runs in a Pages Function and in node.
// Sea maths are a still frame of the hero's etch engine (index.html, etchRender), re-drawn as SVG paths.
import { cgGet } from './cg.js';

/* ---------- rules: all in lib/verdict.js, shared with the page ---------- */
import { BASE, TH, H, DIP, WORD, verdict } from './verdict.js';
export { BASE, TH, H, DIP, WORD };
export const HEAT = { cold: '#2c4766', warm: '#9a6a12', hot: '#b8361b' };
const INK = '#16140f', PAPER = '#f1ede4', VERM = '#b8361b', MUTE = '#6f695e', INK2 = '#3a362e';

export const isMint = s => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s || '');
// a move that rounds to zero prints as 0%, never -0% or +0%
export const pctf = (x, d = 1) => { const t = (x * 100).toFixed(d); return (+t === 0 ? (0).toFixed(d) : (x >= 0 ? '+' : '') + t) + '%' };
export const usd = p => p >= 1 ? '$' + p.toFixed(2) : p >= 0.01 ? '$' + p.toFixed(4) : '$' + p.toPrecision(3);
// the move as printed on cards: one decimal, none once it is huge
export const move = x => pctf(x, Math.abs(x) >= 10 ? 0 : 1).replace('-', '\u2212');

// Same read as check() on the page: token -> its top pool -> 1000 hourly candles in USD, plus the token info for the
// safety chips (3 CoinGecko calls, the reading is cached 10 minutes at the edge). The verdict itself is verdict() from lib/verdict.js.
export const safeInput = (poolAttr, infoAttr) => ({
  reserveUsd: poolAttr && poolAttr.reserve_in_usd, createdAt: poolAttr && poolAttr.pool_created_at,
  top10: infoAttr && infoAttr.holders && infoAttr.holders.distribution_percentage && infoAttr.holders.distribution_percentage.top_10,
  gtScore: infoAttr && infoAttr.gt_score,
});
export async function summarize(env, mint, get = cgGet) {
  const tk = await get(env, `/networks/solana/tokens/${mint}?include=top_pools`);
  const ta = tk.data.attributes, pools = tk.included || [];
  if (!pools.length) throw new Error('no pool');
  const pool = pools[0].attributes.address, pname = pools[0].attributes.name;
  const [oh, info] = await Promise.all([
    get(env, `/networks/solana/pools/${pool}/ohlcv/hour?aggregate=1&limit=1000&currency=usd&token=${mint}`),
    get(env, `/networks/solana/tokens/${mint}/info`).catch(() => null),
  ]);
  const o = oh.data.attributes.ohlcv_list.slice().sort((a, b) => a[0] - b[0]);
  const v = verdict(o, +ta.price_usd, safeInput(pools[0].attributes, info && info.data && info.data.attributes));
  return { mint, symbol: String(ta.symbol || ''), name: String(ta.name || ''), decimals: +ta.decimals, pname, price: v.price, ch6: v.ch6,
    code: v.code, kind: v.heat, word: v.word, lower: v.lower, own: v.own, pumps: v.pumps, cheaper: v.cheaper, reason: v.safety.reason, canOrder: v.canOrder,
    wait: v.wait, closes: o.slice(-48).map(r => r[4]), at: Date.now() };
}

// text for meta tags, the Blink and the share line
export function blurb(s) {
  const sym = clean(s.symbol, 16) || s.mint.slice(0, 4) + '\u2026' + s.mint.slice(-4), m0 = pctf(s.ch6, 0);
  const title = `${sym} ${m0} in 6h. ${s.word} · cool-off`;
  const desc = s.code === 'avoid'
    ? `${sym} moved ${m0} in six hours, but it fails our safety check. ${s.reason} Cool-Off will not set a limit order on it.`
    : s.code === 'cool'
      ? (s.own
        ? `${sym} is up ${m0.replace(/^\+/, '')} in six hours. It was cheaper six hours later after ${Math.round(s.lower * 100)}% of this pool's past pumps (${s.pumps} on record). A cooler price: ${usd(s.wait)}.`
        : `${sym} is up ${m0.replace(/^\+/, '')} in six hours. After 15%+ pumps, Solana meme coins were cheaper six hours later ${Math.round(BASE.lower * 100)}% of the time in our backtest. A cooler price: ${usd(s.wait)}.`)
      : s.code === 'hot'
        ? `${sym} is up ${m0.replace(/^\+/, '')} in six hours, and this pool usually kept running after pumps: only ${s.cheaper} of its last ${s.pumps} were cheaper six hours later. A lower limit at ${usd(s.wait)} is a gamble here.`
        : `${sym} moved ${m0} in six hours. No pump right now, so buy normally. Don't buy the top.`;
  return { sym, title, desc };
}

/* ---------- drawing helpers ---------- */
const f1 = v => '' + Math.round(v * 10) / 10;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// the bundled fonts cover Basic Latin + Latin-1; anything else (emoji, CJK) is dropped rather than drawn as tofu
export function clean(s, max) {
  let t = String(s || '').replace(/[^\x20-\x7e\u00a1-\u00ff]/g, '').replace(/\s+/g, ' ').trim();
  if (max && t.length > max) t = t.slice(0, max - 1).trimEnd() + '\u2026';
  return t;
}
const sstep = v => { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v) };
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
function smooth(a, k) { return a.map((_, i) => { let s = 0, n = 0; for (let j = -k; j <= k; j++) { const v = a[i + j]; if (v !== undefined) { s += v; n++ } } return s / n }) }
function samp(pr, x) {
  const n = pr.length - 1, f = x * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
  const a = pr[Math.max(0, i - 1)], b = pr[i], c = pr[i + 1], d = pr[Math.min(n, i + 2)];
  return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
const DEFAULT = (() => { const a = []; for (let i = 0; i < 60; i++) { const x = i / 59; a.push(.16 + .05 * Math.sin(x * 9) + .05 * Math.sin(x * 4 + 1) + .75 * Math.exp(-Math.pow((x - .8) / .09, 2)) * (x < .8 ? 1 : 1.25)) } return a })();

function mkCloud(seed, W, Hc) {
  const r = rng(seed), n = 4 + Math.floor(r() * 3), bumps = [], rows = [];
  for (let i = 0; i < n; i++) bumps.push([(i / (n - 1) - .5) * W * .78 + (r() - .5) * W * .08, Hc * (.4 + .6 * Math.sin(Math.PI * (i + .5) / n)) * (.8 + r() * .4)]);
  for (let y = 0; y < Hc * 1.3; y += 2.7) {
    const iv = []; for (const [bx, br] of bumps) { if (br > y) { const c = Math.sqrt(br * br - y * y) * 1.25; iv.push([bx - c, bx + c]) } }
    iv.sort((a, b) => a[0] - b[0]); let cur = null; for (const v of iv) { if (cur && v[0] <= cur[1]) cur[1] = Math.max(cur[1], v[1]); else { cur && rows.push(cur); cur = [v[0], v[1], y] } } cur && rows.push(cur);
    const q = rows[rows.length - 1]; if (q) { q[0] += r() * 7 + y * .9; q[1] -= r() * 5 }
  }
  return rows.filter(q => q[1] - q[0] > 3);
}
function cloud(seed, cx, cy, W, Hc, s, a) {
  let d = ''; for (const q of mkCloud(seed, W, Hc)) d += `M${f1(cx + q[0] * s)} ${f1(cy - q[2] * s)}H${f1(cx + q[1] * s)}`;
  return `<path d="${d}" stroke="${INK}" stroke-width="${f1(.75 * s)}" stroke-opacity="${a}" fill="none"/>`;
}
function gull(x, y, s, fl) {
  const lift = s * (.15 + .6 * fl);
  return `<path d="M${f1(x - s)} ${f1(y - lift)}Q${f1(x - s * .45)} ${f1(y - lift * .4 - s * .35)} ${f1(x)} ${f1(y)}Q${f1(x + s * .45)} ${f1(y - lift * .4 - s * .35)} ${f1(x + s)} ${f1(y - lift)}" stroke="${INK}" stroke-width="1.5" fill="none" stroke-opacity=".8" stroke-linecap="round"/>`;
}

// the catboat from drawBoat(), still frame. local units: bow toward +x, waterline y=0
function boat(x, y, s, rot) {
  const MX = 11, TRUCK = -68, HEAD = -63, TKY = -23.4, CLX = -23, CLY = -21.6, billow = 1.2;
  const r = 2.8 + billow * .9, qx = (MX + CLX) / 2 - .76 * 2 * r, qy = (HEAD + CLY) / 2 - .65 * 2 * r;
  const sail = `M${MX} ${HEAD}Q${f1(qx)} ${f1(qy)} ${CLX} ${CLY}L${MX} ${TKY}Z`;
  const P = (d, w, a = 1, fill = 'none', stroke = INK) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"${a < 1 ? ` stroke-opacity="${a}"` : ''}/>`;
  let g = `<g transform="translate(${f1(x)} ${f1(y + .8 * s)}) rotate(${f1(rot * 180 / Math.PI)}) scale(${s})" stroke-linecap="round" stroke-linejoin="round">`;
  g += `<clipPath id="sl"><path d="${sail}"/></clipPath>` + P(sail, 0, 1, PAPER, 'none') + '<g clip-path="url(#sl)">';
  for (let j = 1; j <= 5; j++) { const d = j * 5.6; g += P(`M${f1(MX + d)} ${HEAD}Q${f1(qx + d)} ${f1(qy)} ${f1(CLX + d)} ${f1(CLY + d * .053)}`, .5, .8 - j * .06) }
  g += '</g>' + P(sail, 1);
  g += P(`M${MX} -3V${TRUCK}`, 1.5) + P(`M${MX} -22L-24.5 -20.3`, 1.25);
  g += P(`M${MX} ${HEAD - 1}L27.6 -11.4M-18 -20.6Q-19.5 -14 -23.6 -8`, .55, .9);
  { let d = `M${MX} ${TRUCK}`; for (let i = 1; i <= 5; i++) d += `L${f1(MX + i * 2.5)} ${f1(TRUCK + 1.4 + Math.sin(2.2 - i * 1.1) * 1.7 * (i / 5))}`; g += P(d + `L${MX} ${TRUCK + 2.8}Z`, .8, 1, INK) }
  // the one who waits
  g += '<g transform="translate(0 -1.3)">';
  g += P('M-16 -3L-15.5 -11Q-15.2 -13.7 -13 -13.6Q-11 -13.4 -10.8 -11L-10.2 -3Z', 1, 1, INK);
  g += P('M-11.5 -6.2L-6.6 -7.4L-6 -3', 2.1) + P('M-14.2 -11.8L-17.2 -8.6L-19.6 -9.2', 1.3);
  g += `<circle cx="-12.3" cy="-16" r="2.2" fill="${PAPER}" stroke="${INK}" stroke-width=".9"/>`;
  g += P('M-14.6 -16.4A2.3 2.3 0 0 1 -10 -16.4Z', .9, 1, INK) + P('M-15.2 -16.3L-8.7 -16.5', 1);
  g += '</g>';
  const hull = 'M-21.9 5L-25.4 -8C-10 -5 9 -5.6 27.8 -11.5Q26.2 -4 18 5';
  g += P(hull + 'Z', 0, 1, PAPER, 'none') + P(hull, 1.15);
  g += P('M-24.9 -6.1C-10 -3.2 9 -3.8 27 -9.3', .55, .85) + P('M-24.3 -3.9C-10 -1.2 8 -1.8 25.6 -6.6', .5, .7) + P('M-23.7 -1.7C-10 .6 7 .1 23.6 -3.2', .5, .5);
  g += P('M-25 -6.4L-28 -5.8L-27.2 5', 1) + P('M-27 -7.6L-18 -10.8', 1.15);
  return g + '</g>';
}

// the logo: vermilion half sun sinking into engraved sea lines (30x30 box)
function logo(x, y, size) {
  return `<g transform="translate(${x} ${y}) scale(${size / 30})" fill="none" stroke-linecap="round"><g stroke="${INK}" stroke-width="1.3"><path d="M2 17.4C6 16.6 9 18.2 13 17.4S22 16.4 28 17.5"/><path d="M4.6 21C8 20.3 10.6 21.7 14 21S21.5 20.2 25.6 21.1" stroke-opacity=".75"/><path d="M7.6 24.5C10 24 12.2 25 15 24.5S20.4 24 22.8 24.6" stroke-opacity=".55"/><path d="M11 27.9C12.6 27.6 14 28.2 15.6 27.9S18.2 27.6 19.4 27.9" stroke-opacity=".4"/></g><path d="M7.4 14.4A7.6 7.6 0 0 1 22.6 14.4" stroke="${VERM}" stroke-width="1.5"/><path d="M15 2.2V4M6.4 5.6L7.7 6.9M23.6 5.6L22.3 6.9" stroke="${VERM}" stroke-width="1"/></g>`;
}

// the big half sun of the default card: engraved with horizontal lines that thin out toward the top, rays above
function sun(cx, cy, R) {
  let g = `<g fill="none" stroke="${VERM}" stroke-linecap="round">`;
  g += `<path d="M${f1(cx - R)} ${cy}A${R} ${R} 0 0 1 ${f1(cx + R)} ${cy}" stroke-width="2.6"/>`;
  let d = ''; for (let yy = 7; yy < R - 4; yy += 6.5) { const hw = Math.sqrt(R * R - yy * yy) - 7, t = yy / R; d += `M${f1(cx - hw * (1 - t * .55))} ${f1(cy - yy)}H${f1(cx + hw)}` }
  g += `<path d="${d}" stroke-width="1.05" stroke-opacity=".7"/>`;
  d = ''; for (let i = 0; i < 13; i++) { const a = Math.PI * (1 + (i + .5) / 13), r0 = R + 13, r1 = R + (i % 2 ? 30 : 46); d += `M${f1(cx + Math.cos(a) * r0)} ${f1(cy + Math.sin(a) * r0)}L${f1(cx + Math.cos(a) * r1)} ${f1(cy + Math.sin(a) * r1)}` }
  return g + `<path d="${d}" stroke-width="1.5" stroke-opacity=".85"/></g>`;
}

/* ---------- the plate ---------- */
// s = a summary from summarize(), or null for the home card
export function cardSVG(s) {
  if (s && !s.code) s = { ...s, code: s.kind === 'hot' ? 'cool' : 'clear', kind: s.kind === 'hot' ? 'hot' : 'cold' }; // design samples from build-og.mjs
  const W = 1200, Hh = 630, tok = !!s;
  const heat = tok ? HEAT[s.kind] : VERM, en = tok ? (s.kind === 'hot' ? 1.4 : .75) : 1;
  // profile, as setProfile(): log closes, normalised, lightly smoothed, plus a short dashed lee slope past "now"
  let profile = DEFAULT, nowX = 1;
  if (tok) {
    const l = s.closes.map(Math.log), lo = Math.min(...l), hi = Math.max(...l), r = hi - lo || 1;
    const next = smooth(l.map(v => .1 + .85 * (v - lo) / r), 1), n = next.length, m = Math.max(4, Math.round(n * .15)), lv = next[n - 1];
    for (let i = 1; i <= m; i++) next.push(lv * (1 - .62 * sstep(i / m)));
    nowX = (n - 1) / (n + m - 1); profile = next;
  }
  const N = 44, steps = 180, S1 = steps + 1, t = 4000;
  const base = 504, amp = tok ? 296 : 300, fan = 44, kf = .83;
  // keep the lettering corner clear, like the hero does for its headline
  const env = x => .22 + .78 * Math.min(1, Math.max(0, (x - (tok ? .42 : .3)) / (tok ? .25 : .3))) ** 1.5;
  const S0 = new Float32Array(S1), P = new Float32Array(S1), G = new Float32Array(S1), LX = new Float32Array(N * S1), LY = new Float32Array(N * S1);
  let bv = -1, ci = 0;
  for (let i = 0; i < S1; i++) { const p = Math.max(0, samp(profile, i / steps)) * env(i / steps); S0[i] = p; if (p > bv) { bv = p; ci = i } }
  if (nowX < 1) { ci = Math.round(nowX * steps); bv = S0[ci] }
  const crestX = ci / steps, leanAmp = 30;
  for (let i = 0; i < S1; i++) { const x = i / steps; G[i] = Math.exp(-Math.pow((x - crestX) / .045, 2)); P[i] = S0[i] }
  const W0 = t / 1500, W1 = t / (700 / Math.sqrt(en)), W2 = t / (430 / Math.sqrt(en)), K0 = 7 * kf, K1 = 27 * kf, K2 = 63 * kf;
  for (let k = 0; k < N; k++) {
    const u = Math.pow(k / (N - 1), 1.35), o = k * S1, a0 = 2.6 + u * 3.2, a1 = (1.4 + u * 3.8) * en, a2 = (.7 + u * 1.7) * en, ph = u * 2.6, rise = 1 - u * .86, lk = (1 - u) * leanAmp, yo = base + u * fan;
    for (let i = 0; i < S1; i++) {
      const x = i / steps, p = P[i], calm = 1 - .8 * (p > 1 ? 1 : p);
      const flow = (a0 * Math.sin(x * K0 - W0 + u * 2) + a1 * Math.sin(x * K1 - W1 + ph) + a2 * Math.sin(x * K2 - W2 + ph * 1.6 + 1)) * calm;
      LX[o + i] = W * x + G[i] * lk; LY[o + i] = yo - amp * p * rise + flow;
    }
  }
  const line = (k, a, b) => { const o = k * S1; let d = `M${f1(LX[o + a])} ${f1(LY[o + a])}`; for (let i = a + 1; i <= b; i++) d += `L${f1(LX[o + i])} ${f1(LY[o + i])}`; return d };

  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}"><rect width="${W}" height="${Hh}" fill="${PAPER}"/>`;
  // sky
  out += cloud(7, tok ? 742 : 640, tok ? 122 : 104, 190, 40, tok ? 1.25 : 1.1, .5);
  if (!tok) out += cloud(21, 1088, 296, 160, 32, .62, .4);
  out += gull(tok ? 705 : 652, tok ? 212 : 236, 11, .7) + gull(tok ? 742 : 694, tok ? 240 : 262, 9, -.1) + gull(tok ? 668 : 628, tok ? 250 : 284, 7.5, .35);
  // where patience waits: the lowest water before the crest, clear of the lettering
  let bi = -1, bl = 1e9; const from = Math.round(steps * (tok ? .47 : .4)), to = ci - Math.round(steps * .08);
  for (let i = from; i < to; i++) if (S0[i] < bl) { bl = S0[i]; bi = i }
  if (bi < 0 || to - from < steps * .05) { bi = -1; bl = 1e9; for (let i = ci + Math.round(steps * .09); i < steps - Math.round(steps * .04); i++) if (S0[i] < bl) { bl = S0[i]; bi = i } }
  if (bi < 0) bi = Math.round(steps * .5);
  if (!tok) bi = Math.round(steps * .585);
  bi = Math.max(4, Math.min(steps - 5, bi));
  const bx = LX[bi], by = LY[bi], slope = Math.atan2(LY[bi + 3] - LY[bi - 3], LX[bi + 3] - LX[bi - 3]);
  if (!tok) out += sun(W * .625, base - amp * S0[Math.round(steps * .625)] + 6, 104);
  out += boat(bx, by, tok ? 1.5 : 1.62, Math.max(-.3, Math.min(.3, slope)));
  // paper under the surface: the water cuts the hull (and the sun)
  out += `<path d="${line(0, 0, steps)}V${Hh}H0Z" fill="${PAPER}"/>`;
  // ink the lines
  const nowS = Math.round(nowX * steps);
  for (let k = 0; k < N; k++) {
    const u = Math.pow(k / (N - 1), 1.35), hot = k < 3, cut = hot ? nowS : steps;
    out += `<path d="${line(k, 0, cut)}" fill="none" stroke="${hot ? heat : INK}" stroke-width="${k === 0 ? 3 : f1(1.4 - u * .62)}" stroke-opacity="${k === 0 ? .96 : hot ? .8 : f1(.8 - u * .5)}" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (cut < steps) out += `<path d="${line(k, cut, steps)}" fill="none" stroke="${INK}" stroke-width="${k === 0 ? 1.7 : 1.2}" stroke-opacity=".75"${k === 0 ? ' stroke-dasharray="7 6"' : ''}/>`;
  }
  // cross hatching in the lee of the crest
  { const kmax = Math.floor(N * .62), span = Math.round(steps * .2); let d = '';
    for (let k = 3; k < kmax; k += 2) { const reach = span * (1 - k / kmax) * Math.min(1, bv * 1.3);
      for (let i = ci + 3 + (k % 4 ? 1 : 0); i < ci + reach && i < steps - 1; i += 2) { const a = k * S1 + i, b = (k + 2) * S1 + i - 1; d += `M${f1(LX[a])} ${f1(LY[a])}L${f1(LX[b])} ${f1(LY[b])}` } }
    if (d) out += `<path d="${d}" stroke="${INK}" stroke-width=".9" stroke-opacity=".5" fill="none"/>` }
  // spark at the crest (stronger when hot), a few flecks of spray
  let ti = ci; for (let i = Math.max(0, ci - 4); i <= Math.min(steps, ci + 4); i++) if (LY[i] < LY[ti]) ti = i;
  const cx = LX[ti], cy = LY[ti];
  { const R = 26 * (tok ? (s.kind === 'hot' ? 1.25 : .55) : 1.1); let d = '';
    for (let i = 0; i < 16; i++) { const a = -2.3 + i * .17, fl = .55 + .45 * Math.sin(t / (130 + i * 23) + i * 2.4) * Math.sin(t / 610 + i), r = (R + (i % 3) * 8) * Math.max(.25, fl);
      d += `M${f1(cx + Math.cos(a) * 8)} ${f1(cy + Math.sin(a) * 8)}L${f1(cx + Math.cos(a) * (8 + r))} ${f1(cy + Math.sin(a) * (8 + r))}` }
    out += `<path d="${d}" stroke="${heat}" stroke-width="1.4" stroke-opacity=".7" fill="none" stroke-linecap="round"/>`;
    if (!tok || s.kind !== 'cold') { const q = rng(11); d = ''; let dh = '';
      for (let i = 0; i < 15; i++) { const px = cx + 12 + q() * 90, py = cy - 6 - q() * 46 + (px - cx) * .32, ln = 4 + q() * 6, a = .5 + q() * .9, seg = `M${f1(px)} ${f1(py)}l${f1(Math.cos(a) * ln)} ${f1(Math.sin(a) * ln)}`; if (q() < .3) dh += seg; else d += seg }
      out += `<path d="${d}" stroke="${INK}" stroke-width="1.3" stroke-opacity=".6" fill="none" stroke-linecap="round"/><path d="${dh}" stroke="${heat}" stroke-width="1.3" stroke-opacity=".75" fill="none" stroke-linecap="round"/>` } }
  // short strokes of disturbed water by the hull
  { let d = ''; for (let i = 0; i < 4; i++) { const f = (i * .25 + .1) % 1, xx = bx - (24 + f * 30) * 1.5, yy = by + 6 + i * 3.6; d += `M${f1(xx)} ${f1(yy)}h${f1(-(8 + f * 10) * 1.5)}` }
    out += `<path d="${d}" stroke="${INK}" stroke-width="1" stroke-opacity=".4" fill="none"/>` }

  // lettering. paper halo under every glyph so the engraving never runs through a word
  const halo = `stroke="${PAPER}" stroke-width="12" stroke-linejoin="round" paint-order="stroke"`;
  const T = (x, y, size, fam, fill, txt, extra = '') => `<text x="${x}" y="${y}" font-family="${fam}" font-size="${size}" fill="${fill}" ${halo} ${extra}>${txt}</text>`;
  const mono = 'CoMono', serif = 'CoNews', ital = 'CoNewsItalic';
  // double frame, as on the site's buttons
  out += `<rect x="20.5" y="20.5" width="${W - 41}" height="${Hh - 41}" fill="none" stroke="${INK}" stroke-width="1.4"/><rect x="26.5" y="26.5" width="${W - 53}" height="${Hh - 53}" fill="none" stroke="${INK}" stroke-width=".8" stroke-opacity=".55"/>`;
  out += `<path d="M58 564.5H1142" stroke="${INK}" stroke-width="1"/>`;
  // mono captions sit on an opaque paper slip, as on the site (the mono face is fixed pitch, so the slip can be measured: .6 em per glyph)
  const M = (x, y, size, ls, anchor, spans, slip = true) => { const n = spans.reduce((a, q) => a + q[0].length, 0), w = n * (size * .6 + ls) - ls, x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
    return (slip ? `<rect x="${f1(x0 - 9)}" y="${f1(y - size - 5)}" width="${f1(w + 18)}" height="${f1(size + 13)}" fill="${PAPER}"/>` : '') + `<text x="${f1(x0)}" y="${f1(y)}" font-family="${mono}" font-size="${size}" letter-spacing="${ls}">${spans.map(q => `<tspan fill="${q[1]}">${esc(q[0])}</tspan>`).join('')}</text>` };
  out += logo(58, 50, 46) + T(118, 89, 42, serif, INK, 'cool-off', 'letter-spacing="-.8"');
  out += M(1142, 85, 15, 2.2, 'end', [['COOL-OFF.PAGES.DEV', MUTE]], false);

  if (!tok) {
    out += T(56, 248, 124, serif, INK, 'Don\u2019t buy', 'letter-spacing="-4.2"');
    out += T(54, 356, 124, ital, VERM, 'the top.', 'letter-spacing="-4.2"');
    out += T(60, 410, 23, serif, INK2, 'Paste a Solana token. See if it is the top');
    out += T(60, 440, 23, serif, INK2, 'of a wave, then buy now or wait for a cooler price.');
    // plate caption with a leader line, set to the left of the crest
    out += `<path d="M${f1(cx - 64)} ${f1(cy - 46)}L${f1(cx - 22)} ${f1(cy - 22)}" stroke="${INK2}" stroke-width="1"/>`;
    out += M(f1(cx - 70), f1(cy - 66), 13, 1.8, 'end', [['FIG. 1 \u00b7 THE PUMP, 6H', MUTE]], false);
    out += T(f1(cx - 70), f1(cy - 40), 24, ital, INK, 'the crest', 'text-anchor="end"');
    out += M(60, 594, 14, 2, 'start', [['A SOLANA TOKEN, READ IN SECONDS', MUTE]], false);
    out += M(1142, 594, 14, 2, 'end', [['DATA \u00b7 COINGECKO ONCHAIN API', MUTE]], false);
  } else {
    const sym = clean(s.symbol, 12) || s.mint.slice(0, 4) + '\u2026' + s.mint.slice(-4);
    let name = clean(s.name, 26); if (name.toLowerCase() === sym.toLowerCase()) name = '';
    out += `<text x="60" y="166" ${halo}><tspan font-family="${serif}" font-size="40" fill="${INK}" letter-spacing="-.6">${esc(sym)}</tspan><tspan font-family="${mono}" font-size="17" fill="${MUTE}" dx="16" letter-spacing=".6">${esc((name ? name + ' \u00b7 ' : '') + usd(s.price))}</tspan></text>`;
    out += s.code === 'avoid' ? T(56, 290, 92, ital, heat, esc(s.word), 'letter-spacing="-3"') : T(s.kind === 'cold' ? 60 : 54, 300, 152, ital, heat, esc(s.word), 'letter-spacing="-6"');
    out += `<text x="60" y="362" ${halo}><tspan font-family="${serif}" font-size="46" fill="${INK}" letter-spacing="-1">${esc(move(s.ch6))}</tspan><tspan font-family="${serif}" font-size="30" fill="${INK2}" dx="12">in six hours</tspan></text>`;
    const note = s.code === 'cool' ? ['WAIT FOR ', usd(s.wait), ' \u00b7 8% BELOW NOW'] : s.code === 'hot' ? [`ITS PUMPS KEPT RUNNING \u00b7 ONLY ${s.cheaper} OF ${s.pumps} CHEAPER 6H LATER`, '', ''] : s.code === 'avoid' ? ['FAILS OUR SAFETY CHECK \u00b7 NO ORDER', '', ''] : ['NO PUMP RIGHT NOW \u00b7 BUY NORMALLY', '', ''];
    out += M(60, 404, 17, 1.6, 'start', [[note[0], MUTE], [note[1], INK], [note[2], MUTE]]);
    // FIG. 1 at the crest, FIG. 2 under the boat
    const cap = `FIG. 1 \u00b7 ${sym.toUpperCase()}, LAST 48H`, capW = cap.length * 9.6, right = cx > 1000, ax = right ? Math.min(1140, cx + 46) : cx - 46;
    // the slip clears whatever water stands under it (a crest that is "now" is not always the highest point of the 48h)
    let top = cy; for (let i = 0; i < S1; i++) if (LX[i] > (right ? ax - capW : ax) - 14 && LX[i] < (right ? ax : ax + capW) + 14) top = Math.min(top, LY[i]);
    const fy = Math.max(132, Math.min(cy - 84, top - 30));
    out += `<path d="M${f1(cx)} ${f1(cy - 48)}V${f1(fy + 8)}" stroke="${INK2}" stroke-width="1"/>`;
    out += M(f1(ax), f1(fy), 13, 1.8, right ? 'end' : 'start', [[cap, MUTE]]);
    if (s.code === 'cool' || s.code === 'hot') {
      const wy = Math.min(548, by + 58), wx = Math.max(480, Math.min(1000, bx));
      out += `<path d="M${f1(bx)} ${f1(by + 14)}V${f1(wy - 18)}" stroke="${INK2}" stroke-width="1"/>`;
      out += M(f1(wx), f1(wy), 13, 1.6, 'middle', [['FIG. 2 \u00b7 ', MUTE], [usd(s.wait), INK], [s.code === 'hot' ? ', 8% LOWER' : ', A COOLER PRICE', MUTE]]);
    }
    const d = new Date(s.at || Date.now()), mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getUTCMonth()];
    const stamp = `READ ${d.getUTCDate()} ${mon} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC \u00b7 COINGECKO ONCHAIN`;
    out += T(60, 596, 25, ital, VERM, 'Don\u2019t buy the top.');
    out += M(1142, 594, 14, 2, 'end', [[stamp, MUTE]], false);
  }
  return out + '</svg>';
}
