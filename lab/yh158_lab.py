#!/usr/bin/env python3
"""YH-158 ölçümü: canlı %70+ KUPO (fb_70) bacak olasılığının yürüyen kayma düzeltmesi.

Salt okunur: data/oxx_kupon/*.json (geriye_donuk olmayan günler) → data/yh158_lab.json.
Aday: q = clip(p - delta, 0.5, p); delta = sum(p - y) / (n + 30), yalnız kilit gününden
ÖNCEKİ günlerin sonuçlu canlı fb_70 bacaklarından (yürüyen, sızıntısız).
Sınama: kilit günü >= 2026-12-18 (bağımsız). Kapı lab/YOL_HARITASI.md YH-158'de.
"""
import glob, json, math, random

SINAMA_BAS = "2026-12-18"
ONCUL = 30


def yukle():
    gun = {}
    for f in sorted(glob.glob("data/oxx_kupon/2026-*.json")) + sorted(glob.glob("data/oxx_kupon/2027-*.json")):
        d = json.load(open(f))
        if d.get("geriye_donuk"):
            continue
        t = d.get("tarih") or f[-15:-5]
        for k in (d.get("futbol") or {}).get("kuponlar", []):
            if k.get("strateji") != "fb_70":
                continue
            bs = [(b["p"], b.get("tuttu")) for b in k.get("bacaklar", [])]
            gun.setdefault(t, []).append(bs)
    return gun


def ll(p, y):
    p = min(max(p, 1e-6), 1 - 1e-6)
    return -math.log(p if y else 1 - p)


def main():
    gun = yukle()
    gecmis = []  # (p, y) önceki günler
    satir = []   # (gün, p, q, y)
    kupo = []    # (gün, Πp, Πq, tuttu)
    for t in sorted(gun):
        n = len(gecmis)
        delta = sum(p - y for p, y in gecmis) / (n + ONCUL) if n else 0.0
        for bs in gun[t]:
            if t >= SINAMA_BAS:
                tam = all(y is not None for _, y in bs)
                pp = qq = 1.0
                for p, y in bs:
                    q = min(p, max(0.5, p - delta))
                    pp *= p; qq *= q
                    if y is not None:
                        satir.append((t, p, q, bool(y)))
                if tam and bs:
                    kupo.append((t, pp, qq, all(y for _, y in bs)))
        for bs in gun[t]:
            gecmis += [(p, 1.0 if y else 0.0) for p, y in bs if y is not None]
    gunler = sorted({s[0] for s in satir})
    out = {"v": 1, "sinama_bas": SINAMA_BAS, "n_bacak": len(satir), "gun": len(gunler), "n_kupo": len(kupo),
           "delta_son": round(sum(p - y for p, y in gecmis) / (len(gecmis) + ONCUL), 4) if gecmis else None}
    if len(satir) < 60 or len(gunler) < 20 or len(kupo) < 25:
        out["karar"] = "veri_bekliyor"
    else:
        d = {}
        for t, p, q, y in satir:
            d.setdefault(t, []).append((ll(q, y) - ll(p, y), (q - y) ** 2 - (p - y) ** 2))
        dll = sum(a for v in d.values() for a, _ in v) / len(satir)
        dbr = sum(b for v in d.values() for _, b in v) / len(satir)
        rnd = random.Random(158); bs = []
        for _ in range(2000):
            sec = [rnd.choice(gunler) for _ in gunler]
            v = [a for g in sec for a, _ in d[g]]
            bs.append(sum(v) / len(v))
        bs.sort()
        yari = gunler[: len(gunler) // 2]
        h = [[a for g in grp for a, _ in d[g]] for grp in (yari, [g for g in gunler if g not in yari])]
        kp = [abs(sum(k[3] for k in kupo) / len(kupo) - sum(k[i] for k in kupo) / len(kupo)) for i in (1, 2)]
        out.update({"dll": round(dll, 5), "dll_ga95": [round(bs[50], 5), round(bs[1949], 5)],
                    "yarilar": [round(sum(x) / len(x), 5) for x in h], "dbrier": round(dbr, 5),
                    "kupo_kal_fark": {"taban": round(kp[0], 4), "aday": round(kp[1], 4)}})
        out["gecti"] = bool(bs[1949] < 0 and all(sum(x) / len(x) < 0 for x in h) and dbr <= 0 and kp[1] < kp[0])
        out["karar"] = "gecti" if out["gecti"] else "reddedildi"
    json.dump(out, open("data/yh158_lab.json", "w"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
