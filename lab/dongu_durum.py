#!/usr/bin/env python3
"""Otonom döngü için tek komutluk durum özeti (salt okunur).

Kullanım:
    python3 lab/dongu_durum.py [--saat 52] [--json]

Ne yapar (hiçbir dosya yazmaz, hiçbir iş akışı tetiklemez):
  1. Sağlık: son N saatte biten iş akışı turları (GitHub REST, `gh api`),
     başarısızlar; data/saglik.json alarm / kalıcı / tekrar alarm;
     data/qa_yayin.json hata / uyarı ve yaşı; data/version.json sürümü.
  2. At bölümü: at-canli.yml / at-lab.yml durumu, at_kaynak_dondu.
  3. Yol haritası: `durum: bekliyor` maddeleri dosya sırasıyla; her biri
     için sınıf: "alinabilir" | "veri_tarihi_geldi" (≈ tarih geçti →
     kapıyı şimdi koş) | "veri_bekliyor" (≈ tarih gelecekte) |
     "kullanici_eylemi". En üstteki alınabilir madde = `siradaki`.
  4. Başarı eğilimi (data/basari_trend.json, lab/basari_izle.py): son 30 gün ve yön.
  5. En büyük YH numarası (yeni madde açılacaksa bir sonrakini kullan).

`gh` yoksa ya da ağ yoksa GitHub bölümleri "bilinmiyor" döner; betik
hata vermeden çıkar (çıkış kodu 0). Çıkış kodu 2 = kırık bir şey var
(başarısız tur, sağlık alarmı ya da qa hatası) — döngü önce onu onarır.
"""
import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEPO = "bulutoxx/bulutoxx.github.io"
YH = os.path.join(KOK, "lab", "YOL_HARITASI.md")


def oku(yol, vars_=None):
    try:
        with open(os.path.join(KOK, yol), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return vars_


def gh(yol):
    try:
        r = subprocess.run(["gh", "api", yol], capture_output=True, text=True, timeout=60)
        if r.returncode != 0:
            return None
        return json.loads(r.stdout)
    except Exception:
        return None


def zaman(s):
    try:
        return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        return None


def turlar(saat):
    simdi = dt.datetime.now(dt.timezone.utc)
    sinir = simdi - dt.timedelta(hours=saat)
    hepsi, sayfa = [], 1
    while sayfa <= 10:
        d = gh(f"repos/{DEPO}/actions/runs?per_page=100&page={sayfa}")
        if d is None:
            return None
        rs = d.get("workflow_runs", [])
        if not rs:
            break
        for r in rs:
            t = zaman(r.get("created_at", ""))
            if t and t >= sinir:
                hepsi.append(r)
        son = zaman(rs[-1].get("created_at", ""))
        if not son or son < sinir:
            break
        sayfa += 1
    biten = [r for r in hepsi if r.get("status") == "completed"]
    kotu = [r for r in biten if r.get("conclusion") not in ("success", "skipped", "cancelled", "neutral")]
    # Aynı iş akışının daha sonraki başarılı turu varsa "düzelmiş" say.
    duzelmemis = []
    for r in kotu:
        sonra_ok = any(
            x.get("workflow_id") == r.get("workflow_id")
            and x.get("conclusion") == "success"
            and (x.get("created_at") or "") > (r.get("created_at") or "")
            for x in biten
        )
        if not sonra_ok:
            duzelmemis.append(r)
    ozet = lambda r: {"ad": r.get("name"), "zaman": r.get("created_at"), "sonuc": r.get("conclusion"),
                      "id": r.get("id"), "dal": r.get("head_branch")}
    return {
        "saat": saat,
        "toplam": len(hepsi),
        "biten": len(biten),
        "suren": len(hepsi) - len(biten),
        "basarisiz": [ozet(r) for r in kotu],
        "duzelmemis": [ozet(r) for r in duzelmemis],
    }


TARIH = re.compile(r"≈\s*(\d{4}-\d{2}-\d{2})")


def yol_haritasi(bugun):
    try:
        metin = open(YH, encoding="utf-8").read()
    except Exception:
        return None
    bloklar = re.split(r"(?m)^### ", metin)[1:]
    maddeler, en_buyuk = [], 0
    for b in bloklar:
        bas = b.split("\n", 1)[0].strip()
        m = re.match(r"YH-(\d+)", bas)
        if not m:
            continue
        no = int(m.group(1))
        en_buyuk = max(en_buyuk, no)
        dm = re.search(r"(?m)^- \*\*Durum:\*\*\s*(.*)$", b)
        if not dm:
            continue
        durum = dm.group(1)
        dl = durum.lower()   # 2026-12-11: "gölgede, veri bekliyor (… ≈ tarih)" maddeleri de kuyruğa (YH-84 gözden kaçmıştı)
        if not (dl.startswith("bekliyor") or dl.startswith("gölgede, veri bekliyor")):
            continue
        ilk = durum[:400]
        if "kullanıcı eylemi" in ilk:
            sinif, tarih = "kullanici_eylemi", None
        else:
            t = TARIH.search(ilk)
            tarih = t.group(1) if t else None
            if "veri bekliyor" in ilk and tarih:
                sinif = "veri_tarihi_geldi" if tarih <= bugun else "veri_bekliyor"
            elif "veri bekliyor" in ilk:
                sinif = "veri_bekliyor"
            else:
                sinif = "alinabilir"
        maddeler.append({"no": f"YH-{no}", "baslik": bas[:140], "sinif": sinif, "tarih": tarih})
    siradaki = next((x for x in maddeler if x["sinif"] in ("alinabilir", "veri_tarihi_geldi")), None)
    return {"bekleyen": maddeler, "siradaki": siradaki, "yeni_no": f"YH-{en_buyuk + 1}"}


def basari():
    b = oku("data/basari_trend.json", None)
    if not b:
        return None
    return {"guncelleme": b.get("guncelleme"), "son30": b.get("son30"), "fark": b.get("fark"), "yon": b.get("yon")}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saat", type=float, default=52, help="sağlık penceresi (varsayılan 52 sa = 2 gün + pay)")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()

    simdi = dt.datetime.now(dt.timezone.utc)
    bugun = simdi.strftime("%Y-%m-%d")
    s = oku("data/saglik.json", {}) or {}
    q = oku("data/qa_yayin.json", {}) or {}
    v = (oku("data/version.json", {}) or {}).get("v")
    atk = oku("data/saglik/at-kaynak.json", {}) or {}
    qa_yas = None
    qz = zaman(q.get("zaman", "") or "")
    if qz:
        qa_yas = round((simdi - qz).total_seconds() / 3600, 1)

    akislar = gh(f"repos/{DEPO}/actions/workflows?per_page=100")
    at_akis = None
    if akislar:
        at_akis = {w["path"].split("/")[-1]: w["state"] for w in akislar.get("workflows", [])
                   if w["path"].endswith(("at-canli.yml", "at-lab.yml"))}
        kapali = sorted(w["path"].split("/")[-1] for w in akislar.get("workflows", [])
                        if w["state"] != "active" and not w["path"].endswith(("at-canli.yml", "at-lab.yml")))
    else:
        kapali = None

    r = {
        "zaman": simdi.strftime("%Y-%m-%dT%H:%MZ"),
        "surum": v,
        "turlar": turlar(a.saat),
        "saglik": {
            "zaman": s.get("zaman"),
            "alarm": s.get("alarm"),
            "sorunlar": s.get("sorunlar") or [],
            "kalici_alarm": s.get("kalici_alarm") or [],
            "tekrar_alarm": s.get("tekrar_alarm") or [],
        },
        "qa_yayin": {
            "zaman": q.get("zaman"),
            "yas_saat": qa_yas,
            "surum_eslesiyor": None,
            "hatalar": q.get("hatalar") or [],
            "uyarilar": (q.get("uyarilar") or [])[:5],
        },
        "at": {"akislar": at_akis, "at_kaynak_dondu": atk.get("at_kaynak_dondu")},
        "diger_kapali_akislar": kapali,
        "yol_haritasi": yol_haritasi(bugun),
        "basari": basari(),
    }
    t = r["turlar"]
    kirik = bool(
        (t and t["duzelmemis"]) or r["saglik"]["alarm"] or r["saglik"]["kalici_alarm"]
        or r["saglik"]["tekrar_alarm"] or r["qa_yayin"]["hatalar"]
    )
    r["kirik"] = kirik

    if a.json:
        print(json.dumps(r, ensure_ascii=False, indent=1))
    else:
        print(f"Sürüm {v} · {r['zaman']}")
        if t is None:
            print("Turlar: bilinmiyor (gh api yok)")
        else:
            print(f"Turlar (son {a.saat:g} sa): {t['biten']} bitti, {t['suren']} sürüyor, "
                  f"başarısız {len(t['basarisiz'])} (düzelmemiş {len(t['duzelmemis'])})")
            for x in t["duzelmemis"]:
                print(f"  ✗ {x['ad']} {x['zaman']} {x['sonuc']} run {x['id']}")
        sg = r["saglik"]
        print(f"saglik.json {sg['zaman']}: alarm {sg['alarm']}, sorun {len(sg['sorunlar'])}, "
              f"kalıcı {len(sg['kalici_alarm'])}, tekrar {len(sg['tekrar_alarm'])}")
        qy = r["qa_yayin"]
        print(f"qa_yayin {qy['zaman']} ({qy['yas_saat']} sa önce): hata {len(qy['hatalar'])}, uyarı {len(qy['uyarilar'])}")
        print(f"At: {r['at']['akislar']} · at_kaynak_dondu {r['at']['at_kaynak_dondu']}")
        if kapali:
            print(f"Diğer kapalı iş akışları: {', '.join(kapali)}")
        bs = r["basari"]
        if bs:
            f30, b30 = (bs["son30"] or {}).get("futbol", {}), (bs["son30"] or {}).get("basket", {})
            print(f"Başarı (son 30 gün, {bs['guncelleme']}): futbol n {f30.get('n')} isabet {f30.get('isabet')} LL {f30.get('ll')} "
                  f"piyasaya göre ΔLL {f30.get('piyasa_fark_ll')} · basket n {b30.get('n')} isabet {b30.get('isabet')} MAE {b30.get('mae')}")
            bg = b30.get("gosterilen") or {}
            if bg:   # YH-145: istemcinin gösterdiği basket farkı (cp varsa çapalı) — ürün başarısı
                print(f"  Basket gösterilen (YH-145): isabet {bg.get('isabet')} MAE {bg.get('mae')} çizgiye göre MAE farkı "
                      f"{bg.get('mae_piyasa_fark')} (cp'li {bg.get('n_cp')} / {bg.get('n')})")
            yn = bs["yon"] or {}
            # YH-144: öncelik piyasaya göre beceri, sonra lig karışımından arınmış isabet (lig içi dönem zorluğu hâlâ içinde); ham yön bilgi.
            pg = {k: v for k, v in yn.items() if "piyasaya_gore" in k}
            sd = {k: v for k, v in yn.items() if k.endswith("_std")}
            if pg or sd:
                ham = {k: v for k, v in yn.items() if k not in pg and k not in sd}
                print(f"  Beceri yönü — piyasaya göre (öncelik 1): {pg}")
                print(f"  Lig karışımından arınmış isabet (öncelik 2; dönem zorluğu içinde): {sd}")
                print(f"  Ham yön (bilgi): {ham}")
            else:
                print(f"  Yön (önceki 30 güne göre): {yn}")
        else:
            print("Başarı: data/basari_trend.json yok (python3 lab/basari_izle.py)")
        yh = r["yol_haritasi"] or {}
        for x in yh.get("bekleyen", []):
            print(f"  · {x['no']} [{x['sinif']}{' ≈ ' + x['tarih'] if x['tarih'] else ''}] {x['baslik'][len(x['no']):][:90]}")
        sr = yh.get("siradaki")
        print(f"Sıradaki: {sr['no'] + ' (' + sr['sinif'] + ')' if sr else 'yok → boşta modu'} · yeni madde no: {yh.get('yeni_no')}")
        print("KIRIK: önce onar" if kirik else "Sağlık temiz")
    sys.exit(2 if kirik else 0)


if __name__ == "__main__":
    main()
