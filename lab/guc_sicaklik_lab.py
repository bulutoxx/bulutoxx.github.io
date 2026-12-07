"""YH-124: oransız maçta topluluk (guc) 1X2 olasılığının kilitli kayıtlardan yürüyen sıcaklık kalibrasyonu (yalnız ölçüm).

Veri: data/predlog.json sonuçlu, piyasasız (mp yok), pk = guc kayıtları (kimlikle tekil). Taban = kayıtlı p (gösterilen).
Aday: q = softmax(log p / T); T her gün yalnız önceki günlerin kayıtlarıyla (>= MIN_EGITIM) ızgarada seçilir, yoksa 1.
Çıktı: data/guc_sicaklik_lab.json. Kapı lab/YOL_HARITASI.md YH-124'te (önceden kayıtlı).
"""
import json, math, os, random, datetime

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(KOK, "data")
GRID = [round(0.80 + 0.05 * i, 2) for i in range(17)]   # 0,80 … 1,60
MIN_EGITIM = 150
B = 2000


def s3(r): return 0 if r[0] > r[1] else 1 if r[0] == r[1] else 2


def sic(q, T):
    l = [math.log(max(x, 1e-9)) / T for x in q]; m = max(l); z = [math.exp(x - m) for x in l]; s = sum(z)
    return [x / s for x in z]


def ll(q, y): return -math.log(max(q[y], 1e-12))
def br(q, y): return sum((q[k] - (k == y)) ** 2 for k in range(3))


def veri(log):
    tek = {}
    for e in log:
        if e.get("pk") != "guc" or e.get("mp") or e.get("ps"): continue
        r, p = e.get("r"), e.get("p")
        if not (isinstance(r, list) and len(r) == 2 and isinstance(p, list) and len(p) == 3): continue
        tek.setdefault(e["id"], e)
    return sorted(tek.values(), key=lambda e: (e["d"], e["id"]))


def T_sec(egitim):
    return min(GRID, key=lambda T: sum(ll(sic(e["p"], T), s3(e["r"])) for e in egitim))


def main():
    log = json.load(open(os.path.join(DATA, "predlog.json"), encoding="utf-8"))
    V = veri(log); gunler = sorted({e["d"] for e in V})
    rows, T_gun = [], {}
    for g in gunler:
        egit = [e for e in V if e["d"] < g]
        if len(egit) < MIN_EGITIM: continue
        T = T_sec(egit); T_gun[g] = T
        for e in V:
            if e["d"] != g: continue
            y = s3(e["r"]); q = sic(e["p"], T)
            rows.append({"d": g, "dll": ll(q, y) - ll(e["p"], y), "dbr": br(q, y) - br(e["p"], y),
                         "isabet_fark": int(q.index(max(q)) == y) - int(e["p"].index(max(e["p"])) == y), "ll0": ll(e["p"], y)})
    n = len(rows); sg = sorted({r["d"] for r in rows})
    ort = lambda xs: sum(xs) / len(xs) if xs else float("nan")
    dll = ort([r["dll"] for r in rows]); dbr = ort([r["dbr"] for r in rows]); dis = sum(r["isabet_fark"] for r in rows)
    # gün-blok bootstrap
    bg = {}
    for r in rows: bg.setdefault(r["d"], []).append(r["dll"])
    rnd = random.Random(124); ks = list(bg); bs = []
    for _ in range(B):
        sm = c = 0
        for _ in ks:
            v = bg[rnd.choice(ks)]; sm += sum(v); c += len(v)
        bs.append(sm / c)
    bs.sort(); ga99 = [bs[int(0.005 * B)], bs[int(0.995 * B) - 1]]
    h = len(sg) // 2; y1 = [r["dll"] for r in rows if r["d"] in set(sg[:h])]; y2 = [r["dll"] for r in rows if r["d"] in set(sg[h:])]
    son = (datetime.date.fromisoformat(sg[-1]) - datetime.timedelta(days=13)).isoformat() if sg else ""
    s14 = [r["dll"] for r in rows if r["d"] >= son]
    T14 = [T_gun[g] for g in sg if g >= son]
    k = {"1_n_gun": n >= 250 and len(sg) >= 15, "2_ga99_ust_lt0": ga99[1] < 0, "3_yarilar_lt0": ort(y1) < 0 and ort(y2) < 0,
         "4_brier_isabet": dbr <= 0 and dis == 0, "5_son14_lt0": ort(s14) < 0,
         "6_T_son14": bool(T14) and min(T14) > 1.0 and max(T14) - min(T14) <= 0.20}
    out = {"madde": "YH-124", "zaman": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
           "tasarim": {"grid": [GRID[0], GRID[-1], 0.05], "min_egitim": MIN_EGITIM, "B": B, "GA": "%99 gün-blok", "veri": "predlog sonuçlu, mp yok, pk=guc, tekil"},
           "kayit": len(V), "sinama": {"n": n, "gun": len(sg), "ilk": sg[0] if sg else None, "son": sg[-1] if sg else None},
           "ll_taban": round(ort([r["ll0"] for r in rows]), 5), "dLL": round(dll, 5), "ga99": [round(x, 5) for x in ga99],
           "yarilar": [round(ort(y1), 5), round(ort(y2), 5), len(y1), len(y2)], "dBrier": round(dbr, 5), "isabet_fark": dis,
           "son14": {"n": len(s14), "dLL": round(ort(s14), 5), "T": [min(T14), max(T14)] if T14 else None},
           "T_gun": T_gun, "kapi": k, "karar": "geçti" if all(k.values()) else "geçmedi"}
    json.dump(out, open(os.path.join(DATA, "guc_sicaklik_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({x: out[x] for x in ("kayit", "sinama", "ll_taban", "dLL", "ga99", "yarilar", "dBrier", "isabet_fark", "son14", "kapi", "karar")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
