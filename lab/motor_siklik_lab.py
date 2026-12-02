#!/usr/bin/env python3
"""YH-115 · Futbol motoru (update.yml) sıklığı — kurtarıcı eşiği benzetimi.

Gerçek GitHub çalışma listesinden (yalnız REST meta verisi: olay, başlangıç, bitiş, sonuç)
A = bugünkü kural (eşik 2,5 sa, elle tetik koruması 2 sa) ile
B = aday (eşik 1,25 sa, koruma min(2, eşik)) karşılaştırılır.
Zamanlayıcı / push turları dışsal; workflow_dispatch turları kurala göre yeniden üretilir.

Kullanım: python3 lab/motor_siklik_lab.py [--bas 2026-11-25] [--bit 2026-12-02] [--cikti data/motor_siklik_lab.json]
"""
import argparse, json, statistics, subprocess
from datetime import datetime, timedelta, timezone

REPO = "bulutoxx/bulutoxx.github.io"


def zt(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def runs(wf, bas, bit):
    out, sayfa = [], 1
    while True:
        q = (f"repos/{REPO}/actions/workflows/{wf}/runs?per_page=100&page={sayfa}"
             f"&created={(bas - timedelta(hours=12)).strftime('%Y-%m-%dT%H:%M:%SZ')}..{bit.strftime('%Y-%m-%dT%H:%M:%SZ')}")
        js = json.loads(subprocess.check_output(["gh", "api", q]))
        w = js.get("workflow_runs", [])
        for r in w:
            if r.get("run_started_at") and r.get("status") == "completed":
                out.append({"olay": r["event"], "bas": zt(r["run_started_at"]), "bit": zt(r["updated_at"]),
                            "ok": r["conclusion"] == "success"})
        if len(w) < 100:
            break
        sayfa += 1
    return sorted(out, key=lambda r: r["bas"])


def benzet(upd, kur_zaman, esik, koruma, sure, bas, bit):
    """Kurala göre motor turlarını üretir; dönen liste: {bas, bit, ok, olay, uretilen}."""
    dis = [dict(r, uretilen=False) for r in upd if r["olay"] != "workflow_dispatch"]
    olaylar = sorted([("dis", r["bas"], r) for r in dis] + [("kur", t, None) for t in kur_zaman], key=lambda x: x[1])
    turlar = []      # gerçekleşen (simüle) turlar
    mesgul = None    # eşzamanlılık grubu: son turun bitişi

    def ekle(t0, r):
        nonlocal mesgul
        d = r["bit"] - r["bas"]
        b0 = max(t0, mesgul) if mesgul and mesgul > t0 else t0
        y = dict(r, bas=b0, bit=b0 + d)
        turlar.append(y); mesgul = y["bit"]
        return y

    for tur, t, r in olaylar:
        if tur == "dis":
            ekle(t, r); continue
        # kurtarıcı değerlendirmesi (t anında görünen durum)
        bitmis = [x for x in turlar if x["bit"] <= t and x["ok"]]
        calisan = [x for x in turlar if x["bas"] <= t < x["bit"]] or ([1] if mesgul and mesgul > t else [])
        yas = (t - max(x["bit"] for x in bitmis)).total_seconds() / 3600 if bitmis else 99
        son_elle = [x for x in turlar if x["uretilen"] and 0 <= (t - x["olusma"]).total_seconds() < koruma * 3600]
        if yas > esik and not calisan and not son_elle:
            y = ekle(t + timedelta(minutes=1), {"olay": "workflow_dispatch", "bas": t, "bit": t + sure, "ok": True,
                                               "uretilen": True})
            y["olusma"] = t
    return [x for x in turlar if bas <= x["bas"] < bit]


def ort_yas(turlar, onceki_bit, bas, bit, adim=60):
    """Zaman ağırlıklı ortalama yaş (sa), dakika adımlı."""
    bitler = sorted([x["bit"] for x in turlar if x["ok"]] + ([onceki_bit] if onceki_bit else []))
    t, top, n, j, son = bas, 0.0, 0, 0, None
    while t < bit:
        while j < len(bitler) and bitler[j] <= t:
            son = bitler[j]; j += 1
        if son:
            top += (t - son).total_seconds() / 3600; n += 1
        t += timedelta(seconds=adim)
    return round(top / max(n, 1), 3)


def cakisma(turlar):
    s = sorted(turlar, key=lambda x: x["bas"])
    return sum(1 for a, b in zip(s, s[1:]) if b["bas"] < a["bit"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bas", default="2026-11-25"); ap.add_argument("--bit", default="2026-12-02")
    ap.add_argument("--cikti", default="data/motor_siklik_lab.json")
    a = ap.parse_args()
    bas = datetime.fromisoformat(a.bas).replace(tzinfo=timezone.utc)
    bit = datetime.fromisoformat(a.bit).replace(tzinfo=timezone.utc)
    orta = bas + (bit - bas) / 2
    upd = runs("update.yml", bas, bit)
    kur = [r["bas"] + timedelta(seconds=30) for r in runs("kurtarici.yml", bas, bit) if bas <= r["bas"] < bit]
    sure = timedelta(seconds=statistics.median((r["bit"] - r["bas"]).total_seconds() for r in upd if r["ok"]))
    onceki = [r for r in upd if r["bas"] < bas]
    upd_p = [r for r in upd if r["bas"] >= bas]
    onceki_bit = max((r["bit"] for r in onceki if r["ok"]), default=None)
    gercek = [r for r in upd_p if r["bas"] < bit]
    sonuc = {"pencere": [a.bas, a.bit], "kurtarici_tur": len(kur), "sure_medyan_dk": round(sure.total_seconds() / 60, 2),
             "gercek": {"tur": len(gercek), "dispatch": sum(r["olay"] == "workflow_dispatch" for r in gercek),
                        "schedule": sum(r["olay"] == "schedule" for r in gercek), "push": sum(r["olay"] == "push" for r in gercek)}}
    for ad, esik, kor in (("A", 2.5, 2.0), ("B", 1.25, min(2.0, 1.25))):
        t = benzet(onceki + upd_p, kur, esik, kor, sure, bas, bit)
        gun = (bit - bas).total_seconds() / 86400
        gunluk = {}
        for x in t:
            gunluk[x["bas"].date().isoformat()] = gunluk.get(x["bas"].date().isoformat(), 0) + 1
        sonuc[ad] = {"esik": esik, "koruma": kor, "tur": len(t), "uretilen": sum(x["uretilen"] for x in t),
                     "gunde": round(len(t) / gun, 2), "gunluk_max": max(gunluk.values()), "cakisma": cakisma(t),
                     "ort_yas": ort_yas(t, onceki_bit, bas, bit),
                     "yari1": ort_yas([x for x in t if x["bas"] < orta], onceki_bit, bas, orta),
                     "yari2": ort_yas(t, onceki_bit, orta, bit)}
    sonuc["gercek"]["ort_yas"] = ort_yas(gercek, onceki_bit, bas, bit)
    A, B, G = sonuc["A"], sonuc["B"], sonuc["gercek"]
    k1 = abs(A["uretilen"] - G["dispatch"]) <= 0.25 * G["dispatch"]
    k2 = B["yari1"] <= 0.75 * A["yari1"] and B["yari2"] <= 0.75 * A["yari2"]
    k3 = B["gunluk_max"] <= 24 and B["cakisma"] == 0
    sonuc["kapi"] = {"1_dogrulama": k1, "2_yas_iki_yari": k2, "3_tur_ve_cakisma": k3,
                     "dusus": round(1 - B["ort_yas"] / A["ort_yas"], 3)}
    sonuc["aciklama"] = "YH-115 benzetimi (yalnız GitHub çalışma meta verisi). Ölçüler 4 ve 5 ayrıca: lab/kurtarici_esik_test.py ve yayın sonrası ilk kurtarıcı turu."
    json.dump(sonuc, open(a.cikti, "w"), ensure_ascii=False, indent=1)
    print(json.dumps(sonuc, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
