#!/usr/bin/env python3
"""📈 Başarı eğilimi (yalnız ölçüm, üretimi değiştirmez).

Kilitli kayıtlardan haftalık ve 30 günlük başarı karnesi çıkarır; otonom döngü "başarı oranı zamanla yükseliyor mu?"
sorusunu buradan okur ve boşta modunda en çok gerileyen alanı önceliklendirir.

Kaynaklar (depoda, türetilmiş):
  data/predlog.json    futbol lig maçları, kilitli açılış tahmini. Gösterilen 1X2 = ps (oranlı maç) yoksa p.
                       Sonuç = r [ev, dep] (yoksa maç bitmemiş). Kimlik başına tek kayıt (scripts/predlog_tekil.py).
  data/bk_predlog.json basket, kilitli skor tahmini ph / pa; sonuç r [ev, dep]. Kazanan isabeti = sign(ph − pa),
                       skor farkı ortalama mutlak hatası (MAE). YH-145: basket.gosterilen alt anahtarı istemcinin
                       gösterdiği farkla (cp varsa cp.ph − cp.pa) aynı metrikleri verir. YH-148: cp yoksa oranlı
                       maçta istemci harmanı (1 − w)·kilitli + w·(−spread), w = data/bk_market_w.json (gün başına market.w).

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
    out, gor, wt = [], set(), w_tablosu()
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
        out.append((d, fark_t, fark_g, e.get("lg"), bk_cizgi(e), bk_gosterilen(e, fark_t, w_gun(wt, d))))
    return out


def w_tablosu():
    """YH-148: data/bk_market_w.json gün → istemci oran harmanı ağırlığı (market.w); sıralı [(gün, w)]."""
    d = oku("bk_market_w.json")
    g = d.get("gunler") if isinstance(d, dict) else None
    out = []
    for k, v in (g or {}).items():
        d = gun(k)
        try:
            w = float(v)
        except Exception:
            continue
        if d and 0 <= w <= 1:
            out.append((d, w))
    return sorted(out)


def w_gun(wt, d):
    """Gün ≤ d olan en son w; yoksa None (harman uygulanmaz → kilitli)."""
    w = None
    for g, v in wt or []:
        if g <= d:
            w = v
        else:
            break
    return w


def bk_oran(e):
    """İstemci bkPredict'in f.odds koşulu: spread sayısal ve ou > 0. Kayıtta pz.espn (son görülen), yoksa odds."""
    for od in (((e.get("pz") or {}).get("espn")) if isinstance(e.get("pz"), dict) else None, e.get("odds")):
        if not isinstance(od, dict):
            continue
        try:
            sp, ou = od.get("spread"), od.get("ou")
            if sp is not None and ou and float(ou) > 0:
                return float(sp)
        except Exception:
            continue
    return None


def bk_dosya_w_ekle():
    """YH-148: bugünün data/basket.json market.w değerini data/bk_market_w.json'a yazar (yalnız ölçüm)."""
    b = oku("basket.json")
    if not isinstance(b, dict):
        return
    w = (b.get("market") or {}).get("w")
    w = 0.5 if w is None else w
    yol = os.path.join(DATA, "bk_market_w.json")
    d = oku("bk_market_w.json")
    if not isinstance(d, dict):
        d = {"v": 1, "gunler": {}}
    d.setdefault("gunler", {})[datetime.now(timezone.utc).date().isoformat()] = w
    with open(yol, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=0)


def bk_gosterilen(e, fark_t, w=None):
    """YH-145: istemcinin gösterdiği fark (js/core.js bkPredict): piyasa çapası cp varsa cp.ph − cp.pa (bayrak True).
    YH-148: cp yoksa ve oran (spread + ou) ile o günün market.w'si varsa (1 − w)·kilitli + w·(−spread) (bayrak "oran");
    yoksa kilitli (bayrak False)."""
    cp = e.get("cp")
    if isinstance(cp, dict):
        try:
            return float(cp["ph"]) - float(cp["pa"]), True
        except Exception:
            pass
    if w is not None:
        sp = bk_oran(e)
        if sp is not None:
            return (1 - w) * fark_t + w * (-sp), "oran"
    return fark_t, False


def gosterilen_satirlari(rows):
    """Basket satırlarını gösterilen farkla yeniden yazar (bk_metrik / std_isabet aynen kullanılır)."""
    out = []
    for x in rows:
        g = x[5] if len(x) > 5 else (x[1], False)
        out.append((x[0], g[0], x[2], x[3], x[4], g))
    return out


def bk_cizgi(e):
    """Kayıttaki ESPN çizgisinden ev tarafı beklenen fark (−spread); yoksa None. pz0 (ilk görülen) öncelikli."""
    for k in ("pz0", "pz"):
        try:
            sp = (e.get(k) or {}).get("espn", {}).get("spread")
            if sp is not None:
                return -float(sp)
        except Exception:
            pass
    return None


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
        # YH-144: aynı maçlarda gösterilen en olası − piyasa favorisi isabeti (pozitif = piyasadan iyi).
        am = lambda v: max(range(3), key=lambda k: v[k])
        out["isabet_piyasa_fark"] = round(sum((am(q) == y) - (am(m) == y) for q, y, m in pm) / len(pm), 4)
    return out


def bk_metrik(rows):
    if not rows:
        return {"n": 0}
    n = len(rows)
    isa = sum(1 for _, t, g, *_ in rows if (t > 0) == (g > 0)) / n
    mae = sum(abs(t - g) for _, t, g, *_ in rows) / n
    out = {"n": n, "isabet": round(isa, 4), "mae": round(mae, 2)}
    # YH-144: piyasa çizgisine göre beceri (lig karışımından etkilenmez). Negatif MAE farkı / pozitif isabet farkı = çizgiden iyi.
    pm = [(x[1], x[2], x[4]) for x in rows if x[4] is not None]
    if pm:
        out["n_piyasa"] = len(pm)
        out["mae_piyasa_fark"] = round(sum(abs(t - g) - abs(c - g) for t, g, c in pm) / len(pm), 3)
        pf = [(t, g, c) for t, g, c in pm if c != 0]
        if pf:
            out["isabet_piyasa_fark"] = round(sum(((t > 0) == (g > 0)) - ((c > 0) == (g > 0)) for t, g, c in pf) / len(pf), 4)
    return out


def fb_dogru(x):
    _, q, y, *_ = x
    return max(range(3), key=lambda k: q[k]) == y


def bk_dogru(x):
    _, t, g, *_ = x
    return (t > 0) == (g > 0)


def std_isabet(son, onc, lig, dogru, nmin=5):
    """YH-144: doğrudan standardizasyon. İki pencerede de ≥ nmin kaydı olan ligler; ağırlık iki pencerenin toplam payı.
    Döner: (std_son, std_onc, kapsam_son, kapsam_onc) ya da None."""
    from collections import defaultdict
    a, b = defaultdict(list), defaultdict(list)
    for x in son:
        a[lig(x)].append(dogru(x))
    for x in onc:
        b[lig(x)].append(dogru(x))
    ortak = [l for l in a if len(a[l]) >= nmin and len(b.get(l, [])) >= nmin]
    if not ortak or not son or not onc:
        return None
    w = {l: len(a[l]) + len(b[l]) for l in ortak}
    tw = sum(w.values())
    ss = sum(w[l] / tw * (sum(a[l]) / len(a[l])) for l in ortak)
    so = sum(w[l] / tw * (sum(b[l]) / len(b[l])) for l in ortak)
    ks = sum(len(a[l]) for l in ortak) / len(son)
    ko = sum(len(b[l]) for l in ortak) / len(onc)
    return ss, so, ks, ko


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

    # YH-144: lig karışımından arınmış (doğrudan standardize) isabet; iki pencere aynı lig ağırlığıyla.
    pencere = {
        "futbol": ([x for x in fb if s0 < x[0] <= bugun], [x for x in fb if s1 < x[0] <= s0], lambda x: x[3], fb_dogru),
        "basket": ([x for x in bk if s0 < x[0] <= bugun], [x for x in bk if s1 < x[0] <= s0], lambda x: x[3], bk_dogru),
    }
    for alan, (ps, po, lg, dg) in pencere.items():
        r = std_isabet(ps, po, lg, dg)
        if r:
            son30[alan]["isabet_std"], onc30[alan]["isabet_std"] = round(r[0], 4), round(r[1], 4)
            son30[alan]["kapsam_std"], onc30[alan]["kapsam_std"] = round(r[2], 3), round(r[3], 3)

    def fk(alan, m):
        a, b = son30[alan].get(m), onc30[alan].get(m)
        return None if a is None or b is None else round(a - b, 4)

    fark = {
        "futbol": {m: fk("futbol", m) for m in ("isabet", "ll", "brier", "piyasa_fark_ll")},
        "basket": {m: fk("basket", m) for m in ("isabet", "mae")},
    }
    # YH-144 ek farklar (mevcut alanlara dokunmadan, ayrı anahtarlar).
    for alan, ms in (("futbol", ("isabet_std", "isabet_piyasa_fark")), ("basket", ("isabet_std", "mae_piyasa_fark", "isabet_piyasa_fark"))):
        for m in ms:
            v = fk(alan, m)
            if v is not None:
                fark[alan][m] = v
    # Gürültü eşikleri: ≈ 1 standart hata düzeyinde kaba sınırlar (karar değil, yalnız işaret).
    yonler = {
        "futbol_isabet": yon(fark["futbol"]["isabet"], 0.01, False),
        "futbol_ll": yon(fark["futbol"]["ll"], 0.01, True),
        "futbol_piyasaya_gore": yon(fark["futbol"]["piyasa_fark_ll"], 0.005, True),
        "basket_isabet": yon(fark["basket"]["isabet"], 0.01, False),
        "basket_mae": yon(fark["basket"]["mae"], 0.3, True),
    }
    # YH-144: karışımdan arınmış yönler (boşta modu önceliği bunlardan okunur; ham yönler bilgi).
    ek_yon = {
        "futbol_isabet_std": (fark["futbol"].get("isabet_std"), 0.01, False),
        "futbol_isabet_piyasaya_gore": (fark["futbol"].get("isabet_piyasa_fark"), 0.01, False),
        "basket_isabet_std": (fark["basket"].get("isabet_std"), 0.01, False),
        "basket_mae_piyasaya_gore": (fark["basket"].get("mae_piyasa_fark"), 0.3, True),
        "basket_isabet_piyasaya_gore": (fark["basket"].get("isabet_piyasa_fark"), 0.01, False),
    }
    for k, (f, e, kucuk) in ek_yon.items():
        if f is not None:
            yonler[k] = yon(f, e, kucuk)

    # YH-145: gösterilen basket karnesi (cp varsa çapalı fark) — mevcut alanlara dokunmadan ayrı alt anahtar.
    gs, go = gosterilen_satirlari(pencere["basket"][0]), gosterilen_satirlari(pencere["basket"][1])
    for hedef, rows in ((son30, gs), (onc30, go)):
        m = bk_metrik(rows)
        m["n_cp"] = sum(1 for x in rows if x[5][1] is True)
        m["n_oran"] = sum(1 for x in rows if x[5][1] == "oran")
        hedef["basket"]["gosterilen"] = m
    r = std_isabet(gs, go, lambda x: x[3], bk_dogru)
    if r:
        son30["basket"]["gosterilen"]["isabet_std"], onc30["basket"]["gosterilen"]["isabet_std"] = round(r[0], 4), round(r[1], 4)
    fg = {}
    for m in ("isabet", "mae", "isabet_std", "mae_piyasa_fark", "isabet_piyasa_fark"):
        a, b_ = son30["basket"]["gosterilen"].get(m), onc30["basket"]["gosterilen"].get(m)
        if a is not None and b_ is not None:
            fg[m] = round(a - b_, 4)
    fark["basket_gosterilen"] = fg
    for k, (m, e, kucuk) in {"basket_gosterilen_isabet_std": ("isabet_std", 0.01, False),
                              "basket_gosterilen_mae_piyasaya_gore": ("mae_piyasa_fark", 0.3, True),
                              "basket_gosterilen_isabet_piyasaya_gore": ("isabet_piyasa_fark", 0.01, False)}.items():
        if fg.get(m) is not None:
            yonler[k] = yon(fg[m], e, kucuk)
    cikti = {
        "v": 1,
        "guncelleme": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "aciklama": "Kilitli kayıtlardan başarı eğilimi (yalnız ölçüm). Futbol: gösterilen 1X2 açılış (ps, yoksa p); basket: kazanan ve skor farkı. YH-144: isabet_std = iki pencerede aynı lig ağırlıklı (karışımdan arınmış) isabet; *_piyasa_fark = aynı maçlarda piyasaya (futbol oranı, basket ESPN çizgisi) göre beceri. Boşta modu önceliği bu alanlardan okunur. YH-145: basket.gosterilen = istemcinin gösterdiği fark (piyasa çapası cp varsa çapalı, yoksa kilitli; YH-148: cp yoksa oranlı maçta o günün market.w harmanı, data/bk_market_w.json) — ürün başarısı; ana basket alanları kilitli model becerisi.",
        "son30": son30,
        "onceki30": onc30,
        "fark": fark,
        "yon": yonler,
        "haftalar": haftalar,
    }
    if kuru:
        print(json.dumps({k: cikti[k] for k in ("son30", "onceki30", "fark", "yon")}, ensure_ascii=False, indent=1))
        return
    bk_dosya_w_ekle()
    with open(os.path.join(DATA, "basari_trend.json"), "w", encoding="utf-8") as f:
        json.dump(cikti, f, ensure_ascii=False, separators=(",", ":"))
    print(f"basari_trend: futbol son30 {son30['futbol']} · basket son30 {son30['basket']} · yön {yonler}")


if __name__ == "__main__":
    main()
