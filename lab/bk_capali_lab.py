#!/usr/bin/env python3
"""YH-109: basket kolej grubunda kazanma olasılığı — çapalı skor farkı (pc) vs harman (ph_). Önceden kayıtlı kapı.
Zaman sıralı: scripts/bk_piyasa.ileri_yuru (her gün yalnız önceki günlerle öğrenilmiş ağırlıklar). Ağ gerektirmez.
  python3 lab/bk_capali_lab.py   → data/bk_capali_lab.json"""
import json, os, sys, math
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, "scripts"))
import bk_piyasa as B

GRUP = "kolej"; RNG = np.random.default_rng(20261130); NB = 2000


def boot99(S, f):
    gl = sorted({x["gun"] for x in S}); by = {d: [x for x in S if x["gun"] == d] for d in gl}
    v = []
    for _ in range(NB):
        ix = RNG.integers(0, len(gl), len(gl)); v.append(f([x for i in ix for x in by[gl[i]]]))
    v = np.array(v); return [round(float(np.quantile(v, .005)), 5), round(float(np.quantile(v, .995)), 5)]


def main():
    BJ = B.jl(os.path.join(B.DATA, "basket.json"), {}) or {}
    plog = B.jl(os.path.join(B.DATA, "bk_predlog.json"), []) or []
    S, _ = B.ileri_yuru(B.satirlar(plog, BJ.get("leagues", {})))
    G = [x for x in S if x["g"] == GRUP]
    ll = lambda T, k: float(np.mean([B._ll(x[k], x["y"]) for x in T]))
    dll = lambda T: ll(T, "pc") - ll(T, "ph_")
    gl = sorted({x["gun"] for x in G}); yari = gl[len(gl) // 2]
    H1 = [x for x in G if x["gun"] < yari]; H2 = [x for x in G if x["gun"] >= yari]
    dbr = float(np.mean([(x["pc"] - x["y"]) ** 2 - (x["ph_"] - x["y"]) ** 2 for x in G]))
    dis = float(np.mean([((x["pc"] >= .5) == bool(x["y"])) - ((x["ph_"] >= .5) == bool(x["y"])) for x in G]))
    ga = boot99(G, dll)
    R = [e for e in plog if e.get("r") and e.get("pg") and e["r"][0] != e["r"][1] and B.GRUP.get(e["lg"]) == GRUP]
    g_ll = {k: float(np.mean([B._ll(e["pg"][k], int(e["r"][0] > e["r"][1])) for e in R])) if R else None for k in ("pc", "ph")}
    K = {"1": len(G) >= 150 and len(gl) >= 20, "2": ga[1] < 0, "3": dll(H1) < 0 and dll(H2) < 0,
         "4": dbr <= 0 and dis >= -0.005, "5": len(R) >= 100 and g_ll["pc"] is not None and g_ll["pc"] < g_ll["ph"]}
    out = {"madde": "YH-109", "grup": GRUP, "n": len(G), "gun": len(gl), "ll_pc": round(ll(G, "pc"), 5), "ll_ph": round(ll(G, "ph_"), 5),
           "dll": round(dll(G), 5), "dll_ga99": ga, "yarilar": [round(dll(H1), 5), round(dll(H2), 5)], "n_yari": [len(H1), len(H2)],
           "dbrier": round(dbr, 5), "disabet": round(dis, 4), "golge": {"n": len(R), "ll_pc": g_ll["pc"] and round(g_ll["pc"], 5), "ll_ph": g_ll["ph"] and round(g_ll["ph"], 5)},
           "kapi": K, "gecti": all(K.values())}
    json.dump(out, open(os.path.join(B.DATA, "bk_capali_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
