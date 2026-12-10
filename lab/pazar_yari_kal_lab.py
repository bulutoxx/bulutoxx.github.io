#!/usr/bin/env python3
"""YH-136 · "Daha gollü yarı" (DGY1 / DGYE / DGY2) olasılığına kilitli kayıtlardan yürüyen kesişim kalibrasyonu (yalnız ölçüm).

Veri: data/predlog.json kilitli "pz" (PZ_KAYIT), kimlikle tekil, sonuçlu (r) ve İY skorlu (rh).
Her sınama günü D: yalnız D'den önceki kayıtlarla (>= 300) q_k ∝ p_k·exp(c_k), c = (c1, 0, c2), ridge λ = 30 → fit_yari.
Taban = kilitli değer. Ölçüt üçlü küme log-kaybı. Kapı: lab/YOL_HARITASI.md YH-136.
Çıktı: data/pazar_yari_kal_lab.json
"""
import json
import os
import sys
from datetime import date, timedelta

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from predlog_tekil import tekillestir  # noqa: E402
from pazar import PZ_KAYIT  # noqa: E402

MIN_EGITIM = 300
B = 2000
i1, i2 = PZ_KAYIT.index("DGY1"), PZ_KAYIT.index("DGY2")


def fit_yari(p, yi, lam=30.0, it=25):
    """q_k ∝ p_k·exp(c_k), c = (c1, 0, c2), ridge λ (0'a doğru). Newton."""
    lp = np.log(np.clip(np.asarray(p, float), 1e-6, 1)); yi = np.asarray(yi); w = np.zeros(2); K = (0, 2)
    oh = np.eye(3)[yi]
    for _ in range(it):
        z = lp.copy(); z[:, 0] += w[0]; z[:, 2] += w[1]
        z -= z.max(1, keepdims=True); q = np.exp(z); q /= q.sum(1, keepdims=True)
        g = np.array([(q[:, k] - oh[:, k]).sum() for k in K]) + lam * w
        H = np.array([[(q[:, a] * ((a == b) - q[:, b])).sum() for b in K] for a in K]) + lam * np.eye(2)
        w = w - np.linalg.solve(H, g)
    return {"c1": round(float(w[0]), 4), "c2": round(float(w[1]), 4)}


def yari_uygula(p, c):
    q = np.clip(np.asarray(p, float), 1e-6, 1) * np.exp(np.array([c["c1"], 0.0, c["c2"]]))
    return q / q.sum(1, keepdims=True)


def etiket(r, rh):
    a, b = r; c, d = rh; e, f = a - c, b - d
    if e < 0 or f < 0:
        return None
    g1, g2 = c + d, e + f
    return 0 if g1 > g2 else 1 if g1 == g2 else 2


def main():
    log, _ = tekillestir(json.load(open(os.path.join(ROOT, "data", "predlog.json"), encoding="utf-8")))
    rows = []
    for e in log:
        if not (e.get("pz") and e.get("pzv") == 1 and isinstance(e.get("r"), list) and len(e["r"]) == 2
                and isinstance(e.get("rh"), list) and len(e["rh"]) == 2 and None not in e["rh"] and len(e["pz"]) == len(PZ_KAYIT)):
            continue
        y = etiket(e["r"], e["rh"])
        if y is None:
            continue
        p1, p2 = e["pz"][i1] / 1000, e["pz"][i2] / 1000
        rows.append((e["d"], [p1, max(1 - p1 - p2, 1e-4), p2], y, bool(e.get("mp"))))
    rows.sort(key=lambda t: t[0])
    d = np.array([t[0] for t in rows]); P = np.array([t[1] for t in rows]); P = P / P.sum(1, keepdims=True)
    Y = np.array([t[2] for t in rows]); orn = np.array([t[3] for t in rows])
    gunler = sorted(set(d))
    Q = P.copy(); test = np.zeros(len(rows), bool); fits = {}
    for D in gunler:
        tr = d < D; te = d == D
        if tr.sum() < MIN_EGITIM:
            continue
        c = fit_yari(P[tr], Y[tr]); fits[D] = c
        Q[te] = yari_uygula(P[te], c); test[te] = True
    ix = np.arange(len(Y))
    llA = -np.log(np.maximum(P[ix, Y], 1e-9)); llB = -np.log(np.maximum(Q[ix, Y], 1e-9))
    oh = np.eye(3)[Y]
    dl = llB - llA; db = ((Q - oh) ** 2).sum(1) - ((P - oh) ** 2).sum(1)
    T = np.where(test)[0]; tg = sorted(set(d[T])); n = len(T)
    sonuc = {"v": 1, "madde": "YH-136", "tarih": date.today().isoformat(), "n_kayit": len(rows),
             "kapsam": [gunler[0], gunler[-1]] if gunler else None}
    r = {"n": int(n), "gun": len(tg)}
    if n:
        rng = np.random.default_rng(136)
        by = {g: T[d[T] == g] for g in tg}; gl = list(by); bs = []
        for _ in range(B):
            s = rng.choice(len(gl), len(gl)); bs.append(dl[np.concatenate([by[gl[k]] for k in s])].mean())
        lo, hi = np.percentile(bs, [0.5, 99.5])
        orta = tg[len(tg) // 2]; y1 = T[d[T] < orta]; y2 = T[d[T] >= orta]
        son = (date.fromisoformat(tg[-1]) - timedelta(days=13)).isoformat(); s14 = T[d[T] >= son]; oT = T[orn[T]]
        isA = float((P[T].argmax(1) == Y[T]).mean()); isB = float((Q[T].argmax(1) == Y[T]).mean())
        r.update({
            "sinama": [tg[0], tg[-1]], "ll_taban": round(float(llA[T].mean()), 5), "ll_aday": round(float(llB[T].mean()), 5),
            "delta_ll": round(float(dl[T].mean()), 5), "ga99": [round(float(lo), 5), round(float(hi), 5)],
            "yarilar": [round(float(dl[y1].mean()), 5), round(float(dl[y2].mean()), 5)], "yari_n": [int(len(y1)), int(len(y2))],
            "delta_brier": round(float(db[T].mean()), 5), "son14": round(float(dl[s14].mean()), 5), "son14_n": int(len(s14)),
            "oranli": round(float(dl[oT].mean()), 5) if len(oT) else None, "oranli_n": int(len(oT)),
            "isabet": [round(isA, 4), round(isB, 4)],
            "ort_tahmin_taban": [round(float(x), 4) for x in P[T].mean(0)], "ort_tahmin_aday": [round(float(x), 4) for x in Q[T].mean(0)],
            "gercek": [round(float(x), 4) for x in oh[T].mean(0)], "son_kalibrator": fits[max(fits)] if fits else None,
        })
        k = {"1_n": n >= 500 and len(tg) >= 15, "2_ga": hi < 0, "3_yarilar": r["yarilar"][0] < 0 and r["yarilar"][1] < 0,
             "4_brier": r["delta_brier"] <= 0, "5_son14": r["son14"] < 0, "6_oranli": r["oranli"] is not None and r["oranli"] < 0,
             "7_isabet": isB >= isA}
        r["kapi"] = {a_: bool(b_) for a_, b_ in k.items()}; r["karar"] = "gecti" if all(k.values()) else "reddedildi"
    sonuc["yari"] = r
    print(json.dumps(r, ensure_ascii=False))
    if "--kuru" not in sys.argv:
        with open(os.path.join(ROOT, "data", "pazar_yari_kal_lab.json"), "w", encoding="utf-8") as f:
            json.dump(sonuc, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
