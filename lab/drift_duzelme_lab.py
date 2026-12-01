"""YH-112 · Drift düzelme kuralı ölçümü (önceden kayıtlı kapı, lab/YOL_HARITASI.md).

A = eski düzelme kuralı (duzelme_son = 0), B = aday (alarm sonrası son 8 gözlem, n7 < 8 iken).
Sunulan olasılık = a·model + (1 − a)·referans (oranlı: piyasa payı; oransız: temel yol g0), a = lig ağırlığı
(pazar ve _t kolunun en küçüğü), maç günü ÖNCEKİ günün sonundaki durumla (sızıntısız).
Birincil veri: geçmiş arşiv (motorun geriye dönük testi). İkincil: canlı kilitli günlük (zarar yok ölçütü).
Çıktı: data/drift_duzelme_lab.json. Ağ yok.
"""
import collections, json, math, os, sys
from datetime import date, timedelta
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "lab")); sys.path.insert(0, os.path.join(ROOT, "scripts"))
import drift as DR

DATA = os.path.join(ROOT, "data")


def _y3(r): return 0 if r[0] > r[1] else 1 if r[0] == r[1] else 2


def gecmis_satir(U, season, P):
    core = {lg: d["matches"] for lg, d in season.items() if not d.get("cup") and d.get("src") != "espn"}
    bt = U.backtest(core, P); rows = bt["rows"]
    lh = np.array([r[2] for r in rows]); la = np.array([r[3] for r in rows]); gs = P.get("gscale", 1.0)
    p, pO, _, _ = U.outcome_probs(lh * gs, la * gs, P["rho"]); p = U.apply_cal(p, P)
    out = []
    for i, (lg, m, _, _) in enumerate(rows):
        y = _y3(m["ft"]); ov = int(sum(m["ft"]) > 2)
        if m.get("odds") and all(m["odds"]):
            out.append((lg, m["d"], "1x2", [float(x) for x in p[i]], [float(x) for x in DR._pay(m["odds"])], y))
        if m.get("ou") and all(m["ou"]):
            out.append((lg, m["d"], "ou", float(pO[i]), float(DR._pay(m["ou"])[0]), ov))
    return out


def canli_satir(plog):
    out = []
    for e in plog:
        r = e.get("r")
        if not isinstance(r, list) or len(r) != 2: continue
        y = _y3(r); ov = int(sum(r) > 2)
        m, q = (e.get("pc"), e.get("mpc")) if e.get("pc") and e.get("mpc") else (e.get("p"), e.get("mp"))
        if isinstance(m, list) and isinstance(q, list) and len(m) == 3 and len(q) == 3:
            out.append((e["lg"], e["d"], "1x2", m, q, y))
        mo, qo = (e.get("pco"), e.get("mpco")) if e.get("mpco") is not None and e.get("pco") is not None else (e.get("o"), e.get("mo"))
        if isinstance(mo, (int, float)) and isinstance(qo, (int, float)):
            out.append((e["lg"], e["d"], "ou", mo, qo, ov))
        if not e.get("mp") and isinstance(e.get("g0"), list) and len(e["g0"]) == 3 and isinstance(e.get("p"), list):
            out.append((e["lg"], e["d"], "1x2_t", e["p"], e["g0"], y))
            if isinstance(e.get("g0o"), (int, float)) and isinstance(e.get("o"), (int, float)) and abs(e["o"] - e["g0o"]) > 1e-9:
                out.append((e["lg"], e["d"], "ou_t", e["o"], e["g0o"], ov))
    return out


def delta(t):
    lg, d, pz, m, q, y = t
    return DR._ll3(m, y) - DR._ll3(q, y) if isinstance(m, list) else DR._ll2(m, y) - DR._ll2(q, y)


def sunulan(t, a):
    lg, d, pz, m, q, y = t
    if isinstance(m, list):
        z = [a * m[k] + (1 - a) * q[k] for k in range(3)]; s = sum(z); z = [v / s for v in z]
        return -math.log(max(z[y], 1e-9)), sum((z[k] - (k == y)) ** 2 for k in range(3))
    z = a * m + (1 - a) * q
    return -math.log(max(z if y else 1 - z, 1e-9)), (z - y) ** 2


def agirlik(iz, lg, ana, gun):
    once = (date.fromisoformat(gun) - timedelta(days=1)).isoformat()
    v = [iz.get((lg, p), {}).get(once, 1.0) for p in (ana, ana + "_t")]
    return min(v)


def karsilastir(satir, k, h, mu, sig):
    seri = [(t[0], t[1], t[2], delta(t)) for t in satir]
    izA, izB = {}, {}
    _, _, naA = DR.oynat(seri, k, h, mu, sig, duzelme_son=0, iz=izA)
    _, _, naB = DR.oynat(seri, k, h, mu, sig, duzelme_son=8, iz=izB)
    fark = []
    for t in satir:
        ana = t[2].replace("_t", "")
        aA, aB = agirlik(izA, t[0], ana, t[1]), agirlik(izB, t[0], ana, t[1])
        if abs(aA - aB) < 1e-12: continue
        lA, bA = sunulan(t, aA); lB, bB = sunulan(t, aB)
        fark.append((t[1], t[0], t[2], lB - lA, bB - bA, aA, aB))
    return fark, naA, naB


def ozet(fark, B=2000, seed=11):
    if not fark: return {"n": 0}
    fark.sort(); d = np.array([f[3] for f in fark]); br = np.array([f[4] for f in fark])
    gunler = sorted({f[0] for f in fark}); gi = {g: i for i, g in enumerate(gunler)}
    blok = collections.defaultdict(list)
    for f in fark: blok[gi[f[0]]].append(f[3])
    bl = [np.array(blok[i]) for i in range(len(gunler))]
    rng = np.random.default_rng(seed); bs = []
    for _ in range(B):
        sec = rng.integers(len(bl), size=len(bl)); x = np.concatenate([bl[i] for i in sec]); bs.append(x.mean())
    yari = len(gunler) // 2; g_orta = gunler[yari] if gunler else None
    y1 = [f[3] for f in fark if f[0] < g_orta]; y2 = [f[3] for f in fark if f[0] >= g_orta]
    return {"n": len(fark), "gun": len(gunler), "ilk": gunler[0], "son": gunler[-1],
            "dLL": round(float(d.mean()), 6), "ga95": [round(float(np.percentile(bs, 2.5)), 6), round(float(np.percentile(bs, 97.5)), 6)],
            "yarilar": [round(float(np.mean(y1)), 6) if y1 else None, round(float(np.mean(y2)), 6) if y2 else None],
            "n_yari": [len(y1), len(y2)], "dBrier": round(float(br.mean()), 6),
            "lig_pazar": collections.Counter(f"{f[1]}/{f[2]}" for f in fark).most_common(15)}


def main():
    import update as U
    from predlog_tekil import tekillestir
    D = json.load(open(os.path.join(DATA, "drift.json"), encoding="utf-8"))
    G = D["gecmis_olcum"]; k, h = G["secilen"]["k"], G["secilen"]["h"]
    M = json.load(open(os.path.join(DATA, "model.json"), encoding="utf-8")); P = dict(M.get("params") or {})
    season = json.load(open(os.path.join(DATA, "season.json"), encoding="utf-8"))
    hs = gecmis_satir(U, season, P)
    mu_g, sig_g = DR.taban([(t[0], t[1], t[2], delta(t)) for t in hs])
    fh, naA_h, naB_h = karsilastir(hs, k, h, mu_g, sig_g)
    cs = canli_satir(tekillestir(json.load(open(os.path.join(DATA, "predlog.json"), encoding="utf-8")))[0])
    mu, sig = dict(D["prm"]["mu"]), dict(D["prm"]["sigma"])
    fc, naA_c, naB_c = karsilastir(cs, k, h, mu, sig)
    oh, oc = ozet(fh), ozet(fc)
    kapi = {"1_n_ge_300": oh["n"] >= 300,
            "2_ga_ust_lt_0": bool(oh.get("ga95") and oh["ga95"][1] < 0),
            "3_yarilar_lt_0": bool(oh.get("yarilar") and all(v is not None and v < 0 for v in oh["yarilar"])),
            "4_dBrier_le_0": bool(oh.get("dBrier") is not None and oh["dBrier"] <= 0),
            "5_canli_zarar_yok": (oc["n"] == 0) or oc["dLL"] <= 0.002,
            "6_alarm_esit": naA_h == naB_h and naA_c == naB_c}
    out = {"madde": "YH-112", "k": k, "h": h, "gecmis": {"satir": len(hs), "alarm_A": naA_h, "alarm_B": naB_h, **oh},
           "canli": {"satir": len(cs), "alarm_A": naA_c, "alarm_B": naB_c, **oc}, "kapi": kapi, "gecti": all(kapi.values()),
           "aciklama": "ΔLL = sunulan LL(B: alarm sonrası son 8 gözlemle düzelme) − LL(A: eski kural), yalnız ağırlığı farklı satırlar; gün-blok bootstrap B=2000."}
    json.dump(out, open(os.path.join(DATA, "drift_duzelme_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
