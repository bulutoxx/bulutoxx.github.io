"""YH-113 zaman sıralı benzetim: gerçek auto-lab.yml çalışma listesi + gerçek kurtarici.yml tur zamanları üzerinde
A = bugünkü kurallar (zamanlanmış tur + kurtarıcı 30 sa kuralı), B = A + günlük nöbet (yuva + 4 sa) + çift tur koruması.
Yalnız GitHub REST (gh api) çalışma zamanları okunur; çıktı data/gunluk_nobet_lab.json (yalnız türetilmiş sayılar). Ağ yoksa çıkış 2.
Kullanım: python3 lab/gunluk_nobet_lab.py [--bas 2026-11-17] [--bit 2026-12-01]"""
import json, os, statistics, subprocess, sys
from datetime import datetime, timedelta, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gunluk_kilit import GUNLUK, son_yuva

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.environ.get("GH_REPO", "bulutoxx/bulutoxx.github.io")
WF = "auto-lab.yml"
SAAT, DK, ESIK = GUNLUK[WF]
SINIR_30 = 30.0


def Z(s):
    return datetime.strptime(s[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc)


def runs(wf, bas):
    out, sayfa = [], 1
    while True:
        r = subprocess.run(["gh", "api", f"repos/{REPO}/actions/workflows/{wf}/runs?per_page=100&page={sayfa}&created=>={bas}"],
                           capture_output=True, text=True, timeout=120)
        L = json.loads(r.stdout).get("workflow_runs") or []
        out += L
        if len(L) < 100: break
        sayfa += 1
    return out


def benzet(sched, diger, ticks, sure, simdi, nobet):
    """Döner: tam turların (başlangıç, bitiş, kaynak) listesi ve atlanan zamanlanmış tur sayısı."""
    tam = [(t, t + sure, "diger") for t in diger]
    atlanan = 0
    olaylar = sorted([(t, "sched") for t in sched] + [(k, "tick") for k in ticks])
    son_dispatch = None
    for t, tur in olaylar:
        if t > simdi: break
        tam.sort()
        calisan = [r for r in tam if r[0] <= t < r[1]]
        biten = [r for r in tam if r[1] <= t]
        if tur == "sched":
            bas = max([t] + [r[1] for r in calisan])       # concurrency: önceki tur bitene kadar kuyrukta
            y = son_yuva(bas, SAAT, DK)
            if nobet and any(r[0] >= y and r[1] <= bas for r in tam):
                atlanan += 1; continue
            tam.append((bas, bas + sure, "sched")); continue
        # kurtarıcı turu
        if calisan: continue
        if son_dispatch and (t - son_dispatch).total_seconds() < 2 * 3600: continue
        son_bitis = max([r[1] for r in biten], default=None)
        if son_bitis is None or (t - son_bitis).total_seconds() / 3600 > SINIR_30:
            bas = t + timedelta(minutes=1); tam.append((bas, bas + sure, "kural3")); son_dispatch = t; continue
        if nobet:
            y = son_yuva(t, SAAT, DK)
            if t >= y + timedelta(hours=ESIK) and not any(r[0] >= y for r in tam if r[0] <= t):
                bas = t + timedelta(minutes=1); tam.append((bas, bas + sure, "nobet")); son_dispatch = t
    return sorted(tam), atlanan


def main():
    bas = "2026-11-17"; bit = "2026-12-01"
    a = sys.argv[1:]
    if "--bas" in a: bas = a[a.index("--bas") + 1]
    if "--bit" in a: bit = a[a.index("--bit") + 1]
    try:
        al = runs(WF, (datetime.strptime(bas, "%Y-%m-%d") - timedelta(days=2)).strftime("%Y-%m-%d"))
        ku = runs("kurtarici.yml", (datetime.strptime(bas, "%Y-%m-%d") - timedelta(days=2)).strftime("%Y-%m-%d"))
    except Exception as e:
        print("ağ / gh yok:", e); return 2
    simdi = datetime.now(timezone.utc)
    al = [r for r in al if r["status"] == "completed" and r["conclusion"] == "success"]
    sched = sorted(Z(r["run_started_at"]) for r in al if r["event"] == "schedule")
    diger = sorted(Z(r["run_started_at"]) for r in al if r["event"] != "schedule")
    sure = timedelta(seconds=statistics.median((Z(r["updated_at"]) - Z(r["run_started_at"])).total_seconds() for r in al))
    ticks = sorted(Z(r["created_at"]) for r in ku)
    A, atA = benzet(sched, diger, ticks, sure, simdi, False)
    B, atB = benzet(sched, diger, ticks, sure, simdi, True)
    gunler, d = [], datetime.strptime(bas, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    son = datetime.strptime(bit, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    while d <= son:
        y = d.replace(hour=SAAT, minute=DK)
        p_son = y + timedelta(days=1)
        satir = {"yuva": y.strftime("%Y-%m-%d %H:%M")}
        zs = [t for t in sched if y <= t < p_son]
        satir["zamanlanmis_gecikme_sa"] = round((zs[0] - y).total_seconds() / 3600, 2) if zs else None
        for ad, L in (("A", A), ("B", B)):
            ic = [r for r in L if y <= r[0] < p_son]
            ilk = ic[0][0] if ic else None
            gec = ((ilk or min(simdi, p_son)) - y).total_seconds() / 3600
            satir[ad] = {"gecikme_sa": round(gec, 2), "sansurlu": ilk is None, "tam_tur": len(ic),
                         "kaynak": [r[2] for r in ic]}
        gunler.append(satir); d += timedelta(days=1)
    yari = len(gunler) // 2 + len(gunler) % 2
    ort = lambda L, k: round(statistics.mean(g[k]["gecikme_sa"] for g in L), 3)
    h1, h2 = gunler[:yari], gunler[yari:]
    zamaninda = [g for g in gunler if g["zamanlanmis_gecikme_sa"] is not None and g["zamanlanmis_gecikme_sa"] <= ESIK]
    k1 = ort(h1, "B") < ort(h1, "A") and ort(h2, "B") < ort(h2, "A")
    k2 = all(g["B"]["tam_tur"] <= 1 for g in gunler)
    k3 = all(g["A"]["tam_tur"] == g["B"]["tam_tur"] and g["A"]["gecikme_sa"] == g["B"]["gecikme_sa"] for g in zamaninda)
    out = {"v": 1, "madde": "YH-113", "zaman": simdi.strftime("%Y-%m-%dT%H:%MZ"), "is_akisi": WF,
           "yuva_utc": f"{SAAT:02d}:{DK:02d}", "esik_sa": ESIK, "tur_suresi_dk": round(sure.total_seconds() / 60, 1),
           "kurtarici_tur": len(ticks), "zamanlanmis_tur": len(sched), "diger_tur": len(diger),
           "ozet": {"tum": {"A": ort(gunler, "A"), "B": ort(gunler, "B")},
                    "yari1": {"gun": [h1[0]["yuva"][:10], h1[-1]["yuva"][:10]], "A": ort(h1, "A"), "B": ort(h1, "B")},
                    "yari2": {"gun": [h2[0]["yuva"][:10], h2[-1]["yuva"][:10]], "A": ort(h2, "A"), "B": ort(h2, "B")},
                    "A_cift_tur_gun": sum(g["A"]["tam_tur"] > 1 for g in gunler),
                    "B_cift_tur_gun": sum(g["B"]["tam_tur"] > 1 for g in gunler),
                    "B_atlanan_zamanlanmis": atB, "zamaninda_gun": len(zamaninda)},
           "kapi": {"1_ortalama_gecikme_iki_yarida_B<A": k1, "2_B_gunde_en_cok_1_tam_tur": k2, "3_zamaninda_gunlerde_B=A": k3},
           "gunler": gunler,
           "aciklama": "YH-113 benzetimi (lab/gunluk_nobet_lab.py): gerçek zamanlanmış auto-lab başlangıçları ve gerçek kurtarıcı tur "
                       "zamanları; gecikme = yuvadan sonraki ilk tam laboratuvar turunun başlangıcı − yuva (tur yoksa şimdiye kadar, "
                       "sansurlu). Yalnız ölçüm."}
    json.dump(out, open(os.path.join(ROOT, "data", "gunluk_nobet_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({k: out[k] for k in ("ozet", "kapi", "tur_suresi_dk", "kurtarici_tur")}, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
