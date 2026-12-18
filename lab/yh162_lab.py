#!/usr/bin/env python3
"""YH-162 · basket · Kilit ufku: maçtan 7 gün önce kilitlenen tahmin ile 1 gün önce kilitlenen tahmin (yalnız ölçüm).

Üretimde basket kilidi fikstür ilk göründüğünde (≈ 7–8 gün önce) atılır; arada oynanan maçlar kilide girmez. Bu laboratuvar
data/bk_games.json arşivinde gün gün ileri yürür: her sınama günü D için
  A (taban, üretime yakın) = fit(eğitim: d < D − 7)   ·   B (aday) = fit(eğitim: d < D − 1)
ile aynı üretim modeli (scripts/basket.py fit / pred_means, lig params = data/basket.json) ile tahmin eder. Kazanma olasılığı
Φ((ph − pa) / sm_lig) iki kolda aynı. Yalnız türetilmiş toplu metrik data/yh162_lab.json'a yazılır; üretim değişmez.
Kapı lab/YOL_HARITASI.md YH-162'de ölçümden önce kayıtlı.
"""
import json, math, os, sys
from datetime import date, datetime, timedelta
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import basket as BK  # noqa: E402

DATA = os.path.join(ROOT, "data")
BAS = date(2025, 11, 1)
GUNCEL = "2026-11-01"
KOLEJ = {"ncaa", "ncaaw"}


def gun(g): return datetime.fromisoformat(g["dt"].replace("Z", "+00:00")).date()


def main():
    store = json.load(open(os.path.join(DATA, "bk_games.json"), encoding="utf-8"))
    bj = json.load(open(os.path.join(DATA, "basket.json"), encoding="utf-8"))
    bugun = date.today()
    satir = []   # (gün, lig, y, pA, pB, eA, eB)
    for lg, L in bj["leagues"].items():
        games = (store.get(lg) or {}).get("g", [])
        if len(games) < 200 or "params" not in L: continue
        P = L["params"]; sm = float(L["sm"]); mt = 200 if lg in KOLEJ else 80
        games = sorted(games, key=lambda g: g["dt"]); dts = [gun(g) for g in games]
        test_gun = sorted({d for d in dts if BAS <= d < bugun})
        if not test_gun: continue
        fits = {}

        def F(cut):
            if cut not in fits:
                tr = [g for g, d in zip(games, dts) if d < cut and (cut - d).days <= 400]
                fits[cut] = BK.fit(tr, cut, P) if len(tr) >= mt else None
            return fits[cut]
        for D in test_gun:
            fa, fb = F(D - timedelta(days=7)), F(D - timedelta(days=1))
            if fa is None or fb is None: continue
            for g, d in zip(games, dts):
                if d != D or g["hs"] == g["as_"]: continue
                ma = BK.pred_means(fa, g["h"], g["a"], g.get("neutral", False), P.get("newp"))
                mb = BK.pred_means(fb, g["h"], g["a"], g.get("neutral", False), P.get("newp"))
                if not ma or not mb: continue
                y = 1 if g["hs"] > g["as_"] else 0; fr = g["hs"] - g["as_"]
                pa_ = min(max(BK.phi((ma[0] - ma[1]) / sm), 1e-4), 1 - 1e-4)
                pb_ = min(max(BK.phi((mb[0] - mb[1]) / sm), 1e-4), 1 - 1e-4)
                satir.append((D.isoformat(), lg, y, pa_, pb_, abs(fr - (ma[0] - ma[1])), abs(fr - (mb[0] - mb[1]))))
            # bellek: eski fitleri at
            for c in [c for c in fits if c < D - timedelta(days=8)]: del fits[c]
        print(lg, sum(1 for s in satir if s[1] == lg), flush=True)

    def ozet(S):
        if not S: return None
        y = np.array([s[2] for s in S]); pa_ = np.array([s[3] for s in S]); pb_ = np.array([s[4] for s in S])
        lla = -(y * np.log(pa_) + (1 - y) * np.log(1 - pa_)); llb = -(y * np.log(pb_) + (1 - y) * np.log(1 - pb_))
        bra = (pa_ - y) ** 2; brb = (pb_ - y) ** 2
        return {"n": len(S), "gun": len({s[0] for s in S}), "ll_A": round(float(lla.mean()), 5), "ll_B": round(float(llb.mean()), 5),
                "d_ll": round(float((llb - lla).mean()), 5), "d_brier": round(float((brb - bra).mean()), 5),
                "isabet_A": round(float(((pa_ > .5) == y).mean()), 4), "isabet_B": round(float(((pb_ > .5) == y).mean()), 4),
                "mae_A": round(float(np.mean([s[5] for s in S])), 3), "mae_B": round(float(np.mean([s[6] for s in S])), 3)}

    def boot(S, B=2000, seed=20261218):
        by = {}
        for s in S:
            ya = -(math.log(s[3]) if s[2] else math.log(1 - s[3])); yb = -(math.log(s[4]) if s[2] else math.log(1 - s[4]))
            a = by.setdefault(s[0], [0.0, 0]); a[0] += yb - ya; a[1] += 1
        v = np.array(list(by.values())); rng = np.random.default_rng(seed); k = len(v); out = []
        for _ in range(B):
            ix = rng.integers(0, k, k); out.append(v[ix, 0].sum() / v[ix, 1].sum())
        return [round(float(np.percentile(out, 2.5)), 5), round(float(np.percentile(out, 97.5)), 5)]

    satir.sort()
    gunler = sorted({s[0] for s in satir}); orta = gunler[len(gunler) // 2] if gunler else ""
    tum = ozet(satir)
    sonuc = {"tarih": bugun.isoformat(), "madde": "YH-162", "yontem": "gün gün ileri yürüyüş; A = eğitim d < D−7, B = eğitim d < D−1; params ve sm data/basket.json",
             "tum": tum, "ga95": boot(satir) if satir else None,
             "yari1": ozet([s for s in satir if s[0] < orta]), "yari2": ozet([s for s in satir if s[0] >= orta]), "orta": orta,
             "guncel_sezon": ozet([s for s in satir if s[0] >= GUNCEL]),
             "kolej": ozet([s for s in satir if s[1] in KOLEJ]), "diger": ozet([s for s in satir if s[1] not in KOLEJ]),
             "lig": {lg: ozet([s for s in satir if s[1] == lg]) for lg in sorted({s[1] for s in satir})}}
    k = []
    if tum:
        g = sonuc
        k.append(("1", tum["n"] >= 5000 and tum["gun"] >= 120))
        k.append(("2", tum["d_ll"] <= -0.002 and g["ga95"][1] < 0))
        k.append(("3", bool(g["yari1"] and g["yari2"] and g["guncel_sezon"] and g["yari1"]["d_ll"] < 0 and g["yari2"]["d_ll"] < 0
                            and g["guncel_sezon"]["n"] >= 1000 and g["guncel_sezon"]["d_ll"] < 0)))
        k.append(("4", tum["d_brier"] < 0 and tum["mae_B"] < tum["mae_A"]))
        k.append(("5", tum["isabet_B"] >= tum["isabet_A"] - 0.002))
        k.append(("6", bool(g["kolej"] and g["diger"] and g["kolej"]["d_ll"] <= 0 and g["diger"]["d_ll"] <= 0)))
    sonuc["kapi"] = {a: b for a, b in k}; sonuc["gecti"] = bool(k) and all(b for _, b in k)
    json.dump(sonuc, open(os.path.join(DATA, "yh162_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(sonuc, ensure_ascii=False)[:3000])


if __name__ == "__main__":
    main()
