// /og/<mint>.png : the per-token share card, 1200x630 PNG, drawn at the edge (lib/card.js) and rasterised with resvg-wasm.
// Cached with the Cache API for 10 minutes. Anything that goes wrong serves the static home card instead; never a 500.
import { cardSVG, isMint } from '../../lib/card.js';
import { getSummary, renderPng, imgKey, TTL } from '../../lib/edge.js';

export async function onRequest({ request, env, params, waitUntil }) {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  try {
    const mint = String(params.file || '').replace(/\.png$/i, '');
    if (!isMint(mint)) return fallback(env, url, 'bad-mint');
    const cache = caches.default, key = imgKey(mint);
    const hit = await cache.match(key);
    if (hit) { const h = new Headers(hit.headers); h.set('x-og', 'hit'); return new Response(hit.body, { headers: h }) }
    const s = await getSummary(env, mint, waitUntil, url.origin);
    if (!s) return fallback(env, url, 'no-data');
    const t0 = Date.now(), png = await renderPng(env, url.origin, cardSVG(s));
    // the picture lives exactly as long as the reading it was drawn from, so the card text (/t) and the picture stay in step
    const left = Math.max(30, Math.round(TTL - (Date.now() - s.at) / 1000));
    const headers = { 'content-type': 'image/png', 'cache-control': `public, max-age=${left}`, 'x-og-read': new Date(s.at).toISOString() };
    waitUntil(cache.put(key, new Response(png, { headers })));
    return new Response(png, { headers: { ...headers, 'x-og': 'miss', 'x-og-ms': String(Date.now() - t0) } });
  } catch (e) {
    return fallback(env, url, 'error', e);
  }
}

async function fallback(env, url, why, e) {
  const headers = { 'content-type': 'image/png', 'cache-control': 'public, max-age=60', 'x-og': 'fallback-' + why };
  if (e) headers['x-og-error'] = String(e && e.message || e).replace(/[^\x20-\x7e]/g, ' ').slice(0, 120);
  try {
    const r = await env.ASSETS.fetch(new Request(url.origin + '/og.png'));
    if (r.ok) return new Response(r.body, { headers });
  } catch (_) {}
  return new Response(null, { status: 302, headers: { location: url.origin + '/og.png', 'cache-control': 'no-store' } });
}
