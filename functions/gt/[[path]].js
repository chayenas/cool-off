// Cached proxy to the CoinGecko onchain API: /gt/<path> -> <upstream>/<path>
// Port of server.py fetch(): edge cache with short TTLs, retry on 429, serve stale if upstream fails.
import { upstream } from '../../lib/cg.js';

const TTL = [['ohlcv', 120], ['trending', 90]];

export async function onRequestGet({ request, env, params, waitUntil }) {
  const url = new URL(request.url);
  const path = '/' + [].concat(params.path || []).join('/') + url.search;
  const ttl = (TTL.find(([k]) => path.includes(k)) || [0, 60])[1];
  const cache = caches.default;
  const key = new Request('https://cooloff-cache.internal/gt' + path);
  const hit = await cache.match(key);
  if (hit) {
    const age = (Date.now() - +hit.headers.get('x-cached-at')) / 1000;
    if (age < ttl) return out(await hit.text(), 200);
  }
  const { base, headers } = upstream(env);
  let r;
  for (let a = 0; a < 3; a++) {
    r = await fetch(base + path, { headers: { accept: 'application/json', ...headers } });
    if (r.status !== 429) break;
    await new Promise(s => setTimeout(s, 2500 * (a + 1)));
  }
  const body = await r.text();
  if (r.ok) {
    waitUntil(cache.put(key, new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=3600', 'x-cached-at': String(Date.now()) } })));
    return out(body, 200);
  }
  if (hit) return out(await hit.text(), 200); // stale is better than nothing
  return out(body || '{"error":"upstream busy"}', r.status || 503);
}

function out(body, status) {
  return new Response(body, { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
