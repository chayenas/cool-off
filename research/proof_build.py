# Build proof.json for the Cool-Off Proof page from data_pro.json (same method as analyze_pro.py).
import json, os, random, statistics as st, time
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'data_pro.json')))
D = {k: v for k, v in D.items() if v['src'] == 'category'}
H, TH, WAIT = 6, 0.15, -0.08
exec(open(os.path.join(HERE, 'analyze_pro.py')).read().split('allts =')[0].split('H = 6', 1)[1])  # reuse events()
allts = sorted(r[0] for v in D.values() for r in v['ohlcv'])
t0, t1 = allts[0], allts[-1]; split = t1 - 30 * 86400
random.seed(7)
def lower(ev): return sum(e[1] < 0 for e in ev) / len(ev)
def boot(g, f, n=2000):
    ks = list(g); vals = []
    for _ in range(n):
        s = [e for k in random.choices(ks, k=len(ks)) for e in g[k]]
        if s: vals.append(f(s))
    vals.sort(); return [vals[int(.025 * len(vals))], vals[int(.975 * len(vals))]]
base_te = [e for v in D.values() for e in events(v['ohlcv'], None, lo=split, declust=False)]
gb = {k: events(v['ohlcv'], None, lo=split, declust=False) for k, v in D.items()}; gb = {k: e for k, e in gb.items() if e}
P = {'generated': int(time.time()), 'tokens': len(D), 'days': round((t1 - t0) / 86400), 'split': split, 't0': t0, 't1': t1,
     'baseline': {'n': len(base_te), 'lower': lower(base_te), 'ci': boot(gb, lower, 400), 'median': st.median(e[1] for e in base_te)},
     'thresholds': []}
for th in (0.10, 0.15, 0.20, 0.30):
    tr = [e for v in D.values() for e in events(v['ohlcv'], th, hi=split)]
    g = {k: events(v['ohlcv'], th, lo=split) for k, v in D.items()}; g = {k: e for k, e in g.items() if e}
    te = [e for es in g.values() for e in es]
    P['thresholds'].append({'th': th, 'train_n': len(tr), 'train_lower': lower(tr), 'n': len(te), 'tokens': len(g),
                            'lower': lower(te), 'ci': boot(g, lower), 'median': st.median(e[1] for e in te)})
g = {k: events(v['ohlcv'], TH, lo=split) for k, v in D.items()}; g = {k: e for k, e in g.items() if e}
te = [(k, *e) for k, es in g.items() for e in es]
# forward-return histogram: after pump vs all hours
bins = [-0.5, -0.3, -0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 9]
def hist(xs):
    h = [0] * (len(bins) - 1)
    for x in xs:
        for i in range(len(bins) - 1):
            if x < bins[i + 1] or i == len(bins) - 2: h[i] += 1; break
    return [c / len(xs) for c in h]
P['hist'] = {'bins': bins, 'pump': hist([e[2] for e in te]), 'all': hist([e[1] for e in base_te])}
def edge(ev, d): return st.mean([(1 / (1 + d) - 1) if e[3] <= d else (1 / (1 + e[2]) - 1) for e in ev])
P['sweep'] = [{'wait': d, 'fill': sum(e[3] <= d for e in te) / len(te), 'edge': edge(te, d)} for d in (-0.02, -0.04, -0.06, -0.08, -0.10, -0.12, -0.15)]
# weekly stability in the test window
wk = {}
for e in te: wk.setdefault(int((e[1] - split) // (7 * 86400)), []).append(e)
P['weekly'] = [{'week': w + 1, 'n': len(es), 'lower': sum(e[2] < 0 for e in es) / len(es)} for w, es in sorted(wk.items())]
# biggest misses (the cost of waiting), shown honestly
miss = sorted([e for e in te if e[3] > WAIT], key=lambda e: -e[2])[:6]
P['misses'] = [{'symbol': D[k]['symbol'].upper(), 'ts': ts, 'fwd': f} for k, ts, f, dip in miss]
P['wait'] = WAIT
json.dump(P, open(os.path.join(HERE, '..', 'public', 'proof.json'), 'w'), indent=1)
print(json.dumps({k: P[k] for k in ('tokens', 'days', 'baseline')}), [(t['th'], t['n'], round(t['lower'], 3), [round(c, 3) for c in t['ci']]) for t in P['thresholds']], P['weekly'])
