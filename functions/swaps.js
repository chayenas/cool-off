// /swaps?address=<wallet>: the wallet's token buys, read from Helius' parsed-transaction API
// (type=SWAP), so the browser makes one request instead of hundreds of getTransaction calls.
// Returns buys older than 7h only: the FOMO record needs the price six hours after each buy.
// The Helius key is taken from SOLANA_RPC_URL (?api-key=...) and never leaves the server.
const QUOTES = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB']);
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function onRequestGet({ request, env }) {
  const address = new URL(request.url).searchParams.get('address') || '';
  if (!B58.test(address)) return json({ error: 'Not a Solana address' }, 400);
  const key = (() => { try { return new URL(env.SOLANA_RPC_URL).searchParams.get('api-key'); } catch { return null; } })();
  if (!key) return json({ error: 'Parsed history unavailable' }, 503);
  const cutoff = Date.now() / 1000 - 7 * 3600;
  let before = '', scanned = 0, recent = 0, calls = 0;
  const buys = [];
  while (calls < 6 && buys.length < 200) {
    calls++;
    const u = `https://api.helius.xyz/v0/addresses/${address}/transactions?api-key=${key}&type=SWAP&limit=100` + (before ? `&before=${before}` : '');
    let r = await fetch(u);
    for (let k = 0; k < 2 && r.status === 429; k++) { await new Promise(s => setTimeout(s, 1200 * (k + 1))); r = await fetch(u); }
    const j = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(j)) {
      // Helius stops after a search window and names the signature to continue from
      const m = j && typeof j.error === 'string' && j.error.match(/before(?:-signature)?` parameter set to ([1-9A-HJ-NP-Za-km-z]{60,90})/);
      if (m) { before = m[1]; continue; }
      if (calls === 1) return json({ error: 'History provider busy, try again' }, 502);
      break;
    }
    if (!j.length) break;
    for (const t of j) {
      scanned++;
      if (t.transactionError || !t.timestamp) continue;
      if (t.timestamp > cutoff) { recent++; continue; }
      const tt = t.tokenTransfers || [], nt = t.nativeTransfers || [];
      const paid = nt.some(x => x.fromUserAccount === address && x.amount > 1e6) ||
        tt.some(x => x.fromUserAccount === address && QUOTES.has(x.mint));
      if (!paid) continue;
      const got = {};
      for (const x of tt) if (x.toUserAccount === address && !QUOTES.has(x.mint)) got[x.mint] = (got[x.mint] || 0) + (+x.tokenAmount || 0);
      for (const [mint, amt] of Object.entries(got)) if (amt > 0) buys.push([t.signature, t.timestamp, mint, amt]);
    }
    before = j[j.length - 1].signature;
  }
  return json({ scanned, recent, buys: buys.slice(0, 200) }, 200);
}

const json = (o, status) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
