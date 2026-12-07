#!/usr/bin/env python3
"""YH-125 · Oransız maçta gösterilen 2,5 Üst olasılığının kilitli kayıtlardan yürüyen Platt kalibrasyonu (yalnız ölçüm).

Veri: data/predlog.json (tekilleştirilmiş), sonuçlu, piyasa (mp) yok, o var. Taban = kayıtlı o.
Aday: q = σ(a·logit(o) + b); (a, b) her gün yalnız ÖNCEKİ günlerin kayıtlarıyla (en az MIN_N) en çok olabilirlik.
Kapı (önceden kayıtlı, lab/YOL_HARITASI.md YH-125). Çıktı: data/ou_oransiz_kal_lab.json
"""
import json
import math
import os
import random
import sys
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from predlog_tekil import tekillestir  # noqa: E402

MIN_N = 300
B = 2000
EPS = 1e-6


def lgt(p):
    p = min(max(p, 1e-4), 1 - 1e-4)
    return math.log(p / (1 - p))


def sig(z):
    return 1 / (1 + math.exp(-z))


def ll(p, y):
    p = min(max(p, EPS), 1 - EPS)
    return -math.log(p if y else 1 - p)


def platt(X, Y):
    a, b = 1.0, 0.0
    for _ in range(60):
        g0 = g1 = h00 = h01 = h11 = 0.0
        for x, y in zip(X, Y):
            p = sig(a * x + b); r = p - y; w = p * (1 - p)
            g0 += r * x; g1 += r; h00 += w * x * x; h01 += w * x; h11 += w
        h00 += 1e-6; h11 += 1e-6
        det = h00 * h11 - h01 * h01
        da = (h11 * g0 - h01 * g1) / det; db = (h00 * g1 - h01 * g0) / det
        a -= da; b -= db
        if abs(da) + abs(db) < 1e-9: break
    return a, b


def main():
    log, _ = tekillestir(json.load(open(os.path.join(ROOT, "data", "predlog.json"), encoding="utf-8")))
    R = []
    for e in log:
        r = e.get("r")
        if not isinstance(r, list) or len(r) != 2 or e.get("mp") or not isinstance(e.get("o"), (int, float)): continue
        R.append({"d": e["d"], "o": float(e["o"]), "y": int(r[0] + r[1] > 2.5), "guc": e.get("pk") == "guc"})
    R.sort(key=lambda x: x["d"])
    gunler = sorted({x["d"] for x in R})
    T, ab = [], {}
    for d in gunler:
        P = [x for x in R if x["d"] < d]
        if len(P) < MIN_N: continue
        a, b = platt([lgt(x["o"]) for x in P], [x["y"] for x in P])
        ab[d] = (round(a, 4), round(b, 4))
        for x in R:
            if x["d"] == d:
                q = sig(a * lgt(x["o"]) + b)
                T.append(dict(x, q=q, dl=ll(q, x["y"]) - ll(x["o"], x["y"]),
                              db=(q - x["y"]) ** 2 - (x["o"] - x["y"]) ** 2,
                              da=int((q >= .5) == bool(x["y"])) - int((x["o"] >= .5) == bool(x["y"]))))
    n = len(T); tg = sorted({x["d"] for x in T})
    ort = lambda L, k: sum(x[k] for x in L) / len(L) if L else None
    dl = ort(T, "dl")
    # gün-blok bootstrap
    byd = {}
    for x in T: byd.setdefault(x["d"], []).append(x["dl"])
    keys = list(byd); rng = random.Random(125); bs = []
    for _ in range(B):
        s = c = 0
        for _k in keys:
            v = byd[keys[rng.randrange(len(keys))]]; s += sum(v); c += len(v)
        bs.append(s / c)
    bs.sort(); ga = [bs[int(.005 * B)], bs[int(.995 * B) - 1]]
    yari = tg[len(tg) // 2]
    h1 = [x for x in T if x["d"] < yari]; h2 = [x for x in T if x["d"] >= yari]
    son = (date.fromisoformat(tg[-1]) - timedelta(days=13)).isoformat() if tg else ""
    s14 = [x for x in T if x["d"] >= son]
    g = [x for x in T if x["guc"]]; ng = [x for x in T if not x["guc"]]
    a14 = [ab[d][0] for d in tg if d >= son]
    K = {
        "1_n": {"n": n, "gun": len(tg), "gecti": n >= 600 and len(tg) >= 25},
        "2_ga99": {"dll": dl, "ga": ga, "gecti": ga[1] < 0},
        "3_yarilar": {"h1": ort(h1, "dl"), "h2": ort(h2, "dl"), "n": [len(h1), len(h2)], "gecti": ort(h1, "dl") < 0 and ort(h2, "dl") < 0},
        "4_brier_isabet": {"dbrier": ort(T, "db"), "disabet": ort(T, "da"), "gecti": ort(T, "db") <= 0 and ort(T, "da") >= -0.005},
        "5_son14": {"bas": son, "n": len(s14), "dll": ort(s14, "dl"), "gecti": ort(s14, "dl") < 0},
        "6_altkume": {"guc": {"n": len(g), "dll": ort(g, "dl")}, "diger": {"n": len(ng), "dll": ort(ng, "dl")},
                      "gecti": bool(g) and bool(ng) and ort(g, "dl") < 0 and ort(ng, "dl") < 0},
        "7_a_son14": {"min": min(a14) if a14 else None, "max": max(a14) if a14 else None,
                      "gecti": bool(a14) and min(a14) >= .3 and max(a14) <= .8},
    }
    gecti = all(v["gecti"] for v in K.values())
    son_ab = ab[gunler[-1]] if gunler and gunler[-1] in ab else None
    P = [x for x in R]
    a_all, b_all = platt([lgt(x["o"]) for x in P], [x["y"] for x in P]) if len(P) >= MIN_N else (None, None)
    out = {"v": 1, "madde": "YH-125", "guncelleme": date.today().isoformat(), "veri": {"n_toplam": len(R), "min_n": MIN_N},
           "ll": {"taban": ort(T, "dl") is not None and sum(ll(x["o"], x["y"]) for x in T) / n, "aday": sum(ll(x["q"], x["y"]) for x in T) / n},
           "kapi": K, "gecti": gecti, "son_ab": son_ab, "tum_veri_ab": [round(a_all, 4), round(b_all, 4)] if a_all is not None else None,
           "ab_gunluk": {d: ab[d] for d in tg}}
    with open(os.path.join(ROOT, "data", "ou_oransiz_kal_lab.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ("ll", "kapi", "gecti", "tum_veri_ab")}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
