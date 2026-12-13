// Edge-only helpers for the share cards: a cached token summary and the SVG -> PNG step.
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import wasm from '@resvg/resvg-wasm/index_bg.wasm';
import { summarize } from './card.js';
import { cgGet } from './cg.js';

// Production has the CoinGecko key and reads through cgGet. A deployment WITHOUT the key (preview branches: the secrets are
// production-only) would fall to the keyless GeckoTerminal API, which answers 429 to Cloudflare's shared egress addresses.
// So a keyless deployment first asks the production site's own public /gt proxy, and only then GeckoTerminal.
const PROD = 'https://cool-off.pages.dev';
const getter = origin => async (env, path) => {
  if (env.CG_KEY || origin === PROD) return cgGet(env, path);
  try {
    const r = await fetch(PROD + '/gt' + path, { headers: { accept: 'application/json' } });
    if (r.ok) return await r.json();
  } catch (_) {}
  return cgGet(env, path);
};

const K = 'https://cooloff-cache.internal';
export const TTL = 600; // seconds a reading (and its card) is reused at the edge

// One reading per mint per 10 minutes, shared by /t/<mint> (meta text) and /og/<mint>.png (the picture),
// so a crawler that fetches both costs two CoinGecko calls, not four. Failures are remembered for a minute.
export async function getSummary(env, mint, waitUntil, origin) {
  const cache = caches.default, key = new Request(`${K}/sum/v1/${mint}`);
  const hit = await cache.match(key);
  if (hit) { const j = await hit.json(); return j.err ? null : j }
  let s = null, err = '';
  try { s = await summarize(env, mint, getter(origin)) } catch (e) { err = String(e && e.message || e) }
  const put = cache.put(key, new Response(JSON.stringify(s || { err }), { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${s ? TTL : 60}` } }));
  waitUntil ? waitUntil(put) : await put;
  return s;
}
// cache only: never calls upstream
export async function peekSummary(mint) {
  const hit = await caches.default.match(new Request(`${K}/sum/v1/${mint}`));
  if (!hit) return null; const j = await hit.json(); return j.err ? null : j;
}

let ready = null, fonts = null;
const FONTS = ['CoNews', 'CoNewsItalic', 'CoMono']; // subsets of Newsreader 500, Newsreader italic 400, IBM Plex Mono 500 in public/og-fonts
export async function renderPng(env, origin, svg) {
  ready ||= initWasm(wasm).catch(e => { ready = null; throw e });
  fonts ||= Promise.all(FONTS.map(async f => {
    const r = await env.ASSETS.fetch(new Request(`${origin}/og-fonts/${f}.ttf`));
    if (!r.ok) throw new Error('font ' + f + ' ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  })).catch(e => { fonts = null; throw e });
  const [, fontBuffers] = await Promise.all([ready, fonts]);
  const r = new Resvg(svg, { font: { fontBuffers, loadSystemFonts: false, defaultFontFamily: 'CoNews' } });
  const img = r.render(), png = img.asPng();
  img.free(); r.free();
  return png;
}
export const imgKey = mint => new Request(`${K}/og/v1/${mint}.png`);
