// Solana Action (Blink) for a Cool-Off reading: /api/actions/cool?mint=<mint>
// GET describes the reading (verdict, the cooler price) with the share card as its image.
// The verdict comes from lib/verdict.js, the same rules the page runs. A token with a red safety chip gets no order.
// POST returns an unsigned Jupiter Trigger limit order (USDC -> token, 8% below now, open 6 hours)
// for the visitor's wallet to sign. The server never signs and never holds funds.
import { isMint, blurb, usd } from '../../../lib/card.js';
import { getSummary } from '../../../lib/edge.js';
import { cgGet } from '../../../lib/cg.js';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const HOURS = 6, MIN_USD = 5, MAX_USD = 5000;
export const ACTION_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.4',
  'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  'content-type': 'application/json',
};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: ACTION_HEADERS });
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const onRequestOptions = () => new Response(null, { status: 204, headers: ACTION_HEADERS });

export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url), mint = url.searchParams.get('mint') || '';
  const icon = isMint(mint) ? `${url.origin}/og/${mint}.png` : `${url.origin}/og.png`;
  const s = isMint(mint) ? await getSummary(env, mint, waitUntil, url.origin) : null;
  if (!s) return json({ type: 'action', icon, title: 'Cool-Off', label: 'Unavailable', disabled: true,
    description: 'We could not read this token on CoinGecko right now. Try again in a minute.' });
  const { sym, desc } = blurb(s);
  // a token that fails the safety check gets no order button: same rule as the page (lib/verdict.js)
  if (!s.canOrder) return json({ type: 'action', icon, title: `${sym}: ${s.word}`, label: 'No order on this token', disabled: true, description: desc });
  const href = v => `/api/actions/cool?mint=${mint}&usd=${v}`, clear = s.code === 'clear';
  // no pump: the advice is to buy normally, so the order is offered as what it is, a lower buy anyway
  return json({
    type: 'action', icon, title: `${sym}: ${s.word}`, label: clear ? 'Set a lower buy anyway' : `Set limit at ${usd(s.wait)}`,
    description: `${desc} ${clear ? 'If you still want a lower price, the button' : 'The button'} sets a Jupiter limit buy in USDC at ${usd(s.wait)} (8% below now), open ${HOURS} hours. You sign it. Cool-Off never holds funds.`,
    links: { actions: [
      { type: 'transaction', label: '$10', href: href(10) },
      { type: 'transaction', label: '$25', href: href(25) },
      { type: 'transaction', label: 'Set limit', href: href('{usd}'),
        parameters: [{ name: 'usd', label: `USDC to spend (min ${MIN_USD})`, type: 'number', required: true, min: MIN_USD, max: MAX_USD }] },
    ] },
  });
}

export async function onRequestPost({ request, env, waitUntil }) {
  try {
    const url = new URL(request.url), mint = url.searchParams.get('mint') || '', amt = Number(url.searchParams.get('usd'));
    const { account } = await request.json().catch(() => ({}));
    if (!isMint(mint)) return json({ message: 'Not a Solana token' }, 400);
    if (!B58.test(account || '')) return json({ message: 'Missing wallet account' }, 400);
    if (!(amt >= MIN_USD && amt <= MAX_USD)) return json({ message: `Amount must be between $${MIN_USD} and $${MAX_USD} USDC` }, 400);
    const s = await getSummary(env, mint, waitUntil, url.origin);
    if (!s || !(s.wait > 0)) return json({ message: 'Could not read this token right now, try again in a minute' }, 503);
    if (!s.canOrder) return json({ message: `Don't buy at all. ${s.reason} Cool-Off does not set orders on tokens that fail its safety check.`.slice(0, 240) }, 422);
    let dec = s.decimals;
    if (!Number.isInteger(dec)) dec = +(await cgGet(env, `/networks/solana/tokens/${mint}`)).data.attributes.decimals;
    if (!Number.isInteger(dec) || dec < 0 || dec > 18) return json({ message: 'Token decimals unavailable' }, 503);
    // exact integer math: taking = usd / wait * 10^dec, rounded up so the effective price is never above the wait price
    // wait = mant * 10^(exp-12), kept to 12 significant digits whatever the price scale
    const exp = Math.floor(Math.log10(s.wait)), mant = BigInt(Math.round(s.wait / 10 ** exp * 1e12));
    const making = BigInt(Math.round(amt * 1e6));
    let num = making * 10n ** BigInt(dec) * 10n ** 12n, den = 1000000n * mant;
    if (exp >= 0) den *= 10n ** BigInt(exp); else num *= 10n ** BigInt(-exp);
    const taking = (num + den - 1n) / den;
    const r = await fetch('https://lite-api.jup.ag/trigger/v1/createOrder', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inputMint: USDC, outputMint: mint, maker: account, payer: account, computeUnitPrice: 'auto',
        params: { makingAmount: making.toString(), takingAmount: taking.toString(), expiredAt: String(Math.floor(Date.now() / 1000) + HOURS * 3600) } }),
    });
    const j = await r.json().catch(() => ({}));
    if (!j.transaction) return json({ message: 'Jupiter could not build the order: ' + String(j.error || j.cause || r.status).slice(0, 140) }, 502);
    const { sym } = blurb(s);
    return json({ type: 'transaction', transaction: j.transaction,
      message: `Limit buy: $${amt} of ${sym} at ${usd(s.wait)} or better, open ${HOURS} hours. Cancel anytime on jup.ag.` });
  } catch (e) {
    return json({ message: 'Something went wrong building the order' }, 500);
  }
}
