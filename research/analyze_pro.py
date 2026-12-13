# Spike 001b analysis: out-of-sample with token-clustered bootstrap CIs, split by universe.
import json, os, random, statistics as st
D = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data_pro.json')))
H = 6
def events(o, th, lo=None, hi=None, declust=True):
    out, last = [], -10**12
    for i in range(H, len(o) - H):
        ts = o[i][0]
        if (lo and ts < lo) or (hi and ts >= hi): continue
        if o[i+H][0] - ts != H*3600 or ts - o[i-H][0] != H*3600: continue
        c0, c = o[i-H][4], o[i][4]
        if c0 <= 0 or c <= 0: continue
        if th is not None and c/c0 - 1 < th: continue
        if declust and th is not None and ts - last < H*3600: continue
        last = ts
        out.append((ts, o[i+H][4]/c - 1, min(r[3] for r in o[i+1:i+H+1])/c - 1))
    return out

allts = sorted(r[0] for v in D.values() for r in v['ohlcv'])
t0, t1 = allts[0], allts[-1]
split = t1 - 30*86400  # train: everything before the last 30 days; test: last 30 days
print(f"tokens={len(D)} span={(t1-t0)/86400:.0f}d  test=last 30d")

def boot(groups, f, n=2000):
    keys = list(groups); vals = []
    for _ in range(n):
        s = [e for k in random.choices(keys, k=len(keys)) for e in groups[k]]
        if s: vals.append(f(s))
    vals.sort(); return vals[int(.025*len(vals))], vals[int(.975*len(vals))]

random.seed(1)
lower = lambda ev: sum(e[1] < 0 for e in ev) / len(ev)
for src in ('category', 'pumpswap', 'all'):
    T = {k: v for k, v in D.items() if src == 'all' or v['src'] == src}
    base = [e for v in T.values() for e in events(v['ohlcv'], None, lo=split, declust=False)]
    print(f"\n== {src} ({len(T)} tokens)  baseline test lower6h={lower(base):.0%} median={st.median(e[1] for e in base):+.1%}")
    for th in (0.10, 0.15, 0.20, 0.30):
        tr = [e for v in T.values() for e in events(v['ohlcv'], th, hi=split)]
        g = {k: events(v['ohlcv'], th, lo=split) for k, v in T.items()}; g = {k: e for k, e in g.items() if e}
        te = [e for es in g.values() for e in es]
        if len(te) < 10 or len(tr) < 10: continue
        d = st.median(e[2] for e in tr)
        lo_ci, hi_ci = boot(g, lower)
        fill = sum(e[2] <= d for e in te) / len(te)
        # strategy: limit at wait price; if unfilled, chase at 6h close. Value = 6h-later price / entry, vs market at signal.
        adv = [((1 + e[1]) / (1 + d) if e[2] <= d else 1.0) - (1 + e[1]) for e in te]  # >0 means limit better (in units of entry)
        # simpler, honest: cost basis advantage = market entry / limit-or-chase entry - 1
        cb = [(1/(1+d) - 1) if e[2] <= d else (1/(1+e[1]) - 1) for e in te]
        print(f" pump>={th:.0%}: train n={len(tr)} | TEST n={len(te)} tokens={len(g)} lower6h={lower(te):.0%} (95% CI {lo_ci:.0%}-{hi_ci:.0%}) median={st.median(e[1] for e in te):+.1%} | wait={d:+.1%} fill={fill:.0%} | avg entry edge vs market (chase if unfilled)={st.mean(cb):+.1%}, worst unfilled run-up={max([e[1] for e in te if e[2] > d] or [0]):+.0%}")
