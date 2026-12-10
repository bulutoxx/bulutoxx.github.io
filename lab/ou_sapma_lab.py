#!/usr/bin/env python3
"""YH-137 · Oranlı maçta gösterilen 2,5 Üst (pso) olasılığına kilitli kayıtlardan yürüyen logit sapma kalibrasyonu (yalnız ölçüm).

Veri: data/predlog.json, kimlikle tekil (predlog_tekil), sonuçlu (r), oranlı (mp) ve açılış gösterimi pso olan kayıtlar.
Her sınama günü D: yalnız D'den önceki kayıtlarla (>= 300, genişleyen pencere) q = σ(logit(pso) + δ), δ en çok olabilirlik.
Taban = kilitli pso. Kapı: lab/YOL_HARITASI.md YH-137 (önceden kayıtlı).
Çıktı: data/ou_sapma_lab.json
YH-138 (bağımsız örneklem): python3 lab/ou_sapma_lab.py --bas 2026-12-10 → yalnız gün ≥ bas sınama satırları, %95 GA,
  kapı: n ≥ 500, gün ≥ 15, GA üst < 0, iki yarı < 0, ΔBrier ≤ 0, isabet düşmüyor, aday LL ≤ piyasa LL → data/ou_sapma_lab_yh138.json
"""
import json
import math
import os
import sys
from datetime import date, datetime, timedelta, timezone

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from predlog_tekil import tekillestir  # noqa: E402

MIN_EGITIM, B, SEED = 300, 2000, 20261210
EPS = 1e-6


def logit(p):
    p = np.clip(np.asarray(p, float), EPS, 1 - EPS); return np.log(p / (1 - p))


def fit_delta(x, y, it=30):
    d = 0.0
    for _ in range(it):
        q = 1 / (1 + np.exp(-(x + d))); g = float((q - y).sum()); h = float((q * (1 - q)).sum()) + 1e-9
        d -= g / h
        if abs(g / h) < 1e-10: break
    return d


def ll(p, y):
    p = np.clip(p, EPS, 1 - EPS); return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def main():
    import argparse
    ap = argparse.ArgumentParser(); ap.add_argument("--bas", default=None); A = ap.parse_args()
    BAS = A.bas; GA_ALT, GA_UST = (2.5, 97.5) if BAS else (0.5, 99.5)
    CIKTI = os.path.join(ROOT, "data", "ou_sapma_lab_yh138.json" if BAS else "ou_sapma_lab.json")
    log, _ = tekillestir(json.load(open(os.path.join(ROOT, "data", "predlog.json"), encoding="utf-8")))
    R = []
    for e in log:
        r = e.get("r")
        if not (isinstance(r, list) and len(r) == 2 and e.get("mp") and isinstance(e.get("pso"), (int, float))): continue
        try: y = 1.0 if (r[0] + r[1]) > 2.5 else 0.0
        except Exception: continue
        R.append((e["d"], float(e["pso"]), y, e.get("mo")))
    R.sort(key=lambda t: t[0])
    days = sorted({t[0] for t in R})
    rows, dg = [], {}
    for D in days:
        tr = [t for t in R if t[0] < D]
        if len(tr) < MIN_EGITIM or (BAS and D < BAS): continue
        d = fit_delta(logit([t[1] for t in tr]), np.array([t[2] for t in tr])); dg[D] = round(d, 4)
        for t in R:
            if t[0] == D:
                rows.append((D, t[1], float(1 / (1 + math.exp(-(math.log(max(t[1], EPS) / max(1 - t[1], EPS)) + d)))), t[2], t[3]))
    if not rows:
        json.dump({"karar": "veri_yetersiz"}, open(CIKTI, "w")); print("veri yetersiz"); return
    sd = sorted({r[0] for r in rows}); di = {d: i for i, d in enumerate(sd)}; G = len(sd)
    p = np.array([r[1] for r in rows]); q = np.array([r[2] for r in rows]); y = np.array([r[3] for r in rows]); g = np.array([di[r[0]] for r in rows])
    dl = ll(q, y) - ll(p, y); db = (q - y) ** 2 - (p - y) ** 2
    sum_d = np.bincount(g, dl, G); cnt = np.bincount(g, minlength=G).astype(float)
    rng = np.random.default_rng(SEED); bs = np.empty(B)
    for b in range(B):
        ix = rng.integers(0, G, G); bs[b] = sum_d[ix].sum() / max(1.0, cnt[ix].sum())
    ga99 = [float(np.percentile(bs, GA_ALT)), float(np.percentile(bs, GA_UST))]; p_tek = float((bs >= 0).mean())
    h = G // 2; m1 = g < h; m2 = ~m1
    son14 = g >= G - 14
    isa_p = float(((p >= .5) == (y == 1)).mean()); isa_q = float(((q >= .5) == (y == 1)).mean())
    mm = np.array([r[4] is not None for r in rows]); mo = np.array([r[4] if r[4] is not None else .5 for r in rows], float)
    ll_q_m, ll_mo = float(ll(q[mm], y[mm]).mean()), float(ll(mo[mm], y[mm]).mean())

    def oz(m):
        return {"n": int(m.sum()), "gercek": round(float(y[m].mean()), 4), "ort_taban": round(float(p[m].mean()), 4), "ort_aday": round(float(q[m].mean()), 4),
                "ll_taban": round(float(ll(p[m], y[m]).mean()), 5), "dLL": round(float(dl[m].mean()), 5), "dBrier": round(float(db[m].mean()), 5)}
    tum = np.ones(len(rows), bool)
    S = {"tum": oz(tum), "yari1": oz(m1), "yari2": oz(m2), "son14": oz(son14)}
    k = {"(1) n>=500, gun>=15": len(rows) >= 500 and G >= 15, "(2) GA ust<0": ga99[1] < 0,
         "(3) yarilar<0": S["yari1"]["dLL"] < 0 and S["yari2"]["dLL"] < 0, "(4) dBrier<=0": S["tum"]["dBrier"] <= 0,
         "(5) son14<0": S["son14"]["dLL"] < 0, "(6) isabet dusmuyor": isa_q >= isa_p, "(7) aday LL<=piyasa LL": ll_q_m <= ll_mo}
    if BAS: k.pop("(5) son14<0")
    gecti = all(k.values())
    out = {"madde": "YH-138" if BAS else "YH-137", "bas": BAS, "zaman": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
           "tasarim": {"min_egitim": MIN_EGITIM, "pencere": "genişleyen", "B": B, "ga": ("%95" if BAS else "%99") + " gün-blok", "birim": "oranlı maç (pso)"},
           "kayit": len(R), "sinama": [sd[0], sd[-1], G], "delta_gun": dg, "delta_tum": round(fit_delta(logit([t[1] for t in R]), np.array([t[2] for t in R])), 4),
           "dLL": round(float(dl.mean()), 5), "ga99": [round(ga99[0], 5), round(ga99[1], 5)], "p_tek": round(p_tek, 4), "ozet": S,
           "isabet": {"taban": round(isa_p, 4), "aday": round(isa_q, 4)}, "piyasa": {"n": int(mm.sum()), "ll_aday": round(ll_q_m, 5), "ll_mo": round(ll_mo, 5)},
           "kapi": k, "gecti": gecti, "karar": "gecti" if gecti else "reddedildi"}
    json.dump(out, open(CIKTI, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({kk: out[kk] for kk in out if kk != "delta_gun"}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
