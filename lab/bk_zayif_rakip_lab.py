#!/usr/bin/env python3
"""YH-142 · Kolejde az kayıtlı (D1 dışı) rakibe karşı skor farkının yürüyen kayması — yalnız kilitli kayıtlarla ölçüm.

Kural ve kapı lab/YOL_HARITASI.md YH-142'de (ölçümden önce kayıtlı). Çıktı: data/bk_zayif_rakip_lab.json
  python3 lab/bk_zayif_rakip_lab.py [--bas 2026-11-17]
"""
import argparse, json, math, os, sys
from collections import defaultdict
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
LIGLER = ("ncaa", "ncaaw")
C_ZAYIF, C_GUCLU = 1, 5
PENCERE, N_MIN, W_K, D_MAX = 28, 20, 30.0, 40.0


def phi(z): return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def gun_sayi(d):
    from datetime import date
    return date.fromisoformat(d[:10]).toordinal()


def isaretle(kayitlar):
    """Her kayıt için (s veya None): takımın aynı ligde kendi gününden önceki günlü kilitli kayıt sayısına göre."""
    out = {}
    for lg in LIGLER:
        L = sorted([x for x in kayitlar if x.get("lg") == lg], key=lambda x: x["d"])
        gunler = defaultdict(list)
        for x in L: gunler[x["d"][:10]].append(x)
        sayac = defaultdict(int)
        for d in sorted(gunler):
            for x in gunler[d]:
                ch, ca = sayac[x["h"]], sayac[x["a"]]
                s = None
                if ca <= C_ZAYIF and ch >= C_GUCLU: s = 1
                elif ch <= C_ZAYIF and ca >= C_GUCLU: s = -1
                out[x["id"]] = s
            for x in gunler[d]:
                sayac[x["h"]] += 1; sayac[x["a"]] += 1
    return out


def delta_bul(egitim):
    if len(egitim) < N_MIN: return 0.0, len(egitim)
    e = np.array([s * (y - x) for (s, x, y) in egitim])
    w = len(e) / (len(e) + W_K)
    return float(min(max(w * e.mean(), 0.0), D_MAX)), len(e)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--bas", default="2026-11-17"); ap.add_argument("--B", type=int, default=2000)
    a = ap.parse_args()
    K = json.load(open(os.path.join(DATA, "bk_predlog.json"), encoding="utf-8"))
    tek = {}
    for x in K: tek.setdefault(x["id"], x)
    K = list(tek.values())
    bj = json.load(open(os.path.join(DATA, "basket.json"), encoding="utf-8"))
    SM = {lg: float(bj["leagues"][lg]["sm"]) for lg in LIGLER}
    S = isaretle(K)
    sonuclu = [x for x in K if x.get("lg") in LIGLER and isinstance(x.get("r"), list) and len(x["r"]) == 2 and x["r"][0] != x["r"][1]
               and isinstance(x.get("ph"), (int, float)) and isinstance(x.get("pa"), (int, float))]
    isaretli = [x for x in sonuclu if S.get(x["id"])]
    satir = []
    for x in isaretli:
        if x["d"][:10] < a.bas: continue
        D = gun_sayi(x["d"]); s = S[x["id"]]
        eg = [(S[z["id"]], z["ph"] - z["pa"], z["r"][0] - z["r"][1]) for z in isaretli
              if z["lg"] == x["lg"] and D - PENCERE <= gun_sayi(z["d"]) <= D - 1]
        dl, n_eg = delta_bul(eg)
        m0 = x["ph"] - x["pa"]; m1 = m0 + s * dl; y = x["r"][0] - x["r"][1]; yw = 1 if y > 0 else 0
        sm = SM[x["lg"]]
        p0, p1 = phi(m0 / sm), phi(m1 / sm)
        cl = lambda p: min(max(p, 1e-6), 1 - 1e-6)
        ll0 = -math.log(cl(p0) if yw else 1 - cl(p0)); ll1 = -math.log(cl(p1) if yw else 1 - cl(p1))
        sp = isinstance(((x.get("pz") or {}).get("espn") or {}).get("spread"), (int, float))
        satir.append(dict(d=x["d"][:10], lg=x["lg"], delta=dl, n_eg=n_eg, se0=(y - m0) ** 2, se1=(y - m1) ** 2, ae0=abs(y - m0), ae1=abs(y - m1),
                          ll0=ll0, ll1=ll1, b0=(p0 - yw) ** 2, b1=(p1 - yw) ** 2, a0=int((m0 > 0) == (y > 0)), a1=int((m1 > 0) == (y > 0)), spread=sp))
    n = len(satir); gunler = sorted({r["d"] for r in satir})
    def ort(k, R=None): R = satir if R is None else R; return float(np.mean([r[k] for r in R])) if R else None
    def fark(k0, k1, R=None):
        R = satir if R is None else R
        return float(np.mean([r[k1] - r[k0] for r in R])) if R else None
    def boot(k0, k1, B, q=(0.005, 0.995)):
        rng = np.random.default_rng(142); bg = defaultdict(list)
        for r in satir: bg[r["d"]].append(r[k1] - r[k0])
        G = [np.array(v) for v in bg.values()]; out = []
        for _ in range(B):
            ix = rng.integers(0, len(G), len(G)); arr = np.concatenate([G[i] for i in ix]); out.append(arr.mean())
        return [float(np.quantile(out, q[0])), float(np.quantile(out, q[1]))]
    yari = gunler[len(gunler) // 2] if gunler else None
    Y1 = [r for r in satir if r["d"] < yari]; Y2 = [r for r in satir if r["d"] >= yari]
    lig = {lg: {"n": len([r for r in satir if r["lg"] == lg]), "dMSE": fark("se0", "se1", [r for r in satir if r["lg"] == lg]),
                "dLL": fark("ll0", "ll1", [r for r in satir if r["lg"] == lg])} for lg in LIGLER}
    res = {"v": 1, "madde": "YH-142", "bas": a.bas, "n": n, "gun": len(gunler), "isaretli_toplam": len(isaretli),
           "spread_payi": round(float(np.mean([r["spread"] for r in satir])), 4) if satir else None,
           "mse": [ort("se0"), ort("se1")], "mae": [ort("ae0"), ort("ae1")], "ll": [ort("ll0"), ort("ll1")], "brier": [ort("b0"), ort("b1")],
           "isabet": [ort("a0"), ort("a1")], "dMSE": fark("se0", "se1"), "dMSE_ga99": boot("se0", "se1", a.B) if satir else None,
           "dLL": fark("ll0", "ll1"), "dLL_ga99": boot("ll0", "ll1", a.B) if satir else None, "dBrier": fark("b0", "b1"),
           "yarilar": {"sinir": yari, "dMSE": [fark("se0", "se1", Y1), fark("se0", "se1", Y2)], "dLL": [fark("ll0", "ll1", Y1), fark("ll0", "ll1", Y2)]},
           "lig": lig, "delta_son": {lg: next((r["delta"] for r in reversed(satir) if r["lg"] == lg), None) for lg in LIGLER}}
    k = {}
    k["1"] = n >= 300 and len(gunler) >= 15
    k["2"] = bool(res["dMSE_ga99"] and res["dMSE_ga99"][1] < 0)
    k["3"] = bool(res["dLL_ga99"] and res["dLL_ga99"][1] < 0 and res["dBrier"] <= 0 and res["isabet"][1] - res["isabet"][0] >= 0)
    k["4"] = bool(Y1 and Y2 and all(v < 0 for v in res["yarilar"]["dMSE"] + res["yarilar"]["dLL"]))
    k["5"] = all(v["dMSE"] <= 0 for v in lig.values() if v["n"] >= 30)
    k["6"] = res["spread_payi"] is not None and res["spread_payi"] <= 0.20
    res["kapi"] = k; res["karar"] = "gecti" if all(k.values()) else ("veri_bekliyor" if not k["1"] else "reddedildi")
    json.dump(res, open(os.path.join(DATA, "bk_zayif_rakip_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
