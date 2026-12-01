"""YH-113 birim sınaması: lab/gunluk_kilit.py (yuva hesabı, nöbet tetikleme, çift tur koruması). Ağ yok.
Çalıştır: python3 lab/gunluk_nobet_test.py  → çıkış 0 = hepsi geçti."""
import os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gunluk_kilit import son_yuva, nobet_tetikle, atla

U = lambda s: datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc)
R = lambda t, st="completed", c="success", ev="schedule", i=1: {"createdAt": t, "status": st, "conclusion": c, "event": ev, "databaseId": i}
durumlar = []

def ok(ad, kosul):
    durumlar.append((ad, bool(kosul)))

# 1-2) yuva hesabı ve gece yarısı geçişi
ok("yuva aynı gün", son_yuva(U("2026-12-01 18:00"), 2, 41) == U("2026-12-01 02:41"))
ok("yuva gece yarısı sonrası dünün", son_yuva(U("2026-12-02 01:00"), 2, 41) == U("2026-12-01 02:41"))
dun = [R("2026-11-30T12:13:53Z")]
# 3) eşik saati gelmeden tetik yok
ok("eşik öncesi tetik yok", not nobet_tetikle(dun, U("2026-12-01 06:30"), 2, 41, 4.0)[0])
# 4) eşik sonrası, yuvadan sonra tur yok → tetik
ok("eşik sonrası tetik", nobet_tetikle(dun, U("2026-12-01 06:51"), 2, 41, 4.0)[0])
# 5) yuvadan sonra çalışan / kuyruktaki tur → tetik yok
ok("çalışan varsa yok", not nobet_tetikle(dun + [R("2026-12-01T06:00:00Z", "queued", None)], U("2026-12-01 07:00"), 2, 41, 4.0)[0])
# 6) yuvadan sonra başarılı tur → tetik yok
ok("başarılı varsa yok", not nobet_tetikle(dun + [R("2026-12-01T03:25:00Z")], U("2026-12-01 09:00"), 2, 41, 4.0)[0])
# 7) son 2 sa'te elle tetikleme (başarısız bitmiş olsa da) → tetik yok; 2 sa sonra yine tetik
el = dun + [R("2026-12-01T06:55:00Z", c="failure", ev="workflow_dispatch")]
ok("2 sa içinde elle → yok", not nobet_tetikle(el, U("2026-12-01 08:00"), 2, 41, 4.0)[0])
ok("2 sa sonra yine tetik", nobet_tetikle(el, U("2026-12-01 09:10"), 2, 41, 4.0)[0])
# 8) yuvadan sonra başarısız tur (elle değil) → tetik (başarı sayılmaz)
ok("başarısız tur başarı sayılmaz", nobet_tetikle(dun + [R("2026-12-01T03:25:00Z", c="failure")], U("2026-12-01 09:00"), 2, 41, 4.0)[0])
# 9) koruma: yuvadan sonra başarılı tur varsa geç zamanlanmış tur atlar; kendini saymaz; yuva öncesi başarı atlatmaz
ok("koruma atlar", atla([R("2026-12-01T06:52:00Z", ev="workflow_dispatch", i=5)], U("2026-12-01 12:13"), 2, 41, bu_run=9))
ok("koruma kendini saymaz", not atla([R("2026-12-01T12:13:00Z", i=9)], U("2026-12-01 12:20"), 2, 41, bu_run=9))
ok("yuva öncesi başarı atlatmaz", not atla([R("2026-11-30T12:13:53Z", i=4)], U("2026-12-01 03:25"), 2, 41, bu_run=9))
# 10) REST alan adları (created_at / id) da okunur
ok("REST alanları", atla([{"created_at": "2026-12-01T06:52:00Z", "status": "completed", "conclusion": "success", "id": 5}],
                         U("2026-12-01 12:13"), 2, 41, bu_run="9"))

for ad, g in durumlar:
    print(("✓" if g else "✗"), ad)
gecen = sum(g for _, g in durumlar)
print(f"{gecen} / {len(durumlar)} geçti")
sys.exit(0 if gecen == len(durumlar) else 1)
