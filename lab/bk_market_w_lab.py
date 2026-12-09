#!/usr/bin/env python3
"""YH-134 ölçümü: basket model–piyasa çizgisi karışım ağırlığı (market.w).

A = üretim (w sabit 0,5: learn_market kilit anı `odds` bulamıyor).
B = aday learn_market: eğitim çizgisi maç öncesi son görüntü `pz.espn` (yoksa `odds`),
    her sınama günü D için yalnız D'den önceki sonuçlu kayıtlarla (tüm ligler).
Sınama: tekil, sonuçlu, ESPN spread + ou'lu, kolej dışı maçlar, gün ≥ 2026-11-01.
Çıktı: data/bk_market_w_lab.json (yalnız türetilmiş özet)."""
import json, math, os, random, sys
from statistics import NormalDist

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(KOK, "data")
BAS = "2026-11-01"
KOLEJ = {"ncaa", "ncaaw"}
IZGARA = (0, .25, .5, .75, 1)
PHI = NormalDist().cdf


def cizgi(e):
    es = ((e.get("pz") or {}).get("espn")) or {}
    if es.get("spread") is not None and es.get("ou"):
        return -float(es["spread"]), float(es["ou"])
    od = e.get("odds") or {}
    if od.get("spread") is not None and od.get("ou"):
        return -float(od["spread"]), float(od["ou"])
    return None


def learn(es):
    """Aday learn_market (scripts/basket.py ile aynı amaç ve ızgara)."""
    if len(es) < 60:
        return None
    best, bw = None, .5
    for w in IZGARA:
        err = 0
        for e, (mk_m, mk_t) in es:
            mm = e["ph"] - e["pa"]; tm = e["ph"] + e["pa"]
            pmar = (1 - w) * mm + w * mk_m; ptot = (1 - w) * tm + w * mk_t
            err += ((e["r"][0] - e["r"][1]) - pmar) ** 2 + ((e["r"][0] + e["r"][1]) - ptot) ** 2
        if best is None or err < best:
            best, bw = err, w
    return bw


def main():
    log = json.load(open(os.path.join(DATA, "bk_predlog.json"), encoding="utf-8"))
    lg_sm = {k: v.get("sm") for k, v in (json.load(open(os.path.join(DATA, "basket.json"), encoding="utf-8")).get("leagues") or {}).items()}
    gor, rows = set(), []
    for e in log:
        if e.get("id") in gor:
            continue
        gor.add(e.get("id"))
        r = e.get("r")
        if not isinstance(r, list) or len(r) != 2:
            continue
        c = cizgi(e)
        if c is None:
            continue
        rows.append((e, c))
    rows.sort(key=lambda x: x[0]["d"])
    gunler = sorted({e["d"] for e, _ in rows if e["d"] >= BAS})
    sat, wler = [], {}
    for D in gunler:
        tr = [x for x in rows if x[0]["d"] < D]
        wB = learn(tr)
        wB = .5 if wB is None else wB
        wler[D] = wB
        for e, (mk_m, mk_t) in rows:
            if e["d"] != D or e["lg"] in KOLEJ:
                continue
            gd = e["r"][0] - e["r"][1]; gt = e["r"][0] + e["r"][1]
            if gd == 0:
                continue
            sm = lg_sm.get(e["lg"]) or 12.0
            mm = e["ph"] - e["pa"]; tm = e["ph"] + e["pa"]
            o = {"d": D, "lg": e["lg"]}
            for kol, w in (("A", .5), ("B", wB)):
                mar = (1 - w) * mm + w * mk_m; tot = (1 - w) * tm + w * mk_t
                p = min(max(PHI(mar / sm), 1e-6), 1 - 1e-6); y = 1 if gd > 0 else 0
                o[kol] = {"E": (gd - mar) ** 2 + (gt - tot) ** 2, "maf": abs(gd - mar), "mat": abs(gt - tot),
                          "ll": -math.log(p if y else 1 - p), "br": (p - y) ** 2, "isa": int((mar > 0) == (gd > 0))}
            sat.append(o)
    n = len(sat); gs = sorted({o["d"] for o in sat})

    def ort(S, k, kol):
        return sum(o[kol][k] for o in S) / len(S) if S else float("nan")

    def fark(S, k):
        return ort(S, k, "B") - ort(S, k, "A")

    # gün-blok bootstrap
    blok = {}
    for o in sat:
        blok.setdefault(o["d"], []).append(o["B"]["E"] - o["A"]["E"])
    bl = list(blok.values()); rnd = random.Random(134); bs = []
    for _ in range(2000):
        s = c = 0
        for _ in range(len(bl)):
            b = bl[rnd.randrange(len(bl))]; s += sum(b); c += len(b)
        bs.append(s / c)
    bs.sort()
    ga99 = [bs[int(0.005 * 2000)], bs[int(0.995 * 2000) - 1]]
    yari = gs[len(gs) // 2] if gs else None
    S1 = [o for o in sat if o["d"] < yari]; S2 = [o for o in sat if o["d"] >= yari]
    lig = {}
    for o in sat:
        lig.setdefault(o["lg"], []).append(o)
    out = {
        "v": 1, "madde": "YH-134", "bas": BAS, "n": n, "gun": len(gs), "son_gun": gs[-1] if gs else None,
        "w_son": wler[gunler[-1]] if gunler else None, "w_dagilim": {str(w): sum(1 for v in wler.values() if v == w) for w in IZGARA},
        "A": {k: round(ort(sat, k, "A"), 4) for k in ("E", "maf", "mat", "ll", "br", "isa")},
        "B": {k: round(ort(sat, k, "B"), 4) for k in ("E", "maf", "mat", "ll", "br", "isa")},
        "dE": round(fark(sat, "E"), 3), "dE_ga99": [round(x, 3) for x in ga99],
        "yarilar": {"n": [len(S1), len(S2)], "dE": [round(fark(S1, "E"), 3), round(fark(S2, "E"), 3)]},
        "dMAE_fark": round(fark(sat, "maf"), 4), "dMAE_toplam": round(fark(sat, "mat"), 4),
        "dLL": round(fark(sat, "ll"), 5), "dBrier": round(fark(sat, "br"), 5), "dIsabet": round(fark(sat, "isa"), 4),
        "ligler": {k: {"n": len(v), "dE": round(fark(v, "E"), 3)} for k, v in sorted(lig.items())},
    }
    k = out
    out["kapi"] = {
        "1_n_gun": n >= 200 and len(gs) >= 20,
        "2_ga99_ust_lt0": ga99[1] < 0,
        "3_yarilar": k["yarilar"]["dE"][0] < 0 and k["yarilar"]["dE"][1] < 0,
        "4_mae": k["dMAE_fark"] <= 0 and k["dMAE_toplam"] <= 0,
        "5_olasilik": k["dLL"] <= 0 and k["dBrier"] <= 0 and k["dIsabet"] >= -0.005,
    }
    json.dump(out, open(os.path.join(DATA, "bk_market_w_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    sys.exit(main())
