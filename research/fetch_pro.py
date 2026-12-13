# Spike 001b: bigger out-of-sample test with the CoinGecko Pro key (never printed).
# Universe A: CoinGecko "Solana Meme" category (top ~200 by mcap) -> top pool per token.
# Universe B: PumpSwap pools (graduated pump.fun coins), top by 24h volume.
import json, os, time, requests
from concurrent.futures import ThreadPoolExecutor
ENV = {'CG_KEY': os.environ['CG_KEY']}  # CoinGecko Pro key, from the environment
H = {'x-cg-pro-api-key': ENV['CG_KEY'], 'accept': 'application/json'}
API = 'https://pro-api.coingecko.com/api/v3'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data_pro.json')
S = requests.Session(); S.headers.update(H)

def get(path, **p):
    for a in range(5):
        r = S.get(API + path, params=p, timeout=40)
        if r.status_code == 429: time.sleep(5 + 5 * a); continue
        r.raise_for_status(); return r.json()
    raise RuntimeError('429 ' + path)

def ohlcv(pool, mint, pages=2):
    rows, before = [], None
    for _ in range(pages):
        p = dict(aggregate=1, limit=1000, currency='usd', token=mint)
        if before: p['before_timestamp'] = before
        lst = get(f'/onchain/networks/solana/pools/{pool}/ohlcv/hour', **p)['data']['attributes']['ohlcv_list']
        if not lst: break
        rows += lst; before = min(r[0] for r in lst)
        if len(lst) < 1000: break
    return sorted({r[0]: r for r in rows}.values())

uni = {}
# A: category
mk = []
for pg in (1, 2):
    mk += get('/coins/markets', vs_currency='usd', category='solana-meme-coins', per_page=100, page=pg)
plat = {c['id']: (c.get('platforms') or {}).get('solana') for c in get('/coins/list', include_platform='true')}
for c in mk:
    m = plat.get(c['id'])
    if m: uni[m] = {'symbol': c['symbol'], 'src': 'category'}
# B: PumpSwap graduated pools
for pg in (1, 2, 3, 4, 5):
    j = get('/onchain/networks/solana/dexes/pumpswap/pools', page=pg, sort='h24_volume_usd_desc')
    for p in j['data']:
        m = p['relationships']['base_token']['data']['id'].split('_', 1)[1]
        if m not in uni: uni[m] = {'symbol': p['attributes']['name'].split(' / ')[0], 'src': 'pumpswap', 'pool': p['attributes']['address']}
print('universe', len(uni), sum(v['src'] == 'category' for v in uni.values()), 'category', flush=True)

def work(item):
    m, v = item
    try:
        pool = v.get('pool')
        if not pool:
            ps = get(f'/onchain/networks/solana/tokens/{m}/pools')['data']
            if not ps: return None
            pool = ps[0]['attributes']['address']
        rows = ohlcv(pool, m)
        return m, {**v, 'mint': m, 'pool': pool, 'ohlcv': rows}
    except Exception as e:
        print('ERR', v['symbol'], str(e)[:80], flush=True); return None

t = time.time()
with ThreadPoolExecutor(6) as ex:
    res = [r for r in ex.map(work, uni.items()) if r]
data = dict(res)
json.dump(data, open(OUT, 'w'))
print('saved', len(data), 'tokens in', round(time.time() - t), 's; median hours', sorted(len(v['ohlcv']) for v in data.values())[len(data)//2])
