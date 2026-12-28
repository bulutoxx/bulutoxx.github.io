"""YH-164: yalnız gösterilen kolej farkı (çapasız maç) — YH-139 fark kuralı, olasılık değişmez (yalnız ölçüm).
Sınama: ncaa + ncaaw, d >= 2026-12-23, bk_gosterilen bayrağı False. (1) tutmazsa metrik hesaplanmaz. Çıktı: data/yh164_lab.json"""
import json, math, random, sys, os, datetime as dt
from collections import defaultdict
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from basari_izle import bk_gosterilen, w_tablosu, w_gun

BAS = "2026-12-23"; LAM = 300.0; PEN = 14; NMIN = 200; CIKTI = "data/yh164_lab.json"
SM = {lg: json.load(open("data/basket.json"))["leagues"][lg]["sm"] for lg in ("ncaa", "ncaaw")}
WT = w_tablosu()
rows, test_rows, gor = [], [], set()
for e in json.load(open("data/bk_predlog.json")):
    r = e.get("r")
    if e.get("lg") not in SM or not isinstance(r, list) or len(r) != 2 or e["id"] in gor or r[0] == r[1]:
        continue
    gor.add(e["id"]); x = e["ph"] - e["pa"]; rows.append((e["d"], e["lg"], x, r[0] - r[1]))
    if e["d"] >= BAS:
        g, bayrak = bk_gosterilen(e, x, w_gun(WT, dt.date.fromisoformat(e["d"])))
        if bayrak is False:
            test_rows.append((e["d"], e["lg"], x, r[0] - r[1]))
gunler = sorted({t[0] for t in test_rows})
R = lambda v: round(float(v), 5)
out = {"madde": "YH-164", "olcum": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "bas": BAS,
       "n": len(test_rows), "gun": len(gunler)}
if not (len(test_rows) >= 600 and len(gunler) >= 15):
    out.update({"kapi": {"1": False}, "gecti": False, "not": "veri bekliyor — (1) tutmadı, metrik hesaplanmadı"})
    json.dump(out, open(CIKTI, "w"), ensure_ascii=False, indent=1); print(json.dumps(out, ensure_ascii=False)); raise SystemExit
by = defaultdict(list)
for d, lg, x, y in rows: by[(lg, d)].append((x, y))
S = []
for d, lg, x, y in test_rows:
    D = dt.date.fromisoformat(d)
    tr = [p for k in range(1, PEN + 1) for p in by.get((lg, (D - dt.timedelta(days=k)).isoformat()), [])]
    a2, b2 = 0.0, 1.0
    if len(tr) >= NMIN:
        X = np.array(tr); b, a = np.polyfit(X[:, 0], X[:, 1], 1); w = len(tr) / (len(tr) + LAM)
        a2 = min(6, max(-6, w * a)); b2 = min(1.5, max(0.7, 1 + w * (b - 1)))
    m = a2 + b2 * x
    S.append((d, lg, dict(mae=abs(m - y) - abs(x - y), mse=(m - y) ** 2 - (x - y) ** 2, celiski=float((m > 0) != (x > 0)))))
ort = lambda sub, k: float(np.mean([s[2][k] for s in sub])) if sub else 0.0
gd = defaultdict(list)
for d, lg, s in S: gd[d].append(s["mae"])
random.seed(164); bs = []
for _ in range(2000):
    g = [random.choice(gunler) for _ in gunler]; v = [x for gg in g for x in gd[gg]]; bs.append(sum(v) / len(v))
bs.sort(); ga = (bs[int(0.025 * 2000)], bs[int(0.975 * 2000) - 1])
h = len(gunler) // 2
Y = [[s for s in S if s[0] in gunler[:h]], [s for s in S if s[0] in gunler[h:]]]
lig = {lg: ort([s for s in S if s[1] == lg], "mae") for lg in SM}
fark = {k: ort(S, k) for k in ("mae", "mse", "celiski")}
k = {"1": True, "2": bool(ga[1] < 0), "3": bool(all(ort(y, "mae") < 0 for y in Y)), "4": bool(all(v <= 0 for v in lig.values())),
     "5": bool(fark["mse"] < 0), "6": bool(fark["celiski"] <= 0.05)}
out.update({"aralik": [gunler[0], gunler[-1]], "fark": {a: R(b) for a, b in fark.items()}, "dmae_ga95": [R(ga[0]), R(ga[1])],
            "yarilar_mae": [R(ort(y, "mae")) for y in Y], "lig_dmae": {a: R(b) for a, b in lig.items()}, "kapi": k, "gecti": all(k.values())})
json.dump(out, open(CIKTI, "w"), ensure_ascii=False, indent=1); print(json.dumps(out, ensure_ascii=False))
