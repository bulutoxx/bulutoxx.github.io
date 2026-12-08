#!/usr/bin/env python3
"""YH-131 · Pazar motoru gol ailesinde yürüyen ortak gol düzeyi kayması (yalnız ölçüm).

Kapı lab/YOL_HARITASI.md YH-131'de önceden kayıtlı (2026-12-08 18:35 UTC, c3ab755).
Veri: data/predlog.json kilitli `pz` kayıtları (aynı id → ilk kayıt), sonuç `r` / `rh`.
Aday: p' = σ(logit p + δ_D); δ_D yalnız D'den önceki 28 günün sonuçlu kayıtlarıyla (≥ 300 maç), G havuzlu MLE.
Çıktı: data/gol_duzey_lab.json
"""
import json, math, os, sys, random
from collections import defaultdict
from datetime import date, timedelta

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(KOK, "scripts"))
import pazar as PZ  # noqa: E402

G = ["U15", "U35", "IYU05", "IYU15", "2YU05", "2YU15"]
PENCERE, MIN_MAC, B = 28, 300, 2000
EPS = 1e-6


def lg(p): p = min(max(p, EPS), 1 - EPS); return math.log(p / (1 - p))
def sg(z): return 1 / (1 + math.exp(-z))


def kayitlar():
    d = json.load(open(os.path.join(KOK, "data/predlog.json")))
    gor, out = set(), []
    for r in d:
        if r["id"] in gor: continue
        gor.add(r["id"])
        if not r.get("pz") or r.get("pzv") != 1: continue
        ft = r.get("r")
        if not (isinstance(ft, list) and len(ft) == 2 and ft[0] is not None): continue
        ht = r.get("rh") if isinstance(r.get("rh"), list) else None
        z = dict(zip(PZ.PZ_KAYIT, [x / 1000 for x in r["pz"]]))
        obs = {}
        for k in G + ["U25"]:
            o = PZ.outcome(k, ft, ht)
            if o is not None and k in z: obs[k] = (z[k], int(o))
        if not any(k in obs for k in G): continue
        out.append({"d": r["d"], "lg": r["lg"], "oranli": bool(r.get("po") or r.get("ps") or r.get("mp")), "z": z, "obs": obs})
    out.sort(key=lambda x: x["d"])
    return out


def uygula(z, delta):
    """G'ye kayma + üretim tutarlılığı."""
    q = {k: sg(lg(z[k]) + delta) for k in G if k in z}
    u25 = z.get("U25")
    if u25 is not None:
        if "U15" in q: q["U15"] = max(q["U15"], u25)
        if "U35" in q: q["U35"] = min(q["U35"], u25)
    for p in ("IY", "2Y"):
        if p + "U15" in q and p + "U05" in q: q[p + "U15"] = min(q[p + "U15"], q[p + "U05"])
    return q


def fit_delta(rows):
    ps = [(lg(p), o) for r in rows for k, (p, o) in r["obs"].items() if k in G]
    d = 0.0
    for _ in range(30):
        g = h = 0.0
        for x, o in ps:
            s = sg(x + d); g += s - o; h += s * (1 - s)
        if h <= 0: break
        st = g / h; d -= st
        if abs(st) < 1e-9: break
    return max(-1.5, min(1.5, d))


def ll(p, o): p = min(max(p, EPS), 1 - EPS); return -math.log(p if o else 1 - p)


def main():
    R = kayitlar()
    gunler = sorted({r["d"] for r in R})
    test, deltas = [], {}
    for D in gunler:
        bas = (date.fromisoformat(D) - timedelta(days=PENCERE)).isoformat()
        once = [r for r in R if bas <= r["d"] < D]
        if len(once) < MIN_MAC: continue
        dl = fit_delta(once); deltas[D] = round(dl, 4)
        for r in R:
            if r["d"] != D: continue
            q = uygula(r["z"], dl)
            m = {"d": D, "lg": r["lg"], "oranli": r["oranli"], "per": {}}
            for k in G:
                if k not in r["obs"]: continue
                p, o = r["obs"][k]
                m["per"][k] = (ll(p, o), ll(q[k], o), (p - o) ** 2, (q[k] - o) ** 2, int((p > .5) == bool(o)), int((q[k] > .5) == bool(o)))
            if m["per"]: test.append(m)
    tg = sorted({m["d"] for m in test})
    def ozet(M):
        n = sum(len(m["per"]) for m in M)
        if not n: return None
        s = [sum(v[i] for m in M for v in m["per"].values()) / n for i in range(6)]
        return {"n_mac": len(M), "n_gozlem": n, "ll_uretim": round(s[0], 5), "ll_aday": round(s[1], 5), "delta_ll": round(s[1] - s[0], 5),
                "delta_brier": round(s[3] - s[2], 5), "isabet_uretim": round(s[4], 4), "isabet_aday": round(s[5], 4)}
    tum = ozet(test)
    # lig×gün blok bootstrap
    bl = defaultdict(lambda: [0.0, 0])
    for m in test:
        b = bl[(m["lg"], m["d"])]
        for v in m["per"].values(): b[0] += v[1] - v[0]; b[1] += 1
    bloklar = list(bl.values()); rnd = random.Random(131); bs = []
    for _ in range(B):
        s = c = 0
        for _ in range(len(bloklar)):
            x = bloklar[rnd.randrange(len(bloklar))]; s += x[0]; c += x[1]
        bs.append(s / c)
    bs.sort()
    ga = [round(bs[int(.025 * B)], 5), round(bs[int(.975 * B) - 1], 5)]
    p_tek = sum(1 for x in bs if x >= 0) / B
    yari = tg[len(tg) // 2] if tg else None
    y1 = ozet([m for m in test if m["d"] < yari]); y2 = ozet([m for m in test if m["d"] >= yari])
    son14 = ozet([m for m in test if m["d"] >= tg[-14]]) if len(tg) >= 14 else None
    pazar = {}
    for k in G:
        M = [{"per": {k: m["per"][k]}} for m in test if k in m["per"]]
        n = len(M)
        if n:
            pazar[k] = {"n": n, "delta_ll": round(sum(m["per"][k][1] - m["per"][k][0] for m in M) / n, 5)}
    orl = ozet([m for m in test if m["oranli"]]); ors = ozet([m for m in test if not m["oranli"]])
    k = {
        "1_n": bool(tum and tum["n_mac"] >= 1000 and len(tg) >= 21),
        "2_ga_ust_negatif": ga[1] < 0,
        "3_iki_yari_negatif": bool(y1 and y2 and y1["delta_ll"] < 0 and y2["delta_ll"] < 0),
        "4_brier": bool(tum and tum["delta_brier"] <= 0),
        "5_p": p_tek <= 0.01,
        "6_pazar_basina": all(v["delta_ll"] <= 0.0005 for v in pazar.values()),
        "7_oranli_oransiz": bool(orl and ors and orl["delta_ll"] <= 0 and ors["delta_ll"] <= 0),
        "8_son14": bool(son14 and son14["delta_ll"] < 0),
        "9_isabet": bool(tum and tum["isabet_aday"] >= tum["isabet_uretim"]),
    }
    out = {"v": 1, "madde": "YH-131", "tarih": date.today().isoformat(), "kapi_kaydi": "c3ab755",
           "kayit": len(R), "sinama": {"ilk": tg[0] if tg else None, "son": tg[-1] if tg else None, "gun": len(tg)},
           "tum": tum, "ga95": ga, "p_tek": round(p_tek, 4), "yari_sinir": yari, "yarilar": [y1, y2], "son14": son14,
           "pazar": pazar, "oranli": orl, "oransiz": ors, "delta_gunluk": deltas, "kapi": k, "gecti": all(k.values()),
           "son_delta": fit_delta([r for r in R if r["d"] >= (date.fromisoformat(gunler[-1]) - timedelta(days=PENCERE - 1)).isoformat()])}
    json.dump(out, open(os.path.join(KOK, "data/gol_duzey_lab.json"), "w"), ensure_ascii=False, indent=1)
    print(json.dumps({x: out[x] for x in ("sinama", "tum", "ga95", "p_tek", "yarilar", "son14", "pazar", "oranli", "oransiz", "kapi", "gecti", "son_delta")}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
