#!/usr/bin/env python3
"""YH-135 · Oransız (model yolu) maçta 1,5 Üst / 3,5 Üst / KG Var için yola özgü yürüyen Platt (yalnız ölçüm).

Veri: data/predlog.json kilitli "pz" (PZ_KAYIT), sonuçlu, kimlikle tekil, "mp" yok (oransız).
Her sınama günü D: yalnız D'den önce sonuçlanmış oransız kayıtlarla (>= 200) fit_platt (λ = 30); q = σ(a + b·logit p).
Sonra tutarlılık: U15 >= U25, U35 <= U25. Taban = kilitli değer. Kapı: lab/YOL_HARITASI.md YH-135.
Çıktı: data/pazar_m_kal_lab.json
"""
import json
import math
import os
import sys
from datetime import date, timedelta

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from predlog_tekil import tekillestir  # noqa: E402
from pazar import PZ_KAYIT, fit_platt, _logit, _sig  # noqa: E402

MIN_EGITIM = 200
B = 2000
PAZAR = {"U15": lambda h, a: h + a > 1.5, "U35": lambda h, a: h + a > 3.5, "KGV": lambda h, a: h > 0 and a > 0}
iU25 = PZ_KAYIT.index("U25")


def main():
    log, _ = tekillestir(json.load(open(os.path.join(ROOT, "data", "predlog.json"), encoding="utf-8")))
    rows = [e for e in log if e.get("pz") and e.get("pzv") == 1 and not e.get("mp")
            and isinstance(e.get("r"), list) and len(e["r"]) == 2]
    rows.sort(key=lambda e: e["d"])
    gunler = sorted({e["d"] for e in rows})
    sonuc = {"v": 1, "madde": "YH-135", "tarih": date.today().isoformat(), "n_kayit": len(rows),
             "kapsam": [gunler[0], gunler[-1]] if gunler else None, "pazarlar": {}}
    rng = np.random.default_rng(135)
    for m, fn in PAZAR.items():
        i = PZ_KAYIT.index(m)
        p = np.array([e["pz"][i] / 1000 for e in rows]); u25 = np.array([e["pz"][iU25] / 1000 for e in rows])
        y = np.array([1.0 if fn(*e["r"]) else 0.0 for e in rows]); d = np.array([e["d"] for e in rows])
        guc = np.array([e.get("pk") == "guc" for e in rows])
        q = p.copy(); test = np.zeros(len(rows), bool); fits = {}
        for D in gunler:
            tr = d < D; te = d == D
            if tr.sum() < MIN_EGITIM:
                continue
            c = fit_platt(p[tr], y[tr]); fits[D] = c
            q[te] = _sig(c["a"] + c["b"] * _logit(p[te])); test[te] = True
        if m == "U15":
            q = np.maximum(q, u25)
        elif m == "U35":
            q = np.minimum(q, u25)
        q = np.clip(q, 1e-6, 1 - 1e-6); pc = np.clip(p, 1e-6, 1 - 1e-6)
        llA = -(y * np.log(pc) + (1 - y) * np.log(1 - pc)); llB = -(y * np.log(q) + (1 - y) * np.log(1 - q))
        dl = llB - llA; db = (q - y) ** 2 - (pc - y) ** 2
        T = np.where(test)[0]
        tg = sorted(set(d[T]))
        n = len(T)
        r = {"n": int(n), "gun": len(tg)}
        if n:
            mean = float(dl[T].mean())
            # gün-blok bootstrap
            by = {g: T[d[T] == g] for g in tg}; gl = list(by)
            bs = []
            for _ in range(B):
                s = rng.choice(len(gl), len(gl))
                idx = np.concatenate([by[gl[k]] for k in s]); bs.append(dl[idx].mean())
            lo, hi = np.percentile(bs, [0.5, 99.5])
            orta = tg[len(tg) // 2]
            y1 = T[d[T] < orta]; y2 = T[d[T] >= orta]
            son = (date.fromisoformat(tg[-1]) - timedelta(days=13)).isoformat()
            s14 = T[d[T] >= son]; gT = T[guc[T]]
            r.update({
                "sinama": [tg[0], tg[-1]], "ll_taban": round(float(llA[T].mean()), 5), "ll_aday": round(float(llB[T].mean()), 5),
                "delta_ll": round(mean, 5), "ga99": [round(float(lo), 5), round(float(hi), 5)],
                "yarilar": [round(float(dl[y1].mean()), 5), round(float(dl[y2].mean()), 5)], "yari_n": [int(len(y1)), int(len(y2))],
                "delta_brier": round(float(db[T].mean()), 5), "son14": round(float(dl[s14].mean()), 5), "son14_n": int(len(s14)),
                "guc": round(float(dl[gT].mean()), 5) if len(gT) else None, "guc_n": int(len(gT)),
                "son_kalibrator": fits[max(fits)] if fits else None,
            })
            k = {"1_n": n >= 300 and len(tg) >= 15, "2_ga": hi < 0, "3_yarilar": r["yarilar"][0] < 0 and r["yarilar"][1] < 0,
                 "4_brier": r["delta_brier"] <= 0, "5_son14": r["son14"] < 0, "6_guc": r["guc"] is not None and r["guc"] < 0}
            k = {a_: bool(b_) for a_, b_ in k.items()}; r["kapi"] = k; r["karar"] = "gecti" if all(k.values()) else "reddedildi"
        sonuc["pazarlar"][m] = r
        print(m, json.dumps(r, ensure_ascii=False))
    if "--kuru" not in sys.argv:
        with open(os.path.join(ROOT, "data", "pazar_m_kal_lab.json"), "w", encoding="utf-8") as f:
            json.dump(sonuc, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
