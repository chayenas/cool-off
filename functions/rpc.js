// Same-origin Solana RPC for the FOMO record: forwards two read-only methods to SOLANA_RPC_URL
// (a keyed provider such as Helius) so the key stays server-side. Public RPCs throttle browsers hard.
const ALLOWED = new Set(['getSignaturesForAddress', 'getTransaction']);

export async function onRequestPost({ request, env }) {
  if (!env.SOLANA_RPC_URL) return json({ error: { code: -1, message: 'SOLANA_RPC_URL not set' } }, 503);
  const text = await request.text();
  if (text.length > 2048) return json({ error: { code: -2, message: 'request too large' } }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: { code: -3, message: 'bad json' } }, 400); }
  if (Array.isArray(body) || !ALLOWED.has(body.method)) return json({ error: { code: -4, message: 'method not allowed' } }, 403);
  const r = await fetch(env.SOLANA_RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: body.id ?? 1, method: body.method, params: body.params }) });
  return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

const json = (o, status) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
