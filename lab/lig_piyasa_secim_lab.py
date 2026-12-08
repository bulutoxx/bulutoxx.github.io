#!/usr/bin/env python3
"""YH-127: oranlı maçta lig başına birikimli LL(ps) − LL(mp) > 0 (n ≥ 30, yalnız önceki günler) ise 1X2'de mp gösterilmesi.

Salt ölçüm. Veri: data/predlog.json (tekilleştirilmiş), sonuçlu + ps + mp satırları.
Çıktı: data/lig_piyasa_secim_lab.json
"""
import json, math, os, random, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from predlog_tekil import tekillestir  # noqa: E402

N_MIN, ESIK, B, EPS = 30, 0.0, 2000, 1e-9
# YH-128: --bas GGGG-AA-GG → yalnız o gün ve sonrası değerlendirilir (lig durumu yine tüm önceki günlerle birikir)
BAS = sys.argv[sys.argv.index("--bas") + 1] if "--bas" in sys.argv else None


def norm(v):
    try:
        if not v or len(v) != 3:
            return None
        s = sum(v)
        return [x / s for x in v] if s > 0 else None
    except Exception:
        return None


def main():
    log, _ = tekillestir(json.load(open(os.path.join(ROOT, "data", "predlog.json"))))
    rows = []
    for e in log:
        r, ps, mp = e.get("r"), norm(e.get("ps")), norm(e.get("mp"))
        if not (isinstance(r, list) and len(r) == 2 and ps and mp and e.get("d")):
            continue
        y = 0 if r[0] > r[1] else 1 if r[0] == r[1] else 2
        rows.append((e["d"][:10], e.get("lg"), ps, mp, y))
    rows.sort(key=lambda t: t[0])
    durum = defaultdict(lambda: [0, 0.0])  # lig -> n, Σ(LL ps − LL mp)
    out, gun_bekleyen, cur = [], [], None
    for d, lg, ps, mp, y in rows:
        if d != cur:  # gün değişti: önceki günün satırlarını duruma ekle
            for lg2, dl in gun_bekleyen:
                durum[lg2][0] += 1
                durum[lg2][1] += dl
            gun_bekleyen, cur = [], d
        n, s = durum[lg]
        sec = n >= N_MIN and s / n > ESIK
        q = mp if sec else ps
        lla, llb = -math.log(max(ps[y], EPS)), -math.log(max(q[y], EPS))
        bra = sum((ps[k] - (k == y)) ** 2 for k in range(3))
        brb = sum((q[k] - (k == y)) ** 2 for k in range(3))
        acca = int(max(range(3), key=lambda k: ps[k]) == y)
        accb = int(max(range(3), key=lambda k: q[k]) == y)
        out.append(dict(d=d, lg=lg, sec=sec, dll=llb - lla, dbr=brb - bra, acca=acca, accb=accb))
        gun_bekleyen.append((lg, lla + math.log(max(mp[y], EPS))))
    if BAS:
        out = [o for o in out if o["d"] >= BAS]
    et = [o for o in out if o["sec"]]
    res = {"v": 1, "madde": "YH-128" if BAS else "YH-127", "bas": BAS, "prm": {"n_min": N_MIN, "esik": ESIK, "B": B},
           "n_oranli": len(out), "n_etkilenen": len(et),
           "gunler": [out[0]["d"], out[-1]["d"]] if out else None}
    if et:
        gunler = sorted({o["d"] for o in et})
        byd = defaultdict(list)
        for o in et:
            byd[o["d"]].append(o["dll"])
        m = sum(o["dll"] for o in et) / len(et)
        rnd, bs = random.Random(127), []
        for _ in range(B):
            sm = cnt = 0
            for g in (rnd.choice(gunler) for _ in gunler):
                sm += sum(byd[g]); cnt += len(byd[g])
            bs.append(sm / cnt)
        bs.sort()
        yari = len(gunler) // 2
        h1 = [o["dll"] for o in et if o["d"] in set(gunler[:yari])]
        h2 = [o["dll"] for o in et if o["d"] in set(gunler[yari:])]
        res.update({
            "etkilenen_lig": sorted({o["lg"] for o in et}),
            "etkilenen_gun": len(gunler),
            "dLL": round(m, 4), "ga95": [round(bs[int(0.025 * B)], 4), round(bs[int(0.975 * B) - 1], 4)],
            "yarilar": [round(sum(h1) / len(h1), 4) if h1 else None, round(sum(h2) / len(h2), 4) if h2 else None],
            "yari_n": [len(h1), len(h2)],
            "dBrier": round(sum(o["dbr"] for o in et) / len(et), 4),
            "isabet_tum": [round(sum(o["acca"] for o in out) / len(out), 4), round(sum(o["accb"] for o in out) / len(out), 4)],
        })
        k = res
        k["kapi"] = {"1_n": len(et) >= 300, "2_ga": k["ga95"][1] < 0,
                     "3_yarilar": all(x is not None and x < 0 for x in k["yarilar"]),
                     "4_brier": k["dBrier"] <= 0,
                     "5_isabet": k["isabet_tum"][1] >= k["isabet_tum"][0] - 0.005}
        k["gecti"] = all(k["kapi"].values())
    else:
        res["gecti"] = False
    json.dump(res, open(os.path.join(ROOT, "data", "lig_piyasa_secim_yh128_lab.json" if BAS else "lig_piyasa_secim_lab.json"), "w"), ensure_ascii=False, indent=1)
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
