#!/usr/bin/env python3
"""YH-143: %70+ KUPO (fb_70) bacak olasılığına iddaa bülteni arşivinden yürüyen Platt — önceden kayıtlı kapı.

Sınama günleri 2026-11-10…2026-12-10; her gün Platt yalnız ÖNCEKİ arşiv günlerinden (bu dosyadaki kal70_ogren).
Bacak düzeyi: o günün p ≥ 0,60 önerileri, ΔLL / ΔBrier (gün-blok bootstrap, %99 GA). KUPO düzeyi: taban ve aday fb_70.
  python3 lab/kupo70_kal_lab.py   → data/kupo70_kal_lab.json
"""
import json, math, os, sys
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import oxx_kupon as K, pazar as PZM, arsiv  # noqa: E402

D0, D1, B = "2026-11-10", "2026-12-10", 2000
RNG = np.random.default_rng(20261211)

# --- aday kural (üretimde yok; YH-143 reddedildi — yalnız bu laboratuvarda) ---
KAL70_MIN_N, KAL70_P0 = 300, 0.60
KAL70_GRUP = {"1": "MS", "X": "MS", "2": "MS", "U25": "AU", "A25": "AU"}


def platt_fit(p, y, it=50):
    x = np.array([K._logit(v) for v in p]); y = np.asarray(y, float); w = np.array([0.0, 1.0])
    X = np.column_stack([np.ones_like(x), x])
    for _ in range(it):
        q = 1 / (1 + np.exp(-(X @ w))); g = X.T @ (y - q); H = (X * (q * (1 - q))[:, None]).T @ X + 1e-9 * np.eye(2)
        st = np.linalg.solve(H, g); w = w + st
        if np.abs(st).max() < 1e-9: break
    return float(w[0]), float(w[1])


def kal70_ogren(gun, P, PK, A, onbellek):
    T = {}
    for g in sorted(x for x in arsiv.gunler(K.DATA) if x < gun and x[:4].isdigit()):
        if g not in onbellek:
            M, S = K.arsiv_maclari(g, P, PK, A); L = []
            for m in M:
                r = K.rec(m)
                if r and r["p"] >= KAL70_P0:
                    ft, ht = S[m["mac"]]; L.append((r["kod"], r["p"], int(bool(PZM.outcome(r["kod"], ft, ht)))))
            onbellek[g] = L
        for kod, p, y in onbellek[g]:
            T.setdefault(KAL70_GRUP[kod], ([], []))[0].append(p); T[KAL70_GRUP[kod]][1].append(y)
    return {gr: (*platt_fit(ps, ys), len(ps)) for gr, (ps, ys) in T.items() if len(ps) >= KAL70_MIN_N}


def kal70_q(kod, p, KK):
    ab = (KK or {}).get(KAL70_GRUP.get(kod))
    return p if not ab else min(p, K._sig(ab[0] + ab[1] * K._logit(p)))


def fb70(M, A, kal70=None):
    """scripts/oxx_kupon.fb_kuponlar fb_70 kolunun birebir kopyası; kal70 verilirse bacak olasılığı q."""
    import itertools
    a = A["fb_70"]
    R = [(m, K.rec(m)) for m in M if m["lg"] not in set(A.get("lig_dis") or [])]
    R = [(m, dict(r, p=kal70_q(r["kod"], r["p"], kal70)) if kal70 else r) for m, r in R if r]
    c = sorted([(m, r) for m, r in R if r["p"] >= a["p_bacak"] - 1e-12 and r["oran"] >= a["omin"]], key=lambda x: -x[1]["p"])[:int(a["aday"])]
    best = None
    for n in range(2, int(a["en_cok"]) + 1):
        for comb in itertools.combinations(c, n):
            jp = math.prod(r["p"] for _, r in comb)
            if jp < a["p_kupon"] - 1e-12: continue
            to = math.prod(r["oran"] for _, r in comb)
            if best is None or (to, jp) > (best[0], best[1]): best = (to, jp, comb)
    return [K._kupon("fb_70", [K._bacak(m, r["kod"], r["p"], r["oran"]) for m, r in best[2]])] if best else []



def ll(p, y): p = min(max(p, 1e-6), 1 - 1e-6); return -math.log(p if y else 1 - p)


def main():
    DATA = K.DATA
    P = (K.jl(os.path.join(DATA, "model.json"), {}) or {}).get("params", {})
    PK = K.jl(os.path.join(DATA, "pazar_karne.json"), {}) or {}
    A = K.ayar_yukle({})
    gunler = sorted(g for g in arsiv.gunler(DATA) if D0 <= g <= D1)
    ob = {}
    bacak = []      # (gün, dLL, dBrier)
    kup = {"taban": [], "aday": []}   # (gün, p, tuttu, n_bacak)
    for g in gunler:
        k70 = kal70_ogren(g, P, PK, A, onbellek=ob)
        M, S = K.arsiv_maclari(g, P, PK, A)
        for m in M:
            r = K.rec(m)
            if not r or r["p"] < KAL70_P0: continue
            ft, ht = S[m["mac"]]; y = int(bool(PZM.outcome(r["kod"], ft, ht)))
            q = kal70_q(r["kod"], r["p"], k70)
            bacak.append((g, ll(q, y) - ll(r["p"], y), (q - y) ** 2 - (r["p"] - y) ** 2))
        if len(M) < K.MIN_FB_MAC: continue
        for kol, kk in (("taban", None), ("aday", k70)):
            for Kp in fb70(M, A, kk):
                t = all(PZM.outcome(b["kod"], *S[b["mac"]]) for b in Kp["bacaklar"])
                kup[kol].append((g, Kp["p"], int(bool(t)), len(Kp["bacaklar"])))
    days = sorted({b[0] for b in bacak}); ix = {d: i for i, d in enumerate(days)}
    dl = np.zeros(len(days)); db = np.zeros(len(days)); nn = np.zeros(len(days))
    for g, a, b in bacak: dl[ix[g]] += a; db[ix[g]] += b; nn[ix[g]] += 1
    bs = []
    for _ in range(B):
        s = RNG.integers(0, len(days), len(days)); bs.append(dl[s].sum() / nn[s].sum())
    h = len(days) // 2
    yari = [float(dl[:h].sum() / nn[:h].sum()), float(dl[h:].sum() / nn[h:].sum())]
    dLL = float(dl.sum() / nn.sum()); ga = [float(np.percentile(bs, 0.5)), float(np.percentile(bs, 99.5))]
    dBr = float(db.sum() / nn.sum())

    def ozet(L):
        if not L: return {"n": 0}
        n = len(L); t = sum(x[2] for x in L); pm = sum(x[1] for x in L) / n
        return {"n": n, "tutan": t, "isabet": round(t / n, 4), "ort_p": round(pm, 4), "kal_fark": round(abs(t / n - pm), 4),
                "ll": round(sum(ll(x[1], x[2]) for x in L) / n, 4), "ort_bacak": round(sum(x[3] for x in L) / n, 2)}
    T, Ad = ozet(kup["taban"]), ozet(kup["aday"])
    kapi = {
        "1_ga99_ust_lt0": ga[1] < 0, "2_yarilar_lt0": all(x < 0 for x in yari), "3_dbrier_le0": dBr <= 0,
        "4_kupo_sayisi": Ad["n"] >= 0.7 * T["n"] if T["n"] else False,
        "5_ll_ve_kal": bool(Ad["n"] and T["n"] and Ad["ll"] <= T["ll"] and Ad["kal_fark"] <= T["kal_fark"]),
        "6_isabet": bool(Ad["n"] and T["n"] and Ad["isabet"] >= T["isabet"]),
    }
    out = {"v": 1, "madde": "YH-143", "guncelleme": K.iso(K.datetime.now(K.timezone.utc)), "donem": [days[0], days[-1]],
           "bacak": {"n": int(nn.sum()), "gun": len(days), "dLL": round(dLL, 5), "ga99": [round(x, 5) for x in ga],
                     "yarilar": [round(x, 5) for x in yari], "dBrier": round(dBr, 5)},
           "kupo": {"taban": T, "aday": Ad}, "son_platt": kal70_ogren(D1 + "x", P, PK, A, onbellek=ob),
           "kapi": kapi, "gecti": all(kapi.values())}
    K.jw(os.path.join(DATA, "kupo70_kal_lab.json"), out)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
