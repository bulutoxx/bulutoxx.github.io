#!/usr/bin/env python3
"""YH-163 · futbol · Oransız kilit ufku: maçtan ≈ 10 gün önce atılan kilit (p) ile maça ≈ 1 sa kala aynı motorun tahmini (pc).

Yalnız ölçüm (üretim değişmez). Sınama kümesi kapıda (lab/YOL_HARITASI.md YH-163) ölçümden önce kayıtlı:
data/predlog.json, oransız (mp yok), pc alanlı, tekil sonuçlu kayıt, ts ≥ 2026-12-19, ufuk (pcts − ts) ≥ 3 gün.
ΔLL = LL(pc) − LL(p) (1X2), gün-blok bootstrap B = 2000. Çıktı: data/yh163_lab.json (yalnız toplu metrik).
"""
import json, math, os, random
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BAS = "2026-12-19"
N_MIN, GUN_MIN, UFUK_GUN = 400, 20, 3.0


def t(s): return datetime.fromisoformat(s.replace("Z", "+00:00"))
def y(r): return 0 if r["r"][0] > r["r"][1] else 1 if r["r"][0] == r["r"][1] else 2
def ll(q, k): return -math.log(max(q[k], 1e-9))
def br(q, k): return sum((q[i] - (i == k)) ** 2 for i in range(3))


def main():
    log = json.load(open(os.path.join(ROOT, "data", "predlog.json"), encoding="utf-8"))
    seen, S = set(), []
    for r in log:
        if r["id"] in seen or not r.get("r") or "mp" in r or "pc" not in r or not r.get("ts") or r["ts"] < BAS: continue
        if (t(r["pcts"]) - t(r["ts"])).total_seconds() / 86400 < UFUK_GUN: continue
        seen.add(r["id"]); S.append(r)
    gunler = sorted({r["d"] for r in S})
    out = {"v": 1, "guncelleme": datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ"), "n": len(S), "gun": len(gunler),
           "kapi": {"n_min": N_MIN, "gun_min": GUN_MIN}}
    if len(S) < N_MIN or len(gunler) < GUN_MIN:
        out["karar"] = "veri_bekliyor"
    else:
        by = {}
        for r in S: by.setdefault(r["d"], []).append(ll(r["pc"], y(r)) - ll(r["p"], y(r)))
        d = [x for g in gunler for x in by[g]]; m = sum(d) / len(d)
        rnd = random.Random(163); bs = []
        for _ in range(2000):
            xs = [x for g in (rnd.choice(gunler) for _ in gunler) for x in by[g]]; bs.append(sum(xs) / len(xs))
        bs.sort(); ga = [bs[49], bs[1949]]
        h = len(gunler) // 2; y1 = [x for g in gunler[:h] for x in by[g]]; y2 = [x for g in gunler[h:] for x in by[g]]
        dbr = sum(br(r["pc"], y(r)) - br(r["p"], y(r)) for r in S) / len(S)
        isa = sum((max(range(3), key=lambda i: r["pc"][i]) == y(r)) - (max(range(3), key=lambda i: r["p"][i]) == y(r)) for r in S) / len(S)
        k = [ga[1] < 0, sum(y1) / len(y1) < 0 and sum(y2) / len(y2) < 0, dbr <= 0, isa >= 0]
        out.update({"dll": round(m, 4), "dll_ga": [round(x, 4) for x in ga], "yarilar": [round(sum(y1) / len(y1), 4), round(sum(y2) / len(y2), 4)],
                    "dbrier": round(dbr, 4), "disabet": round(isa, 4), "kosullar": k, "karar": "gecti" if all(k) else "reddedildi"})
    json.dump(out, open(os.path.join(ROOT, "data", "yh163_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
