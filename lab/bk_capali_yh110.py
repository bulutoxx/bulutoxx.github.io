#!/usr/bin/env python3
"""YH-110: YH-109 çapalı kazanma olasılığı (kolej) — yalnız gün ≥ 2026-12-01 (bağımsız örneklem). Önceden kayıtlı kapı (2026-11-30).
Ağırlıklar ileri yürüyen (scripts/bk_piyasa.ileri_yuru, tüm önceki günlerle). Ağ gerektirmez.
  python3 lab/bk_capali_yh110.py   → data/bk_capali_yh110.json"""
import json, os, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, "scripts"))
import bk_piyasa as B

GRUP, BASLA = "kolej", "2026-12-01"; RNG = np.random.default_rng(20261212); NB = 2000


def main():
    BJ = B.jl(os.path.join(B.DATA, "basket.json"), {}) or {}
    plog = B.jl(os.path.join(B.DATA, "bk_predlog.json"), []) or []
    S, _ = B.ileri_yuru(B.satirlar(plog, BJ.get("leagues", {})))
    G = [x for x in S if x["g"] == GRUP and x["gun"] >= BASLA]
    ll = lambda T, k: float(np.mean([B._ll(x[k], x["y"]) for x in T])) if T else 0.0
    dll = lambda T: ll(T, "pc") - ll(T, "ph_")
    gl = sorted({x["gun"] for x in G}); yari = gl[len(gl) // 2] if gl else ""
    H1 = [x for x in G if x["gun"] < yari]; H2 = [x for x in G if x["gun"] >= yari]
    by = {d: [x for x in G if x["gun"] == d] for d in gl}; v = []
    for _ in range(NB):
        ix = RNG.integers(0, len(gl), len(gl)); v.append(dll([x for i in ix for x in by[gl[i]]]))
    ga = [round(float(np.quantile(v, .025)), 5), round(float(np.quantile(v, .975)), 5)] if gl else [0, 0]
    dbr = float(np.mean([(x["pc"] - x["y"]) ** 2 - (x["ph_"] - x["y"]) ** 2 for x in G])) if G else 0.0
    dis = float(np.mean([((x["pc"] >= .5) == bool(x["y"])) - ((x["ph_"] >= .5) == bool(x["y"])) for x in G])) if G else 0.0
    K = {"1": len(G) >= 400 and len(gl) >= 10, "2": ga[1] < 0, "3": dll(H1) < 0 and dll(H2) < 0, "4": dbr <= 0 and dis >= -0.005}
    out = {"madde": "YH-110", "grup": GRUP, "baslangic": BASLA, "n": len(G), "gun": len(gl), "ilk_gun": gl[0] if gl else None, "son_gun": gl[-1] if gl else None,
           "ll_pc": round(ll(G, "pc"), 5), "ll_ph": round(ll(G, "ph_"), 5), "dll": round(dll(G), 5), "dll_ga95": ga,
           "yarilar": [round(dll(H1), 5), round(dll(H2), 5)], "n_yari": [len(H1), len(H2)], "dbrier": round(dbr, 5), "disabet": round(dis, 4),
           "kapi_1_4": K, "gecti_1_4": all(K.values()), "not": "(5) duman + canli_gt_test yalnız (1)–(4) geçerse koşulur."}
    json.dump(out, open(os.path.join(B.DATA, "bk_capali_yh110.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
