"""YH-132 · Basket toplam sayının lig başına yürüyen düzey kayması — zaman sıralı (sızıntısız) sınama.

Veri: data/bk_predlog.json (kilitli kayıtlar; tekil id, ilk kayıt). Yalnız ölçüm; üretim değişmez.
Kural: sınama günü D, lig L: eğitim = L'nin D-14 … D-1 sonuçlu kayıtları; b = ort(gerçek − tahmin toplam);
n < 30 → 0; w = n/(n+100); s = clip(w·b, −8, 8). Aday toplam = T + s (fark aynı).
Çıktı: data/bk_toplam_kayma_lab.json
"""
import json, random, statistics as st
from collections import defaultdict
from datetime import date, timedelta

BAS = "2026-11-01"
PEN, NMIN, K, KIRP = 14, 30, 100.0, 8.0


def yukle(yol="data/bk_predlog.json"):
    ilk = {}
    for r in json.load(open(yol, encoding="utf-8")):
        if r.get("id") in ilk:
            continue
        ilk[r["id"]] = r
    out = []
    for r in ilk.values():
        if not r.get("r") or r.get("ph") is None or r.get("pa") is None:
            continue
        out.append({"lg": r["lg"], "d": r["d"], "T": r["ph"] + r["pa"], "t": r["r"][0] + r["r"][1]})
    return out


def kayma(gecmis):
    n = len(gecmis)
    if n < NMIN:
        return 0.0, n
    b = st.mean(x["t"] - x["T"] for x in gecmis)
    w = n / (n + K)
    return max(-KIRP, min(KIRP, w * b)), n


def main():
    rows = yukle()
    lig = defaultdict(list)
    for r in rows:
        lig[r["lg"]].append(r)
    test = []
    for L, v in lig.items():
        for r in v:
            if r["d"] < BAS:
                continue
            D = date.fromisoformat(r["d"])
            a = (D - timedelta(days=PEN)).isoformat()
            g = [x for x in v if a <= x["d"] < r["d"]]
            s, n = kayma(g)
            e0 = r["t"] - r["T"]
            e1 = r["t"] - (r["T"] + s)
            test.append({"lg": L, "d": r["d"], "s": s, "dmse": e1 * e1 - e0 * e0, "dmae": abs(e1) - abs(e0), "mse0": e0 * e0})
    gunler = sorted({x["d"] for x in test})
    gun = defaultdict(list)
    for x in test:
        gun[x["d"]].append(x)

    def ort(xs, k):
        return sum(x[k] for x in xs) / len(xs) if xs else 0.0

    dmse = ort(test, "dmse")
    random.seed(132)
    bs = []
    for _ in range(2000):
        xs = []
        for d in random.choices(gunler, k=len(gunler)):
            xs.extend(gun[d])
        bs.append(ort(xs, "dmse"))
    bs.sort()
    ga99 = [bs[int(0.005 * 2000)], bs[int(0.995 * 2000) - 1]]
    yari = len(gunler) // 2
    y1 = [x for x in test if x["d"] < gunler[yari]]
    y2 = [x for x in test if x["d"] >= gunler[yari]]
    lig_s = {}
    for L in sorted({x["lg"] for x in test}):
        xs = [x for x in test if x["lg"] == L]
        lig_s[L] = {"n": len(xs), "dmse": round(ort(xs, "dmse"), 3), "mse0": round(ort(xs, "mse0"), 2),
                    "ort_kayma": round(ort(xs, "s"), 2)}
    son14 = gunler[-14:]
    nba14 = [x for x in test if x["lg"] == "nba" and x["d"] in son14]
    k = {
        "1": len(test) >= 1500 and len(gunler) >= 20,
        "2": ga99[1] < 0,
        "3": ort(y1, "dmse") < 0 and ort(y2, "dmse") < 0,
        "4": ort(test, "dmae") <= 0,
        "5": all(v["dmse"] <= 0 for v in lig_s.values() if v["n"] >= 150),
        "6": ort(nba14, "dmse") < 0,
    }
    out = {"v": 1, "madde": "YH-132", "pencere": [gunler[0], gunler[-1]], "n": len(test), "gun": len(gunler),
           "mse0": round(ort(test, "mse0"), 3), "dmse": round(dmse, 4), "ga99": [round(g, 4) for g in ga99],
           "yarilar": [round(ort(y1, "dmse"), 4), round(ort(y2, "dmse"), 4)], "dmae": round(ort(test, "dmae"), 4),
           "ligler": lig_s, "nba_son14": {"n": len(nba14), "dmse": round(ort(nba14, "dmse"), 3)},
           "kapi": k, "gecti": all(k.values())}
    json.dump(out, open("data/bk_toplam_kayma_lab.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
