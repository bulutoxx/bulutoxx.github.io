#!/usr/bin/env python3
"""YH-121: basket pro grubunda (NBA · NBL · WNBA) gösterilen kazanma olasılığı — çapalı skor farkı (pc) vs istemcinin
bugünkü yolu (pu: model farkı + ESPN çizgisi yarı yarıya). Önceden kayıtlı kapı (%99 GA). Zaman sıralı: bk_piyasa.ileri_yuru.
  python3 lab/bk_pro_capali_lab.py   → data/bk_pro_capali_lab.json"""
import json, os, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, "scripts"))
import bk_piyasa as B

GRUP = "pro"; RNG = np.random.default_rng(20261206); NB = 2000; SON14 = "2026-11-22"


def boot99(S, f):
    gl = sorted({x["gun"] for x in S}); by = {d: [x for x in S if x["gun"] == d] for d in gl}
    v = []
    for _ in range(NB):
        ix = RNG.integers(0, len(gl), len(gl)); v.append(f([x for i in ix for x in by[gl[i]]]))
    v = np.array(v); return [round(float(np.quantile(v, .005)), 5), round(float(np.quantile(v, .995)), 5)]


def main():
    BJ = B.jl(os.path.join(B.DATA, "basket.json"), {}) or {}
    plog = B.jl(os.path.join(B.DATA, "bk_predlog.json"), []) or []
    pz = {e["id"]: (e.get("pz") or ({"espn": e["odds"]} if e.get("odds") else {})) for e in plog}
    S, _ = B.ileri_yuru(B.satirlar(plog, BJ.get("leagues", {})))
    G = [x for x in S if x["g"] == GRUP]
    for x in G:   # istemcinin bugünkü gösterilen farkı (satirlar'daki pu ile aynı kural)
        es = (pz.get(x["id"]) or {}).get("espn") or {}
        x["mu"] = (1 - B.URETIM_W) * x["mm"] + B.URETIM_W * (-es["spread"]) if es.get("spread") is not None and es.get("ou") else x["mm"]
    ll = lambda T, k: float(np.mean([B._ll(x[k], x["y"]) for x in T]))
    dll = lambda T: ll(T, "pc") - ll(T, "pu")
    gl = sorted({x["gun"] for x in G}); yari = gl[len(gl) // 2]
    H1 = [x for x in G if x["gun"] < yari]; H2 = [x for x in G if x["gun"] >= yari]; S14 = [x for x in G if x["gun"] >= SON14]
    dbr = float(np.mean([(x["pc"] - x["y"]) ** 2 - (x["pu"] - x["y"]) ** 2 for x in G]))
    dis = float(np.mean([((x["pc"] >= .5) == bool(x["y"])) - ((x["pu"] >= .5) == bool(x["y"])) for x in G]))
    mse_c = float(np.mean([(x["ym"] - x["mc"]) ** 2 for x in G])); mse_u = float(np.mean([(x["ym"] - x["mu"]) ** 2 for x in G]))
    ga = boot99(G, dll)
    K = {"1": len(G) >= 300 and len(gl) >= 30, "2": ga[1] < 0, "3": dll(H1) < 0 and dll(H2) < 0,
         "4": dbr <= 0 and dis >= -0.005, "5": mse_c <= mse_u, "6": bool(S14) and dll(S14) < 0}
    out = {"madde": "YH-121", "grup": GRUP, "n": len(G), "gun": len(gl), "ll_pc": round(ll(G, "pc"), 5), "ll_pu": round(ll(G, "pu"), 5),
           "ll_pm": round(ll(G, "pm"), 5), "ll_pk": round(ll(G, "pk"), 5),
           "dll": round(dll(G), 5), "dll_ga99": ga, "yarilar": [round(dll(H1), 5), round(dll(H2), 5)], "n_yari": [len(H1), len(H2)],
           "dbrier": round(dbr, 5), "disabet": round(dis, 4), "mse_fark": {"capali": round(mse_c, 2), "istemci": round(mse_u, 2)},
           "son14": {"n": len(S14), "dll": round(dll(S14), 5) if S14 else None},
           "kapi": K, "gecti_1_6": all(K.values())}
    json.dump(out, open(os.path.join(B.DATA, "bk_pro_capali_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
