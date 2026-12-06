"""YH-118: kolej skor farkının kilitli kayıtlardan yürüyen doğrusal kalibrasyonu (yalnız ölçüm).
Çıktı: data/bk_fark_kalib_lab.json"""
import json, math, random, datetime as dt
from collections import defaultdict
import numpy as np

BAS = "2026-11-17"; LAM = 300.0; PEN = 14; NMIN = 200
SM = {lg: json.load(open("data/basket.json"))["leagues"][lg]["sm"] for lg in ("ncaa", "ncaaw")}
Phi = lambda z: 0.5 * (1 + math.erf(z / math.sqrt(2)))

rows, gor = [], set()
for e in json.load(open("data/bk_predlog.json")):
    r = e.get("r")
    if e.get("lg") not in SM or not isinstance(r, list) or len(r) != 2 or e["id"] in gor or r[0] == r[1]:
        continue
    gor.add(e["id"]); rows.append((e["d"], e["lg"], e["ph"] - e["pa"], r[0] - r[1]))

by = defaultdict(list)
for d, lg, x, y in rows: by[(lg, d)].append((x, y))
test = []
for d, lg, x, y in rows:
    if d < BAS: continue
    D = dt.date.fromisoformat(d)
    tr = [p for k in range(1, PEN + 1) for p in by.get((lg, (D - dt.timedelta(days=k)).isoformat()), [])]
    a2, b2 = 0.0, 1.0
    if len(tr) >= NMIN:
        X = np.array(tr); b, a = np.polyfit(X[:, 0], X[:, 1], 1); w = len(tr) / (len(tr) + LAM)
        a2 = min(6, max(-6, w * a)); b2 = min(1.5, max(0.7, 1 + w * (b - 1)))
    test.append((d, lg, x, a2 + b2 * x, y))

def met(sub):
    o = {}
    for nm, i in (("uretim", 2), ("aday", 3)):
        m = [t[i] for t in sub]; y = [t[4] for t in sub]; sm = [SM[t[1]] for t in sub]
        p = [min(1 - 1e-9, max(1e-9, Phi(mm / s))) for mm, s in zip(m, sm)]; z = [yy > 0 for yy in y]
        o[nm] = dict(mse=np.mean([(mm - yy) ** 2 for mm, yy in zip(m, y)]), mae=np.mean([abs(mm - yy) for mm, yy in zip(m, y)]),
                     ll=np.mean([-math.log(pp if zz else 1 - pp) for pp, zz in zip(p, z)]),
                     brier=np.mean([(pp - zz) ** 2 for pp, zz in zip(p, z)]),
                     isabet=np.mean([(mm > 0) == zz for mm, zz in zip(m, z)]))
    return {k: o["aday"][k] - o["uretim"][k] for k in o["aday"]}, o

gunler = sorted({t[0] for t in test}); dmse = defaultdict(list)
for t in test: dmse[t[0]].append((t[3] - t[4]) ** 2 - (t[2] - t[4]) ** 2)
random.seed(118); bs = []
for _ in range(2000):
    g = [random.choice(gunler) for _ in gunler]; v = [x for gg in g for x in dmse[gg]]; bs.append(sum(v) / len(v))
bs.sort(); ga = (bs[int(0.005 * 2000)], bs[int(0.995 * 2000) - 1])
h = len(gunler) // 2
fark, ham = met(test)
y1 = met([t for t in test if t[0] in gunler[:h]])[0]["mse"]; y2 = met([t for t in test if t[0] in gunler[h:]])[0]["mse"]
lig = {lg: met([t for t in test if t[1] == lg])[0]["mse"] for lg in SM}
k = {"1": bool(len(test) >= 1500 and len(gunler) >= 15), "2": bool(ga[1] < 0), "3": bool(y1 < 0 and y2 < 0),
     "4": bool(fark["mae"] <= 0 and fark["ll"] <= 0 and fark["brier"] <= 0 and fark["isabet"] >= -0.005), "5": bool(all(v < 0 for v in lig.values()))}
R = lambda v: round(float(v), 5)
out = {"madde": "YH-118", "olcum": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "n": len(test), "gun": len(gunler),
       "aralik": [gunler[0], gunler[-1]], "fark": {a: R(b) for a, b in fark.items()},
       "ham": {a: {b: R(c) for b, c in v.items()} for a, v in ham.items()}, "dmse_ga99": [R(ga[0]), R(ga[1])],
       "yarilar_dmse": [R(y1), R(y2)], "lig_dmse": {a: R(b) for a, b in lig.items()}, "kapi": k, "gecti": all(k.values())}
json.dump(out, open("data/bk_fark_kalib_lab.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False))
