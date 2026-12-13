#!/usr/bin/env python3
"""YH-144 / YH-145 birim denetimi: lig karışımından arınmış isabet ve piyasaya göre beceri (yapay veri)."""
import os
import sys
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import basari_izle as b  # noqa: E402

D = date(2026, 12, 1)
hata = []


def bk_satir(lg, dogru, cizgi=None):
    # tahmin fark +5; dogru ise gerçek +3, değilse −3
    return (D, 5.0, 3.0 if dogru else -3.0, lg, cizgi)


def fb_satir(lg, dogru, m=None):
    q = [0.6, 0.25, 0.15]
    return (D, q, 0 if dogru else 2, lg, m)


# (1) Lig başına isabet iki pencerede aynı (A %90, B %50), karışım farklı → ham fark ≠ 0, std fark = 0.
son = [bk_satir("A", i < 9) for i in range(10)] + [bk_satir("B", i < 50) for i in range(100)]
onc = [bk_satir("A", i < 90) for i in range(100)] + [bk_satir("B", i < 5) for i in range(10)]
ham = b.bk_metrik(son)["isabet"] - b.bk_metrik(onc)["isabet"]
r = b.std_isabet(son, onc, lambda x: x[3], b.bk_dogru)
if abs(ham) < 0.1:
    hata.append(f"basket ham fark beklenenden küçük: {ham}")
if r is None or abs(r[0] - r[1]) > 1e-9:
    hata.append(f"basket std fark 0 değil: {r}")

son = [fb_satir("x", i < 6) for i in range(10)] + [fb_satir("y", i < 30) for i in range(100)]
onc = [fb_satir("x", i < 60) for i in range(100)] + [fb_satir("y", i < 3) for i in range(10)]
ham = b.fb_metrik(son)["isabet"] - b.fb_metrik(onc)["isabet"]
r = b.std_isabet(son, onc, lambda x: x[3], b.fb_dogru)
if abs(ham) < 0.1 or r is None or abs(r[0] - r[1]) > 1e-9:
    hata.append(f"futbol std: ham {ham}, std {r}")

# (2) Gösterilen = piyasa → piyasa farkları 0.
m = b.fb_metrik([fb_satir("x", i % 2 == 0, m=[0.6, 0.25, 0.15]) for i in range(20)])
if m.get("piyasa_fark_ll") != 0 or m.get("isabet_piyasa_fark") != 0:
    hata.append(f"futbol piyasa farkı 0 değil: {m}")
m = b.bk_metrik([bk_satir("A", i % 3 == 0, cizgi=5.0) for i in range(30)])
if m.get("mae_piyasa_fark") != 0 or m.get("isabet_piyasa_fark") != 0:
    hata.append(f"basket piyasa farkı 0 değil: {m}")

# (3) Çizgi yoksa basket piyasa alanı yazılmaz.
m = b.bk_metrik([bk_satir("A", True) for _ in range(5)])
if any(k in m for k in ("n_piyasa", "mae_piyasa_fark", "isabet_piyasa_fark")):
    hata.append(f"çizgisiz kayıtta piyasa alanı var: {m}")

# (4) Çizgi okuma: pz0 öncelikli, spread işareti ters.
if b.bk_cizgi({"pz0": {"espn": {"spread": -4.5}}, "pz": {"espn": {"spread": -9}}}) != 4.5:
    hata.append("bk_cizgi pz0 / işaret")
if b.bk_cizgi({"pz": {"espn": {"ou": 150}}}) is not None:
    hata.append("bk_cizgi spread yokken None değil")

# (5) YH-145: gösterilen fark — cp'siz kayıtta kilitli ile birebir; cp'li kayıtta cp.ph − cp.pa; bozuk cp → kilitli.
kayit = lambda **k: dict({"ph": 80, "pa": 70}, **k)
if b.bk_gosterilen(kayit(), 10.0) != (10.0, False):
    hata.append("cp'siz kayıt kilitli değil")
if b.bk_gosterilen(kayit(cp={"ph": 75.5, "pa": 77}), 10.0) != (-1.5, True):
    hata.append("cp'li kayıt cp farkı değil")
for bozuk in ({"ph": None, "pa": 70}, {"ph": "x", "pa": 1}, {"p": 0.6}, "cp", None):
    if b.bk_gosterilen(kayit(cp=bozuk), 10.0) != (10.0, False):
        hata.append(f"bozuk cp kilitliye düşmedi: {bozuk!r}")
rows = [(D, 5.0, 3.0 if i % 3 else -3.0, "A", 4.0 if i % 2 else None, (5.0, False)) for i in range(30)]
if b.bk_metrik(b.gosterilen_satirlari(rows)) != b.bk_metrik(rows):
    hata.append("cp'siz satırlarda gösterilen metrik kilitli ile birebir değil")
rows_cp = [(D, 5.0, 3.0, "A", None, (-2.0, True))]
g = b.gosterilen_satirlari(rows_cp)[0]
if g[1] != -2.0 or b.bk_metrik([g])["isabet"] != 0.0:
    hata.append(f"cp'li satır gösterilen farkla ölçülmedi: {g}")

# (6) YH-148: istemci oran harmanı (cp yoksa, spread + ou > 0 ve o günün w'si varsa).
from datetime import date as _d
oran = {"pz": {"espn": {"spread": -6.0, "ou": 150.0}}}
if b.bk_gosterilen(kayit(**oran), 10.0, 1.0) != (6.0, "oran"):
    hata.append("w = 1 oranlı kayıt −spread değil")
if b.bk_gosterilen(kayit(**oran), 10.0, 0.5) != (8.0, "oran"):
    hata.append("w = 0,5 harmanı yarı yarıya değil")
if b.bk_gosterilen(kayit(cp={"ph": 75.5, "pa": 77}, **oran), 10.0, 1.0) != (-1.5, True):
    hata.append("cp oran harmanından öncelikli değil")
for k in ({"pz": {"espn": {"spread": -6.0}}}, {"pz": {"espn": {"spread": -6.0, "ou": 0}}}, {"pz": {"espn": {"spread": None, "ou": 150}}}, {}):
    if b.bk_gosterilen(kayit(**k), 10.0, 1.0) != (10.0, False):
        hata.append(f"eksik oran kilitliye düşmedi: {k!r}")
if b.bk_gosterilen(kayit(**oran), 10.0, None) != (10.0, False):
    hata.append("w yokken kilitliye düşmedi")
if b.bk_gosterilen(kayit(odds={"spread": 3.0, "ou": 140}), 10.0, 1.0) != (-3.0, "oran"):
    hata.append("pz yokken odds kullanılmadı")
wt = [(_d(2026, 11, 1), 0.5), (_d(2026, 12, 9), 1.0)]
if b.w_gun(wt, _d(2026, 10, 31)) is not None or b.w_gun(wt, _d(2026, 12, 8)) != 0.5 or b.w_gun(wt, _d(2026, 12, 9)) != 1.0 or b.w_gun(wt, _d(2027, 1, 1)) != 1.0:
    hata.append("w_gun gün ≤ maç günü en son seçimi yanlış")

print("basari_izle_test:", "GEÇTİ 19 / 19" if not hata else "KALDI")
for h in hata:
    print(" -", h)
sys.exit(1 if hata else 0)
