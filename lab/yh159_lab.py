#!/usr/bin/env python3
"""YH-159 ölçümü (kapı lab/YOL_HARITASI.md YH-159'da önceden kayıtlı, 2026-12-18 00:45 UTC).
Oranlı maçta gösterilen 1X2 (ps) ile kilitli model (p) log-doğrusal harmanı q ∝ ps^b · p^a; (a, b) her gün D için
yalnız D'den önceki sonuçlu satırlarla (zaman sıralı, sızıntısız). → data/yh159_lab.json"""
import json, math, random, sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
from predlog_tekil import tekillestir
EPS = 1e-9
def s3(r): return 0 if r[0] > r[1] else 1 if r[0] == r[1] else 2
def harman(ps, p, a, b):
    w = [math.exp(b * math.log(max(x, EPS)) + a * math.log(max(y, EPS))) for x, y in zip(ps, p)]; t = sum(w); return [x / t for x in w]
def ll(q, y): return -math.log(max(q[y], EPS))
def br(q, y): return sum((q[k] - (k == y)) ** 2 for k in range(3))
A_IZ = [round(0.05 * i, 2) for i in range(13)]; B_IZ = [round(0.6 + 0.05 * i, 2) for i in range(15)]
def main():
    L = tekillestir(json.load(open("data/predlog.json")))
    L = L[0] if isinstance(L, tuple) else L
    R = [e for e in L if isinstance(e.get("r"), list) and len(e["r"]) == 2 and isinstance(e.get("ps"), list) and len(e["ps"]) == 3
         and isinstance(e.get("p"), list) and len(e["p"]) == 3]
    R.sort(key=lambda e: e["d"]); gunler = sorted({e["d"] for e in R})
    satir = []; ab_g = {}
    for D in gunler:
        tr = [e for e in R if e["d"] < D]; te = [e for e in R if e["d"] == D]
        if len(tr) < 300: continue
        best = None
        for a in A_IZ:
            for b in B_IZ:
                v = sum(ll(harman(e["ps"], e["p"], a, b), s3(e["r"])) for e in tr)
                if best is None or v < best[0]: best = (v, a, b)
        _, a, b = best; ab_g[D] = [a, b]
        for e in te:
            y = s3(e["r"]); q = harman(e["ps"], e["p"], a, b)
            satir.append((D, ll(q, y) - ll(e["ps"], y), br(q, y) - br(e["ps"], y), (q.index(max(q)) == y) - (e["ps"].index(max(e["ps"])) == y)))
    n = len(satir); gs = sorted({x[0] for x in satir})
    dll = sum(x[1] for x in satir) / n; dbr = sum(x[2] for x in satir) / n; dis = sum(x[3] for x in satir) / n
    blok = {}
    for x in satir: blok.setdefault(x[0], []).append(x[1])
    random.seed(159); bs = []
    for _ in range(2000):
        s = []; [s.extend(blok[random.choice(gs)]) for _ in gs]; bs.append(sum(s) / len(s))
    bs.sort(); ga = [bs[49], bs[1949]]
    yari = gs[len(gs) // 2]
    y1 = [x[1] for x in satir if x[0] < yari]; y2 = [x[1] for x in satir if x[0] >= yari]
    y1m, y2m = sum(y1) / len(y1), sum(y2) / len(y2)
    k = {"1_n": n >= 600 and len(gs) >= 20, "2_dll": dll <= -0.001 and ga[1] < 0, "3_yarilar": y1m < 0 and y2m < 0, "4_brier": dbr <= 0, "5_isabet": dis >= -0.005}
    out = {"v": 1, "kapi": "YH-159", "n": n, "gun": len(gs), "ilk": gs[0] if gs else None, "son": gs[-1] if gs else None,
           "dll": round(dll, 5), "ga95": [round(ga[0], 5), round(ga[1], 5)], "yarilar": [round(y1m, 5), round(y2m, 5)], "n_yari": [len(y1), len(y2)],
           "dbrier": round(dbr, 5), "disabet": round(dis, 4), "ab_son": ab_g[gs[-1]] if gs else None,
           "ab_ozet": {D: ab_g[D] for D in gs[::5]}, "kosullar": k, "gecti": all(k.values())}
    json.dump(out, open("data/yh159_lab.json", "w"), ensure_ascii=False, indent=1); print(json.dumps(out, ensure_ascii=False))
if __name__ == "__main__": main()
