"""YH-126 · Oransız (MS kapalı) Avrupa kupası maçında kupa modeli tahmini — zaman sıralı (sızıntısız) sınama.

Her maç günü D için scripts/update.py learn_strength yalnız D'den önceki maçlarla (tüm ligler + kupalar) yeniden öğrenilir.
λ_ev = mu·gamma·exp(a_h + d_a), λ_dep = mu·exp(a_a + d_h) (uygulamadaki kupa yolu, form çarpanı yok); 1X2 bağımsız Poisson.
Taban = D'den önceki tüm kupa maçlarının E/B/D sıklığı. Çıktı: data/kupa_oransiz_lab.json. Yalnız ölçüm.
"""
import json, math, os, random, sys, copy
from datetime import date
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import update as U

DATA = os.path.join(ROOT, "data"); EPS = 1e-9


def pois(l, K=10):
    o, p = [], math.exp(-l)
    for k in range(K + 1):
        o.append(p); p *= l / (k + 1)
    return o


def x12(lh, la):
    A, B = pois(lh), pois(la); h = d = a = 0.0
    for i, x in enumerate(A):
        for j, y in enumerate(B):
            if i > j: h += x * y
            elif i == j: d += x * y
            else: a += x * y
    z = h + d + a; return [h / z, d / z, a / z]


def main():
    season = json.load(open(os.path.join(DATA, "season.json"), encoding="utf-8"))
    model = json.load(open(os.path.join(DATA, "model.json"), encoding="utf-8"))
    P = {"decay": 0.004, "prior": 2.5, "rho": -0.06, "formW": 0.3, "mkt": 0.5}
    P.update({k: v for k, v in model.get("params", {}).items() if k in P})
    cups = [lg for lg, d in season.items() if d.get("cup")]
    hedef = sorted({m["d"] for lg in cups for m in season[lg]["matches"]
                    if m.get("season") == 2026 and m.get("ft") and None not in m["ft"][:2]})
    rows = []
    for D in hedef:
        cut = {}
        for lg, d in season.items():
            e = dict(d); e["matches"] = [m for m in d["matches"] if m["d"] < D]
            cut[lg] = e
        prev = [m for lg in cups for m in cut[lg]["matches"] if m.get("ft") and None not in m["ft"][:2]]
        if len(prev) < 50: continue
        c = [0, 0, 0]
        for m in prev: c[0 if m["ft"][0] > m["ft"][1] else 1 if m["ft"][0] == m["ft"][1] else 2] += 1
        taban = [x / sum(c) for x in c]
        S = U.learn_strength(cut, P, date.fromisoformat(D))
        T = S["teams"]
        for lg in cups:
            for m in season[lg]["matches"]:
                if m["d"] != D or not m.get("ft") or None in m["ft"][:2]: continue
                if m["h"] not in T or m["a"] not in T: continue   # takım çözülemezse aday da gizler
                ah, dh = T[m["h"]][0], T[m["h"]][1]; aa, da = T[m["a"]][0], T[m["a"]][1]
                lh = S["mu"] * S["gamma"] * ah * da; la = S["mu"] * aa * dh
                lh = min(max(lh, 0.15), 4.5); la = min(max(la, 0.1), 4)
                q = x12(lh, la); y = 0 if m["ft"][0] > m["ft"][1] else 1 if m["ft"][0] == m["ft"][1] else 2
                rows.append({"d": D, "lg": lg, "h": m["h"], "a": m["a"], "q": [round(x, 4) for x in q], "t": [round(x, 4) for x in taban], "y": y})
        print(D, len(rows), flush=True)
    ll = lambda p, y: -math.log(max(p[y], EPS))
    br = lambda p, y: sum((p[k] - (k == y)) ** 2 for k in range(3))
    for r in rows:
        r["dll"] = ll(r["q"], r["y"]) - ll(r["t"], r["y"]); r["dbr"] = br(r["q"], r["y"]) - br(r["t"], r["y"])
    n = len(rows); gunler = sorted({r["d"] for r in rows})
    ort = lambda L, k: sum(r[k] for r in L) / max(len(L), 1)
    G = {g: [r for r in rows if r["d"] == g] for g in gunler}
    random.seed(126); bs = []
    for _ in range(2000):
        s = [r for g in random.choices(gunler, k=len(gunler)) for r in G[g]]; bs.append(ort(s, "dll"))
    bs.sort(); ga99 = [bs[9], bs[1989]]
    yari = gunler[len(gunler) // 2]
    y1 = [r for r in rows if r["d"] < yari]; y2 = [r for r in rows if r["d"] >= yari]
    fav = [(max(r["q"]), int(r["y"] == max(range(3), key=lambda k: r["q"][k]))) for r in rows if max(r["q"]) >= 0.70]
    favb = []
    if fav:
        random.seed(7)
        for _ in range(2000):
            s = random.choices(fav, k=len(fav)); favb.append(sum(x[1] for x in s) / len(s))
        favb.sort()
    fav_ort = sum(x[0] for x in fav) / len(fav) if fav else None
    fav_goz = sum(x[1] for x in fav) / len(fav) if fav else None
    fav_ga = [favb[49], favb[1949]] if fav else None
    isa = lambda key: sum(1 for r in rows if max(range(3), key=lambda k: r[key][k]) == r["y"]) / n
    k = {
        "1_n": n >= 150 and len(gunler) >= 10,
        "2_ga99": ga99[1] < 0,
        "3_yarilar": ort(y1, "dll") < 0 and ort(y2, "dll") < 0,
        "4_brier": ort(rows, "dbr") < 0,
        "5_favori": bool(fav) and len(fav) >= 30 and fav_ga[0] <= fav_ort <= fav_ga[1],
    }
    out = {"v": 1, "madde": "YH-126", "guncelleme": date.today().isoformat(), "n": n, "gun": len(gunler),
           "ll_kupa": round(sum(ll(r["q"], r["y"]) for r in rows) / n, 4), "ll_taban": round(sum(ll(r["t"], r["y"]) for r in rows) / n, 4),
           "dll": round(ort(rows, "dll"), 4), "dll_ga99": [round(x, 4) for x in ga99],
           "yarilar": [round(ort(y1, "dll"), 4), round(ort(y2, "dll"), 4)], "yari_n": [len(y1), len(y2)],
           "dbrier": round(ort(rows, "dbr"), 4), "isabet_kupa": round(isa("q"), 4), "isabet_taban": round(isa("t"), 4),
           "favori": {"n": len(fav), "ort_tahmin": fav_ort and round(fav_ort, 4), "gozlenen": fav_goz and round(fav_goz, 4), "ga95": fav_ga and [round(x, 4) for x in fav_ga]},
           "kapi_cevrimdisi": k, "gecti_cevrimdisi": all(k.values())}
    json.dump(out, open(os.path.join(DATA, "kupa_oransiz_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
