#!/usr/bin/env python3
"""📈 Başarı eğilimi (yalnız ölçüm, üretimi değiştirmez).

Kilitli kayıtlardan haftalık ve 30 günlük başarı karnesi çıkarır; otonom döngü "başarı oranı zamanla yükseliyor mu?"
sorusunu buradan okur ve boşta modunda en çok gerileyen alanı önceliklendirir.

Kaynaklar (depoda, türetilmiş):
  data/predlog.json    futbol lig maçları, kilitli açılış tahmini. Gösterilen 1X2 = ps (oranlı maç) yoksa p.
                       Sonuç = r [ev, dep] (yoksa maç bitmemiş). Kimlik başına tek kayıt (scripts/predlog_tekil.py).
  data/bk_predlog.json basket, kilitli skor tahmini ph / pa; sonuç r [ev, dep]. Kazanan isabeti = sign(ph − pa),
                       skor farkı ortalama mutlak hatası (MAE).

Çıktı: data/basari_trend.json
  haftalar[]  : hafta (pazartesi), futbol {n, isabet, ll, brier}, basket {n, isabet, mae}
  son30 / onceki30 : aynı metrikler; fark = son30 − onceki30 (futbol ll / brier ve basket mae için negatif = iyi)
  futbol piyasa_fark_ll: aynı maçlarda LL(gösterilen) − LL(piyasa, mp); lig karışımı / zorluk değişiminden etkilenmeyen beceri ölçüsü
  yon         : "iyilesiyor" | "geriliyor" | "durağan" alan başına (fark, gürültü eşiğine göre)
Kullanım: python3 lab/basari_izle.py [--kuru]
"""
import json
import math
import os
import sys
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from predlog_tekil import tekillestir  # noqa: E402

EPS = 1e-9
HAFTA = 12


def oku(ad):
    try:
        with open(os.path.join(DATA, ad), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []


def gun(s):
    try:
        return date.fromisoformat(str(s)[:10])
    except Exception:
        return None


def futbol_satirlari():
    log, _ = tekillestir(oku("predlog.json") or [])
    out = []
    for e in log:
        r, d = e.get("r"), gun(e.get("d"))
        q = e.get("ps") or e.get("p")
        if not d or not isinstance(r, list) or len(r) != 2 or not q or len(q) != 3:
            continue
        try:
            y = 0 if r[0] > r[1] else 1 if r[0] == r[1] else 2
            s = sum(q)
            q = [x / s for x in q]
        except Exception:
            continue
        m = e.get("mp")
        try:
            m = [x / sum(m) for x in m] if m and len(m) == 3 else None
        except Exception:
            m = None
        out.append((d, q, y, e.get("lg"), m))
    return out


def basket_satirlari():
    out, gor = [], set()
    for e in oku("bk_predlog.json") or []:
        r, d = e.get("r"), gun(e.get("d"))
        if not d or not isinstance(r, list) or len(r) != 2 or e.get("id") in gor:
            continue
        try:
            fark_t = float(e["ph"]) - float(e["pa"])
            fark_g = float(r[0]) - float(r[1])
        except Exception:
            continue
        if fark_g == 0:
            continue
        gor.add(e.get("id"))
        out.append((d, fark_t, fark_g))
    return out


def fb_metrik(rows):
    if not rows:
        return {"n": 0}
    n = len(rows)
    isa = sum(1 for _, q, y, *_ in rows if max(range(3), key=lambda k: q[k]) == y) / n
    ll = sum(-math.log(max(q[y], EPS)) for _, q, y, *_ in rows) / n
    br = sum(sum((q[k] - (k == y)) ** 2 for k in range(3)) for _, q, y, *_ in rows) / n
    pm = [(q, y, m) for _, q, y, _, m in rows if m]
    out = {"n": n, "isabet": round(isa, 4), "ll": round(ll, 4), "brier": round(br, 4)}
    if pm:
        # Zorluktan bağımsız beceri: aynı maçlarda piyasaya göre log-kayıp farkı (negatif = piyasadan iyi).
        out["n_piyasa"] = len(pm)
        out["piyasa_fark_ll"] = round(sum(-math.log(max(q[y], EPS)) + math.log(max(m[y], EPS)) for q, y, m in pm) / len(pm), 4)
    return out


def bk_metrik(rows):
    if not rows:
        return {"n": 0}
    n = len(rows)
    isa = sum(1 for _, t, g in rows if (t > 0) == (g > 0)) / n
    mae = sum(abs(t - g) for _, t, g in rows) / n
    return {"n": n, "isabet": round(isa, 4), "mae": round(mae, 2)}


def yon(fark, esik, kucuk_iyi):
    if fark is None:
        return "veri yok"
    if abs(fark) < esik:
        return "durağan"
    iyi = fark < 0 if kucuk_iyi else fark > 0
    return "iyilesiyor" if iyi else "geriliyor"


def main():
    kuru = "--kuru" in sys.argv
    bugun = datetime.now(timezone.utc).date()
    fb, bk = futbol_satirlari(), basket_satirlari()

    haftalar = []
    bas = bugun - timedelta(days=bugun.weekday())
    for i in range(HAFTA - 1, -1, -1):
        h0 = bas - timedelta(weeks=i)
        h1 = h0 + timedelta(days=7)
        haftalar.append({
            "hafta": h0.isoformat(),
            "futbol": fb_metrik([x for x in fb if h0 <= x[0] < h1]),
            "basket": bk_metrik([x for x in bk if h0 <= x[0] < h1]),
        })

    s0, s1 = bugun - timedelta(days=30), bugun - timedelta(days=60)
    son30 = {"futbol": fb_metrik([x for x in fb if s0 < x[0] <= bugun]),
             "basket": bk_metrik([x for x in bk if s0 < x[0] <= bugun])}
    onc30 = {"futbol": fb_metrik([x for x in fb if s1 < x[0] <= s0]),
             "basket": bk_metrik([x for x in bk if s1 < x[0] <= s0])}

    def fk(alan, m):
        a, b = son30[alan].get(m), onc30[alan].get(m)
        return None if a is None or b is None else round(a - b, 4)

    fark = {
        "futbol": {m: fk("futbol", m) for m in ("isabet", "ll", "brier", "piyasa_fark_ll")},
        "basket": {m: fk("basket", m) for m in ("isabet", "mae")},
    }
    # Gürültü eşikleri: ≈ 1 standart hata düzeyinde kaba sınırlar (karar değil, yalnız işaret).
    yonler = {
        "futbol_isabet": yon(fark["futbol"]["isabet"], 0.01, False),
        "futbol_ll": yon(fark["futbol"]["ll"], 0.01, True),
        "futbol_piyasaya_gore": yon(fark["futbol"]["piyasa_fark_ll"], 0.005, True),
        "basket_isabet": yon(fark["basket"]["isabet"], 0.01, False),
        "basket_mae": yon(fark["basket"]["mae"], 0.3, True),
    }
    cikti = {
        "v": 1,
        "guncelleme": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "aciklama": "Kilitli kayıtlardan başarı eğilimi (yalnız ölçüm). Futbol: gösterilen 1X2 açılış (ps, yoksa p); basket: kazanan ve skor farkı.",
        "son30": son30,
        "onceki30": onc30,
        "fark": fark,
        "yon": yonler,
        "haftalar": haftalar,
    }
    if kuru:
        print(json.dumps({k: cikti[k] for k in ("son30", "onceki30", "fark", "yon")}, ensure_ascii=False, indent=1))
        return
    with open(os.path.join(DATA, "basari_trend.json"), "w", encoding="utf-8") as f:
        json.dump(cikti, f, ensure_ascii=False, separators=(",", ":"))
    print(f"basari_trend: futbol son30 {son30['futbol']} · basket son30 {son30['basket']} · yön {yonler}")


if __name__ == "__main__":
    main()
