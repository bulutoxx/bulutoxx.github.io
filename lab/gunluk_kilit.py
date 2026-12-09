"""🗓️ Günlük nöbet + çift tur koruması (YH-113).

GitHub kısa süreli değil ama günlük zamanlanmış işleri de saatlerce geç başlatıyor ya da hiç başlatmıyor (auto-lab 02:41 UTC
→ 2026-11-24'ten beri 10:49–12:53, 2026-12-01 hiç). İki parça:
  * nobet_tetikle(...)  — kurtarıcı (lab/kurtarici.py kural 7) çağırır: son yuva + eşik saat geçtiyse ve yuvadan sonra
    başlamış başarılı / çalışan tur yoksa (ve son 2 sa'te elle tetikleme yoksa) bir kez workflow_dispatch gerekir.
  * atla(...)           — iş akışının `kapi` işi çağırır (yalnız `schedule` olayında): yuvadan sonra başlamış başarılı tur
    varsa geç gelen zamanlanmış tur laboratuvarı ikinci kez koşmaz. Elle / push turları her zaman koşar.

Komut satırı (iş akışı `kapi` işi):  python3 lab/gunluk_kilit.py <is_akisi.yml>
  GITHUB_OUTPUT'a `atla=1|0` yazar. Her hatada atla=0 (koşmak, atlamaktan güvenlidir) ve çıkış 0.
Ücretsiz; yalnız GitHub REST (gh api). Issue / mail / bildirim açmaz.
"""
import json, os, subprocess, sys
from datetime import datetime, timedelta, timezone

# iş akışı: (yuva saati UTC, dakika, eşik saat) — cron ile aynı tutulmalı
GUNLUK = {"auto-lab.yml": (2, 41, 4.0)}
CALISAN = ("in_progress", "queued", "waiting", "pending", "requested")


def zaman(s):
    return datetime.strptime(s[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc)


def son_yuva(simdi, saat, dakika):
    """simdi'den önceki (ya da eşit) en son günlük yuva."""
    y = simdi.replace(hour=saat, minute=dakika, second=0, microsecond=0)
    return y if y <= simdi else y - timedelta(days=1)


def _alan(r, *adlar):
    for a in adlar:
        if r.get(a) is not None:
            return r[a]
    return None


def nobet_tetikle(runs, simdi, saat, dakika, esik_saat):
    """runs: gh run list (createdAt/status/conclusion/event) ya da REST (created_at/…) kayıtları.
    Döner (tetikle: bool, neden: str)."""
    yuva = son_yuva(simdi, saat, dakika)
    if simdi < yuva + timedelta(hours=esik_saat):
        return False, "eşik saati gelmedi"
    sonra = [r for r in runs if zaman(_alan(r, "createdAt", "created_at")) >= yuva]
    if any(r.get("status") in CALISAN for r in sonra):
        return False, "yuvadan sonra çalışan / kuyrukta tur var"
    if any(r.get("status") == "completed" and r.get("conclusion") == "success" for r in sonra):
        return False, "yuvadan sonra başarılı tur var"
    if any(_alan(r, "event") == "workflow_dispatch" and (simdi - zaman(_alan(r, "createdAt", "created_at"))).total_seconds() < 2 * 3600
           for r in runs):
        return False, "son 2 sa'te elle tetiklendi"
    return True, f"yuva {yuva.strftime('%m-%d %H:%M')} UTC + {esik_saat:g} sa geçti, başarılı tur yok"


def atla(runs, simdi, saat, dakika, bu_run=None):
    """Zamanlanmış tur için: son yuvadan sonra başlamış (bu tur dışında) başarılı tur varsa True."""
    yuva = son_yuva(simdi, saat, dakika)
    for r in runs:
        if bu_run is not None and str(_alan(r, "id", "databaseId")) == str(bu_run):
            continue
        if zaman(_alan(r, "createdAt", "created_at")) >= yuva and r.get("status") == "completed" and r.get("conclusion") == "success":
            return True
    return False


def main(argv):
    karar = "0"
    try:
        wf = argv[1]
        saat, dakika, _ = GUNLUK[wf]
        repo = os.environ.get("GH_REPO") or os.environ.get("GITHUB_REPOSITORY")
        cikti = subprocess.run(["gh", "api", f"repos/{repo}/actions/workflows/{wf}/runs?per_page=30"],
                               capture_output=True, text=True, timeout=60)
        runs = json.loads(cikti.stdout).get("workflow_runs") or []
        simdi = datetime.now(timezone.utc)
        if atla(runs, simdi, saat, dakika, os.environ.get("GITHUB_RUN_ID")):
            karar = "1"
        print(f"[gunluk_kilit] {wf}: yuva {son_yuva(simdi, saat, dakika).isoformat()} → atla={karar}")
    except Exception as e:  # koşmak, atlamaktan güvenlidir
        print(f"[gunluk_kilit] hata, koşulacak: {e}")
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a") as f:
            f.write(f"atla={karar}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
