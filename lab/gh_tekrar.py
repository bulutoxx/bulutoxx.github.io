"""YH-140 · gh çağrılarında geçici GitHub API hatasına karşı sınırlı tekrar.

2026-12-10 15:48 UTC: tek bir HTTP 502 / 503 yüzünden hem yedek kurtarıcı hem canlı zincir tek denemede vazgeçti;
seyrek zamanlayıcıyla zincir saatlerce kopuk kaldı. Geçici hata (5xx, 429, zaman aşımı, bağlantı kopması) → 5 sn,
15 sn beklemeyle en çok 3 deneme; kalıcı hata (diğer 4xx vb.) → tek deneme. Toplam bütçe BUTCE_SN (adımın
`timeout 60` sarmalayıcısı içinde kalır). Kapatma: GH_TEKRAR=0 → tek deneme (eski davranış)."""
import os, re, subprocess, time

BEKLE = (5, 15)
BUTCE_SN = 50.0
CAGRI_SN = 45.0
_BAS = time.monotonic()  # bütçe süreç başına (bir betikteki tüm gh çağrıları birlikte)
_GECICI = re.compile(r"HTTP 5\d\d|HTTP 429|\b50[234]\b|timed? ?out|zaman aşımı|connection (reset|refused)|"
                     r"EOF|TLS handshake|i/o timeout|temporarily|Service Unavailable|Bad Gateway|Server Error", re.I)


def gecici_mi(mesaj):
    return bool(_GECICI.search(str(mesaj or "")))


def _calistir(args, zaman):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, timeout=zaman)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[:200])
    return r.stdout


def gh(*args, calistir=None, saat=time.monotonic, uyu=time.sleep, butce=BUTCE_SN, bas=None):
    calistir = calistir or _calistir
    tekrar = os.environ.get("GH_TEKRAR", "1") != "0"
    bas = (_BAS if saat is time.monotonic else saat()) if bas is None else bas
    deneme = 0
    while True:
        deneme += 1
        kalan = butce - (saat() - bas)
        try:
            return calistir(list(args), max(1.0, min(CAGRI_SN, kalan)))
        except subprocess.TimeoutExpired as e:
            hata = RuntimeError(f"zaman aşımı ({e.timeout:.0f} sn)")
        except RuntimeError as e:
            hata = e
        if not tekrar or deneme > len(BEKLE) or not gecici_mi(hata):
            raise hata
        bekle = BEKLE[deneme - 1]
        if butce - (saat() - bas) - bekle < 5:
            raise hata
        uyu(bekle)
