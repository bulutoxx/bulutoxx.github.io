#!/usr/bin/env python3
"""YH-97 — YH-96 arşiv düşüşü, üretime sadık (zincirli YH-95) tabanla yeni veride: önceden kayıtlı kapı ölçümü.

  Veri : commit zamanı ≥ 2026-11-25 00:00 UTC olan data/fixtures.json görüntüleri. B1 = YH-95 zincirli benzetim (yalnız bir önceki
         görüntünün etkin oranı; maç görüntüde yoksa zincir kopar). B2 = B1 sonrası oransızsa o commit'teki data/archive (sızıntısız).
  Kapı : lab/YOL_HARITASI.md YH-97. Çıktı: data/ms_arsiv97_lab.json (yalnız türetilmiş özet; ham oran yazılmaz).
"""
import json, os, subprocess, sys
from datetime import datetime, timezone
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
sys.path.insert(0, os.path.join(ROOT, "lab")); sys.path.insert(0, os.path.join(ROOT, "scripts"))
import ms_kapali_lab as M95   # noqa: E402
import ms_arsiv_lab as M96    # noqa: E402
BAS = datetime(2026, 11, 25, tzinfo=timezone.utc)


def goruntuler():
    revs = subprocess.run(["git", "-C", ROOT, "log", "--since=2026-11-24", "--format=%H %cI", "--", "data/fixtures.json"],
                          capture_output=True, text=True).stdout.split("\n")
    son, onceki, n = {}, {}, 0
    for line in reversed([r for r in revs if r.strip()]):
        h, t = line.split(); ct = datetime.fromisoformat(t)
        if ct < BAS: continue
        try: L = json.loads(subprocess.run(["git", "-C", ROOT, "show", h + ":data/fixtures.json"], capture_output=True, text=True).stdout)
        except Exception: continue
        n += 1; etkin = {}
        for f in L:
            if not isinstance(f, dict) or not f.get("iid"): continue
            k0 = M95.ko(f)
            if k0 is None or ct >= k0: continue
            k = str(f["iid"])
            io = f.get("io") or onceki.get(k)          # B1: yalnız bir önceki görüntünün etkin oranı
            if io: etkin[k] = io
            son[k] = (f, ct, h, bool(io))
        onceki = etkin
    return son, n


def main():
    son, ng = goruntuler(); A = M95.arsiv()
    hedef = [k for k in son if not son[k][3]]
    kaz = {}
    for k in hedef:
        f, ct, h, _ = son[k]
        o = M96.arsiv_o_an(h, ct).get(k)
        if o: kaz[k] = o
    bitti, tutarli, ll_b, fav, adlar = 0, 0, [], [], []
    for k, o in kaz.items():
        f = son[k][0]; adlar.append(f"{f.get('h', '')} - {f.get('a', '')}")
        r = A.get(k)
        if not r or not r.get("ms"): continue
        y = M95.sonuc(r)
        if y is None: continue
        bitti += 1; tutarli += [round(float(v), 2) for v in r["ms"]] == [round(float(v), 2) for v in o["io"]]
        p = M95.power(o["io"]); ll_b.append(-np.log(max(p[y], 1e-9))); fav.append(int(np.argmax(p) == y))
    ll_t = []
    for k, r in A.items():
        if k in kaz or not r.get("ms") or (k in son and not son[k][3]): continue
        y = M95.sonuc(r)
        if y is None: continue
        try: ms = [float(v) for v in r["ms"]]
        except Exception: continue
        if len(ms) != 3 or not (M95.BANT[0] <= min(ms) <= M95.BANT[1]): continue
        p = M95.power(ms); ll_t.append(-np.log(max(p[y], 1e-9)))
    ust = M95.boot_ust(ll_t) if ll_t else None
    k1 = len(kaz) >= 3
    k2 = bitti >= 1 and tutarli == bitti
    k3 = (bool(ll_b) and ust is not None and float(np.mean(ll_b)) <= ust) if bitti >= 3 else None
    k4 = M96.birim()
    out = {"tarih": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "madde": "YH-97", "veri_bas": BAS.isoformat(),
           "goruntu": ng, "mac": len(son), "b1_sonrasi_oransiz": len(hedef), "kazanim": len(kaz),
           "kazanim_i_lig": sum(1 for k in kaz if str(son[k][0].get("lg", "")).startswith("i")), "kazanim_maclar": adlar[:20],
           "sonuclanan": bitti, "kilitli_tutarli": tutarli,
           "ll_tasinan": round(float(np.mean(ll_b)), 4) if ll_b else None, "isabet_tasinan": round(float(np.mean(fav)), 4) if fav else None,
           "ll_taze_bant": round(float(np.mean(ll_t)), 4) if ll_t else None, "ll_taze_bant_ga_ust": round(ust, 4) if ust else None,
           "n_taze_bant": len(ll_t),
           "kapi": {"1_kazanim": k1, "2_tutarlilik": k2, "3_kalite": k3, "4_birim": k4},
           "gecti": bool(k1 and k2 and k4 and k3 is not False)}
    json.dump(out, open(os.path.join(DATA, "ms_arsiv97_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
