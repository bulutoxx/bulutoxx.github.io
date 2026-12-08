"""OXXai · YH-129 · Canlı seçim olasılığının %80–%90 bandında gösterim kalibrasyonu (ağ kullanmaz; yalnız numpy).

  python3 lab/canli_bant_lab.py            ölç → data/canli_bant_lab.json

ÖNCEDEN KAYITLI KAPI (lab/YOL_HARITASI.md YH-129, commit badbab8, ölçümden önce):
  Veri: lab/canli_kuyruk_lab.py kayitlar() aynen. Birim: 0,80 < p ≤ 0,90.
  Aday: x0 = logit 0,80, x1 = logit 0,90; x0 < x ≤ x1 → x' = x0 + c(x − x0); c ızgarası 0,20…1,00, her gün D için
  yalnız D'den önceki bant kayıtlarıyla (≥ 150). Kapı: n ≥ 400 ve gün ≥ 14; gün-blok B 2000 %95 GA üst < 0; iki yarı < 0;
  ΔBrier ≤ 0; tek yanlı p ≤ 0,01; ilk görünüş ΔLL < 0; dk<75 ve dk≥75 ΔLL ≤ 0; son 14 gün ΔLL < 0.
"""
import json, math, os, sys, datetime
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "lab")); sys.path.insert(0, os.path.join(ROOT, "scripts"))
import canli_kuyruk_lab as K

OUT = os.path.join(ROOT, "data", "canli_bant_lab.json")
P0, P1 = 0.80, 0.90; X0 = math.log(P0 / (1 - P0)); X1 = math.log(P1 / (1 - P1))
GRID = [round(0.20 + 0.05 * i, 2) for i in range(17)]
MIN_TR, B, ALFA, N_MIN, G_MIN = 150, 2000, 0.01, 400, 14
EPS = 1e-6


def esle(p, c):
    p = np.clip(np.asarray(p, dtype=np.float64), EPS, 1 - EPS); x = np.log(p / (1 - p))
    x2 = np.where((x > X0) & (x <= X1), X0 + c * (x - X0), x); return 1 / (1 + np.exp(-x2))


ll = K.ll


def main():
    R, dkmax = K.kayitlar()
    T = [r for r in R if P0 < r["p"] <= P1]; days = sorted({r["d"] for r in T})
    rows, cs = [], {}
    for D in days:
        tr = [r for r in T if r["d"] < D]
        if len(tr) < MIN_TR: continue
        pt = np.array([r["p"] for r in tr]); yt = np.array([r["ok"] for r in tr], dtype=float)
        c = min(GRID, key=lambda c: (float(ll(esle(pt, c), yt).mean()), -c)); cs[D] = c
        for r in T:
            if r["d"] == D: rows.append(dict(r, c=c, q=float(esle([r["p"]], c)[0])))
    sd = sorted({r["d"] for r in rows}); G = len(sd)
    base = {"madde": "YH-129", "zaman": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ"),
            "tasarim": {"p0": P0, "p1": P1, "grid": [GRID[0], GRID[-1], 0.05], "min_egitim": MIN_TR, "B": B, "alfa": ALFA,
                        "n_min": N_MIN, "gun_min": G_MIN, "birim": "bant kaydı (0,80 < p ≤ 0,90), gün-blok bootstrap"},
            "kayit": len(R), "bant_kayit": len(T)}
    if len(rows) < N_MIN or G < G_MIN:
        base.update(karar="veri_bekliyor", sinama_n=len(rows), sinama_gun=G)
        json.dump(base, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1); print(base); return
    di = {d: i for i, d in enumerate(sd)}
    p = np.array([r["p"] for r in rows]); q = np.array([r["q"] for r in rows]); y = np.array([r["ok"] for r in rows], dtype=float)
    g = np.array([di[r["d"]] for r in rows])
    dl = ll(q, y) - ll(p, y); db = (q - y) ** 2 - (p - y) ** 2
    sum_d = np.bincount(g, dl, G); cnt = np.bincount(g, minlength=G).astype(float)
    rng = np.random.default_rng(20261208); bs = []
    for _ in range(B):
        ix = rng.integers(0, G, G); bs.append(sum_d[ix].sum() / max(1.0, cnt[ix].sum()))
    bs = np.array(bs); ga = [float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))]; p_tek = float((bs >= 0).mean())
    h = G // 2; m1 = g < h; m2 = ~m1; son14 = g >= G - 14
    seen, ix1 = set(), []
    for i, r in sorted(enumerate(rows), key=lambda t: (t[1]["ts"], t[1]["dk"])):
        k = (r["id"], r["k"])
        if k not in seen: seen.add(k); ix1.append(i)
    ilk = np.zeros(len(rows), bool); ilk[np.array(ix1, dtype=int)] = True

    def oz(m):
        return {"n": int(m.sum()), "gercek": round(float(y[m].mean()), 4) if m.any() else None,
                "ort_p_uretim": round(float(p[m].mean()), 4) if m.any() else None,
                "ort_p_aday": round(float(q[m].mean()), 4) if m.any() else None,
                "dLL": round(float(dl[m].mean()), 5) if m.any() else None, "dBrier": round(float(db[m].mean()), 5) if m.any() else None}
    dk = np.array([r["dk"] for r in rows], dtype=float)
    S = {"tum": oz(np.ones(len(rows), bool)), "yari1": oz(m1), "yari2": oz(m2), "ilk_gorunus": oz(ilk),
         "dk75_alti": oz(dk < 75), "dk75_ustu": oz(dk >= 75), "son14": oz(son14)}
    k = {"n>=400_gun>=14": True, "ga95_ust<0": ga[1] < 0, "yarilar<0": S["yari1"]["dLL"] < 0 and S["yari2"]["dLL"] < 0,
         "dBrier<=0": S["tum"]["dBrier"] <= 0, "p<=0.01": p_tek <= ALFA, "ilk_gorunus_dLL<0": S["ilk_gorunus"]["dLL"] < 0,
         "dk_alt_kumeler<=0": (S["dk75_alti"]["dLL"] or 0) <= 0 and (S["dk75_ustu"]["dLL"] or 0) <= 0,
         "son14_dLL<0": S["son14"]["dLL"] < 0}
    gecti = all(k.values())
    base.update({"sinama_gunleri": [sd[0], sd[-1], G], "c_gun": cs, "dLL": round(float(dl.mean()), 5),
                 "ga95": [round(ga[0], 5), round(ga[1], 5)], "p_tek": round(p_tek, 4), "ozet": S, "kapi": k, "gecti": gecti,
                 "karar": "gecti" if gecti else "reddedildi"})
    if gecti:   # uygulanacak c: tüm bant kayıtlarıyla (aynı ızgara, aynı ölçüt)
        pa = np.array([r["p"] for r in T]); ya = np.array([r["ok"] for r in T], dtype=float)
        base["c_tum"] = min(GRID, key=lambda c: (float(ll(esle(pa, c), ya).mean()), -c))
    json.dump(base, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(base, ensure_ascii=False, indent=1))
    if gecti and "--uygula" in sys.argv:
        A = {"v": 1, "madde": "YH-129", "kabul": True, "p0": P0, "p1": P1, "c": base["c_tum"], "zaman": base["zaman"],
             "kanit": {"n": S["tum"]["n"], "dLL": base["dLL"], "ga95": base["ga95"], "gun": G},
             "aciklama": "Canlı gösterim kalibrasyonu: 0,80 < p ≤ 0,90 → logit p' = logit 0,80 + c·(logit p − logit 0,80). Yalnız gösterim; altın / işaret / aday seçimleri bant öncesi değerle. Geri alma: kabul=false."}
        json.dump(A, open(os.path.join(ROOT, "data", "canli_bant.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("yazıldı: data/canli_bant.json")


if __name__ == "__main__":
    main()
