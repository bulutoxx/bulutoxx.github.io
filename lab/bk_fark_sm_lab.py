"""YH-139: kolej skor farkı (a, b) + fark belirsizliği (sm) birlikte yürüyen kalibrasyon (yalnız ölçüm).
YH-118'in devamı: yalnız 2026-12-06 ve sonrası sınama satırları (bağımsız örneklem); eğitim penceresi öncesini kullanabilir.
(1) tutmazsa yalnız n / gün yazılır (metrik hesaplanmaz, bakılmaz). Çıktı: data/bk_fark_sm_lab.json"""
import json, math, random, datetime as dt
from collections import defaultdict
import numpy as np

BAS = "2026-12-06"; LAM = 300.0; PEN = 14; NMIN = 200
SM = {lg: json.load(open("data/basket.json"))["leagues"][lg]["sm"] for lg in ("ncaa", "ncaaw")}
Phi = lambda z: 0.5 * (1 + math.erf(z / math.sqrt(2)))

rows, gor = [], set()
for e in json.load(open("data/bk_predlog.json")):
    r = e.get("r")
    if e.get("lg") not in SM or not isinstance(r, list) or len(r) != 2 or e["id"] in gor or r[0] == r[1]:
        continue
    gor.add(e["id"]); rows.append((e["d"], e["lg"], e["ph"] - e["pa"], r[0] - r[1]))

test_rows = [t for t in rows if t[0] >= BAS]
gunler = sorted({t[0] for t in test_rows})
R = lambda v: round(float(v), 5)
out = {"madde": "YH-139", "olcum": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "bas": BAS,
       "n": len(test_rows), "gun": len(gunler)}
k1 = len(test_rows) >= 1500 and len(gunler) >= 15
if not k1:
    out.update({"kapi": {"1": False}, "gecti": False, "not": "veri bekliyor — (1) tutmadı, metrik hesaplanmadı"})
    json.dump(out, open("data/bk_fark_sm_lab.json", "w"), ensure_ascii=False, indent=1); print(json.dumps(out, ensure_ascii=False)); raise SystemExit

by = defaultdict(list)
for d, lg, x, y in rows: by[(lg, d)].append((x, y))
test = []
for d, lg, x, y in test_rows:
    D = dt.date.fromisoformat(d)
    tr = [p for k in range(1, PEN + 1) for p in by.get((lg, (D - dt.timedelta(days=k)).isoformat()), [])]
    a2, b2, s2 = 0.0, 1.0, SM[lg]
    if len(tr) >= NMIN:
        X = np.array(tr); b, a = np.polyfit(X[:, 0], X[:, 1], 1); w = len(tr) / (len(tr) + LAM)
        a2 = min(6, max(-6, w * a)); b2 = min(1.5, max(0.7, 1 + w * (b - 1)))
        rmse = float(np.sqrt(np.mean((X[:, 1] - (a2 + b2 * X[:, 0])) ** 2)))
        s2 = min(1.3 * SM[lg], max(0.8 * SM[lg], math.sqrt(w * rmse ** 2 + (1 - w) * SM[lg] ** 2)))
    test.append((d, lg, x, a2 + b2 * x, y, SM[lg], s2))

def pr(m, s): return min(1 - 1e-9, max(1e-9, Phi(m / s)))
def satir(t):
    z = t[4] > 0; pu, pa = pr(t[2], t[5]), pr(t[3], t[6])
    ll = lambda p: -math.log(p if z else 1 - p)
    return dict(mse=(t[3] - t[4]) ** 2 - (t[2] - t[4]) ** 2, mae=abs(t[3] - t[4]) - abs(t[2] - t[4]), ll=ll(pa) - ll(pu),
                brier=(pa - z) ** 2 - (pu - z) ** 2, isabet=float((t[3] > 0) == z) - float((t[2] > 0) == z))
S = [(t, satir(t)) for t in test]
ort = lambda sub, k: float(np.mean([s[k] for _, s in sub]))
gd = defaultdict(list)
for t, s in S: gd[t[0]].append(s["ll"])
random.seed(139); bs = []
for _ in range(2000):
    g = [random.choice(gunler) for _ in gunler]; v = [x for gg in g for x in gd[gg]]; bs.append(sum(v) / len(v))
bs.sort(); ga = (bs[int(0.005 * 2000)], bs[int(0.995 * 2000) - 1])
h = len(gunler) // 2
Y = [[x for x in S if x[0][0] in gunler[:h]], [x for x in S if x[0][0] in gunler[h:]]]
fark = {k: ort(S, k) for k in ("mse", "mae", "ll", "brier", "isabet")}
lig = {lg: ort([x for x in S if x[0][1] == lg], "ll") for lg in SM}
k = {"1": True, "2": bool(ga[1] < 0), "3": bool(all(ort(y, "ll") < 0 and ort(y, "mse") < 0 for y in Y)),
     "4": bool(fark["brier"] <= 0 and fark["mae"] <= 0 and fark["isabet"] >= -0.005), "5": bool(all(v < 0 for v in lig.values()))}
out.update({"aralik": [gunler[0], gunler[-1]], "fark": {a: R(b) for a, b in fark.items()}, "dll_ga99": [R(ga[0]), R(ga[1])],
            "yarilar": [{"ll": R(ort(y, "ll")), "mse": R(ort(y, "mse"))} for y in Y], "lig_dll": {a: R(b) for a, b in lig.items()},
            "kapi": k, "gecti": all(k.values())})
json.dump(out, open("data/bk_fark_sm_lab.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False))
