<p align="center"><img src="docs/banner.png" alt="Cool-Off: don't buy the top." width="100%"></p>

# Cool-Off

**Don't buy the top.** Paste a Solana token. Cool-Off reads its pool on CoinGecko, measures the last six hours, and tells you whether to buy now or set a cooler price and wait.

Live: **https://cool-off.pages.dev** · Proof: **https://cool-off.pages.dev/proof.html** · Track: Consumer Apps (Long Tail hackathon, CoinGecko API x Superteam)

| | |
|---|---|
| ![Landing](docs/1-landing.png) | ![A reading](docs/2-reading.png) |
| ![FOMO record](docs/3-fomo-record.png) | ![Proof](docs/4-proof.png) |

## What it does

1. **Read the wave.** For any Solana mint, Cool-Off pulls the token's top pool and its hourly candles from CoinGecko, then measures the move over the last six hours. Up 15% or more reads *hot* (cool off), 5 to 15% *warm*, anything less *all clear*.
2. **Set a cooler price.** When it is hot, it suggests a price 8% below now and builds a **Jupiter limit order** (Trigger API) that you sign in your own wallet (Phantom, Solflare, Backpack). It only buys if the price cools to that level, and it is open for **6 hours**, the same window the backtest measured. Cool-Off never holds funds and adds no fee. **Buy at market anyway** sits right beside it.
3. **Your FOMO record.** Paste a wallet. Cool-Off reads up to 200 of its swaps older than seven hours (parsed history from Helius, falling back to plain Solana RPC), prices each buy with CoinGecko pool candles, and counts the buys made right after a 15% pump, plus what waiting six hours would have saved or cost. Typical wallet: 8 to 20 seconds.
4. **Share it as a Blink.** Every reading has a link (`/t/<mint>`) with its own server-rendered share card (`/og/<mint>.png`), and the same reading is a **Solana Action**: `/api/actions/cool?mint=<mint>` shows the verdict and sets the cooler limit ($10, $25 or any amount) from any Blink-aware wallet or app. `actions.json` maps `/t/*` to it, and the result page has a Blink button (opens on dial.to).

## The evidence

Measured, not promised: 199 CoinGecko "Solana Meme" coins, 113 days of hourly pool candles. The rule was fitted on the earlier data and tested on the **last 30 days, which it never saw**.

| After a 15%+ pump in 6h | Unseen month |
|---|---|
| Cheaper 6 hours later | **61%** (95% CI 58 to 65%, 675 pumps, 95 coins) |
| Same odds at a random hour | 54% (63,263 hours) |
| Median move in the next 6h | −2.9% (random hour −0.3%) |
| Limit 8% lower, filled within 6h | 57% of the time |

CIs are token-clustered bootstrap. It is a tilt, not a guarantee: 39% of the time the price was higher, and the worst miss ran +94%. Fresh launches (pools under 3 days old) were not tested and get a warning in the app.

**Tested on mainnet (13 Dec 2026):** a $5 USDC → PENGUIN limit order at −8%, placed end to end through the live UI (connect, build with Jupiter Trigger, sign, execute): [`5XPRAR…ejiPC` on Solscan](https://solscan.io/tx/5XPRARWpF2ubemJMacGZdSFnmEMxAFj33LEyn6mAzob8EuLvyPLabUXVSQ9DYLYMwjxQUYNe6omdLnaY5bUejiPC).

## How the CoinGecko API is used

All market data comes from the CoinGecko onchain API, through a small cached proxy (`functions/gt/[[path]].js`) so the key stays server-side:

| Endpoint | Used for |
|---|---|
| `/onchain/networks/solana/trending_pools` | trending strip and "pumping now" chips |
| `/onchain/networks/solana/tokens/{mint}?include=top_pools` | token price, decimals, image, top pool |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | the six-hour reading, the token's own pump history, FOMO record pricing |
| `/coins/markets`, `/coins/list`, `/onchain/.../tokens/{mint}/pools` | building the 199-coin backtest universe (`research/`) |

## How Solana is used

- **Jupiter limit orders, signed by the user.** The cooler price becomes a Jupiter Trigger order (USDC to the token, 8% below now, open 6 hours). The page builds it with `trigger/v1/createOrder`, the wallet (Phantom, Solflare, Backpack) signs it, and it is submitted with `trigger/v1/execute`. Cool-Off never holds funds or keys.
- **Solana Action / Blink.** `/api/actions/cool?mint=<mint>` serves the same reading as an Action: GET returns the verdict with the share card as its image, POST returns the unsigned limit order for the visitor's account (one signature, the maker). `actions.json` maps shared `/t/<mint>` links to it.
- **Wallet history for the FOMO record.** `/swaps` reads the wallet's parsed swap history from Helius (Solana RPC as fallback) and finds the buys made right after a pump.
- **Tested on mainnet**, see the transaction under "The evidence".

## Run it locally

Needs Node 18+ and a CoinGecko API key (a free Demo key works).

```bash
npm install
cp .env.example .dev.vars         # CG_KEY + CG_KEY_TYPE (demo or pro); SOLANA_RPC_URL (a Helius URL with ?api-key=) for the FOMO record
npm run dev                      # http://127.0.0.1:8799
```

Without a key, the keyless public API rate-limits Cloudflare IPs, so token reads fail. Wallet signing needs a browser wallet extension.

Deploy to your own Cloudflare Pages project: `npm run deploy`, then set `CG_KEY`, `CG_KEY_TYPE` and `SOLANA_RPC_URL` as production secrets. Without `SOLANA_RPC_URL` the FOMO record falls back to public RPCs, which are slow and often refuse.

## Reproduce the backtest

```bash
cd research
gunzip -k data_pro.json.gz        # the exact candles used (or refetch: CG_KEY=... python fetch_pro.py, Pro key)
python analyze_pro.py             # thresholds, CIs, wait-price sweep
python proof_build.py             # rewrites public/proof.json, which the proof page renders
```

## Layout

```
public/            index.html (the app, no build step), proof.html + proof.json, og.png, og-fonts/, vendor/ (web3.js, pinned with SRI)
functions/gt/      cached CoinGecko proxy
functions/swaps.js /swaps?address=: the wallet's buys from Helius parsed history (key stays server-side)
functions/rpc.js   /rpc: same-origin Solana RPC, read-only methods only
functions/api/actions/cool.js  the Solana Action: GET reading + card, POST unsigned Jupiter limit order (6h)
functions/actions.json.js      Blink rules: /t/* -> the Action
functions/t/       /t/<mint>: the app with per-token Open Graph tags
functions/og/      /og/<mint>.png: share card, SVG rendered with resvg-wasm
lib/               cg.js (upstream), card.js (verdict rules + card drawing), edge.js (cache, wasm, fonts)
research/          data fetch, out-of-sample analysis, proof.json builder
```

`lib/card.js` repeats the verdict rules from `public/index.html` (15% threshold, 5% warm line, 6h window, −8% wait price). Change both together.

Data provided by [CoinGecko](https://www.coingecko.com/en/api).

## Not financial advice

Cool-Off measures what happened before. The past does not guarantee the next six hours.

## License

MIT
