#!/usr/bin/env python3
"""YH-144 birim denetimi: lig karışımından arınmış isabet ve piyasaya göre beceri (yapay veri)."""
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

print("basari_izle_test:", "GEÇTİ 7 / 7" if not hata else "KALDI")
for h in hata:
    print(" -", h)
sys.exit(1 if hata else 0)
