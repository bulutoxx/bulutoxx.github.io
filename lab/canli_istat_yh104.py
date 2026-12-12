"""OXXai YH-104 · YH-103 κ = 0 adayının bağımsız örneklemde (yalnız ≥ 2026-11-29 kayıtlar) sınanması.

Sabit aday κ = 0 vs üretim κ (data/canli_istat.json; kabul yoksa 0,5). Kapı lab/YOL_HARITASI.md YH-104'te
2026-11-28'de, ölçümden önce kaydedildi. --uygula: kapı geçerse data/canli_istat.json → kappa 0, kabul true.
Kullanım: python3 lab/canli_istat_yh104.py [--uygula]
"""
import json, os, random, sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts")); sys.path.insert(0, os.path.join(ROOT, "lab"))
import canli_istat as CI
from canli_istat_lab import load
from canli_istat_yurur import kayip

BASLA, ADAY, MIN_N, MIN_M, B, MAX_GOL = "2026-11-29", 0.0, 800, 100, 2000, 0.0005


def main(argv):
    C = CI.coef(os.path.join(ROOT, "data")); uretim = C["kappa"]
    R = [r for r in load(os.path.join(ROOT, "data", "archive", "live_stats")) if r["_d"] >= BASLA]
    S = []
    for r in R:
        a, u = kayip(r, ADAY, C), kayip(r, uretim, C)
        if a and u:
            S.append({"d": r["_d"], "id": r["id"], "dll": (a[0] + a[1]) - (u[0] + u[1]), "dms": a[0] - u[0], "dgol": a[1] - u[1], "dbr": a[2] - u[2]})
    ort = lambda xs: sum(xs) / len(xs) if xs else 0.0
    n = len(S); maclar = sorted({s["id"] for s in S}); gunler = sorted({s["d"] for s in S})
    orta = gunler[len(gunler) // 2] if gunler else ""
    y1 = ort([s["dll"] for s in S if s["d"] < orta]); y2 = ort([s["dll"] for s in S if s["d"] >= orta])
    per = {}
    for s in S: p = per.setdefault(s["id"], [0.0, 0]); p[0] += s["dll"]; p[1] += 1
    rnd = random.Random(104); bs = []
    if maclar:
        for _ in range(B):
            sm = [rnd.choice(maclar) for _ in maclar]
            bs.append(sum(per[m][0] for m in sm) / sum(per[m][1] for m in sm))
        bs.sort(); ga = [bs[int(.025 * B)], bs[int(.975 * B) - 1]]
    else:
        ga = [0.0, 0.0]
    dll, dms, dgol, dbr = (ort([s[k] for s in S]) for k in ("dll", "dms", "dgol", "dbr"))
    k1 = n >= MIN_N and len(maclar) >= MIN_M; k2 = ga[1] < 0; k3 = y1 < 0 and y2 < 0; k4 = dbr <= 0 and dgol <= MAX_GOL
    gecti = k1 and k2 and k3 and k4 and uretim != ADAY
    rep = {"madde": "YH-104", "zaman": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "uretim_kappa": uretim, "aday_kappa": ADAY,
           "baslangic": BASLA, "sinama": {"kayit": n, "mac": len(maclar), "gun": len(gunler), "ilk_gun": gunler[0] if gunler else None,
           "son_gun": gunler[-1] if gunler else None, "dLL": round(dll, 5), "GA95": [round(x, 5) for x in ga], "yarilar": [round(y1, 5), round(y2, 5)],
           "dLL_ms": round(dms, 5), "dLL_gol": round(dgol, 5), "dBrier_ms": round(dbr, 5)},
           "kosullar": {"1_n": k1, "2_GA": k2, "3_yarilar": k3, "4_brier_gol": k4}, "gecti": bool(gecti),
           "karar": "kapıdan geçti" if gecti else ("n şartı tutmadı — karar yok" if not k1 else "kapıdan geçmedi — üretim değişmez"),
           "not": "Taban L0 eski skor/zaman modelinden (CG değil); çarpan uygulamada CG tabanına da aynı biçimde uygulanır."}
    if gecti and "--uygula" in argv:
        p = os.path.join(ROOT, "data", "canli_istat.json"); j = json.load(open(p, encoding="utf-8"))
        j.update({"kappa": ADAY, "kabul": True, "kaynak": "YH-104", "tarih": rep["zaman"], "onceki_kappa": uretim,
                  "dogrulama": rep["sinama"], "kanit": "data/canli_istat_yh104.json",
                  "geri_alma": "kabul false (uygulama ve toplayıcı varsayılan κ 0,5'e döner)"})
        json.dump(j, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1); rep["yazildi"] = "data/canli_istat.json"
    json.dump(rep, open(os.path.join(ROOT, "data", "canli_istat_yh104.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(rep, ensure_ascii=False, indent=1))
    return rep


if __name__ == "__main__":
    main(sys.argv[1:])
