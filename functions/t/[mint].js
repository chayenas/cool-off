// /t/<mint> : the shareable address of a reading. Serves index.html with this token's og/twitter tags written in
// (crawlers never see a #hash). The page itself reads the mint from the path and runs the read as it does for #<mint>.
import { isMint, blurb } from '../../lib/card.js';
import { getSummary, peekSummary } from '../../lib/edge.js';

// link-preview fetchers get a live reading (bounded wait). people get the page at once: their browser does the read anyway
const BOT = /bot|crawl|spider|facebookexternalhit|facebot|slack|discord|whatsapp|telegram|preview|embed|curl|wget|skype|linkedin|pinterest|vkshare|mastodon|iframely|bluesky|cardyb|snapchat|line\/|kakao|google-inspectiontool|lighthouse/i;

export async function onRequest({ request, env, params, waitUntil }) {
  const url = new URL(request.url), mint = String(params.mint || '');
  if (!isMint(mint)) return Response.redirect(url.origin + '/', 302);
  const page = await env.ASSETS.fetch(new Request(url.origin + '/'));
  try {
    const ua = request.headers.get('user-agent') || '';
    let s = null;
    try {
      s = await peekSummary(mint);
      if (!s && (BOT.test(ua) || !/mozilla/i.test(ua))) s = await Promise.race([getSummary(env, mint, waitUntil, url.origin), new Promise(r => setTimeout(() => r(null), 4500))]);
    } catch (_) {}
    const short = mint.slice(0, 4) + '\u2026' + mint.slice(-4);
    const b = s ? blurb(s) : { sym: short, title: `Token ${short} · cool-off reading`, desc: 'Is this Solana token at the top of a wave? Cool-Off measures the last six hours and tells you whether to buy now or set a cooler price and wait.' };
    // the picture is re-drawn every 10 minutes; the hour stamp gives long-caching platforms a fresh address now and then
    const self = `${url.origin}/t/${mint}`, image = `${url.origin}/og/${mint}.png?h=${Math.floor(Date.now() / 3600000)}`;
    const alt = s ? `Engraving of ${b.sym}'s last 48 hours as a wave. ${b.title}` : 'Engraving of a sea with one steep wave and a small boat waiting in the trough.';
    const set = v => ({ element(el) { el.setAttribute('content', v) } });
    const out = new HTMLRewriter()
      .on('title', { element(el) { el.setInnerContent(b.title) } })
      .on('meta[name="description"]', set(b.desc))
      .on('link[rel="canonical"]', { element(el) { el.setAttribute('href', self) } })
      .on('meta[property="og:url"]', set(self))
      .on('meta[property="og:title"]', set(b.title))
      .on('meta[property="og:description"]', set(b.desc))
      .on('meta[property="og:image"]', set(image))
      .on('meta[property="og:image:alt"]', set(alt))
      .on('meta[name="twitter:title"]', set(b.title))
      .on('meta[name="twitter:description"]', set(b.desc))
      .on('meta[name="twitter:image"]', set(image))
      .on('meta[name="twitter:image:alt"]', set(alt))
      .transform(page);
    const h = new Headers(out.headers);
    h.set('cache-control', 'public, max-age=0, must-revalidate'); h.set('x-card', s ? 'reading' : 'generic'); h.delete('etag');
    return new Response(out.body, { status: 200, headers: h });
  } catch (e) {
    return page; // the plain page still works: its script reads the mint from the path
  }
}
