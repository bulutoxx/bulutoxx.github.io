#!/usr/bin/env python3
"""YH-141 kuru çalıştırma (yalnız ölçüm): data/predlog.json + data/season.json üzerinde kayan_cift_duzelt; dosya yazılmaz.
Çıktı: data/kayan_cift_lab.json (kapı (2) sayımları + bilgi amaçlı son 30 gün futbol isabet / LL önce-sonra)."""
import copy, json, math, os, sys
from datetime import date, timedelta
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from predlog_tekil import tekillestir, kayan_cift_duzelt, KAYAN_GUN, _gun  # noqa: E402

KILIT = ("id", "d", "lg", "h", "a", "p", "o", "ps", "pso", "mp", "mo", "pc", "pco", "mpc", "mpco", "psc", "psco", "pcts", "pz", "pzv", "ts", "v", "pk", "ft", "gp", "g0")
raw = json.load(open(os.path.join(ROOT, "data", "predlog.json"), encoding="utf-8"))
log, _ = tekillestir(raw)
season = json.load(open(os.path.join(ROOT, "data", "season.json"), encoding="utf-8"))
all_ms = {lg: v.get("matches", []) for lg, v in season.items() if isinstance(v, dict)}
once = copy.deepcopy(log)

# beklenen küme fazlası (sonuçlu kümeler)
grup = {}
for e in once: grup.setdefault((e["lg"], e["h"], e["a"]), []).append(e)
fazla = 0
for L in grup.values():
    L = sorted(L, key=lambda e: e["d"]); K = [L[0]]; ks = []
    for e in L[1:]:
        if (_gun(e["d"]) - _gun(K[-1]["d"])).days <= KAYAN_GUN: K.append(e)
        else: ks.append(K); K = [e]
    ks.append(K)
    fazla += sum(len(K) - 1 for K in ks if len(K) > 1 and any(isinstance(e.get("r"), list) for e in K))

oz = kayan_cift_duzelt(log, all_ms)
kilit_degisen = sum(1 for a, b in zip(once, log) if any(json.dumps(a.get(k)) != json.dumps(b.get(k)) for k in KILIT))
idx = {}
for lg, ms in all_ms.items():
    for m in ms:
        if m.get("ft"): idx.setdefault((lg, m["h"], m["a"]), []).append(m)
aykiri = 0; kumesiz_degisen = 0
kayanlar = {e["rs"][6:] for e in log if isinstance(e.get("rs"), str) and e["rs"].startswith("kayan:")}
for a, b in zip(once, log):
    if json.dumps(a, sort_keys=True) != json.dumps(b, sort_keys=True):
        if not (isinstance(b.get("rs"), str) and b["rs"].startswith("kayan:")) and b["id"] not in kayanlar: kumesiz_degisen += 1
    if b["id"] in kayanlar:
        ms = [m for m in idx.get((b["lg"], b["h"], b["a"]), []) if abs((_gun(m["d"]) - _gun(b["d"])).days) <= KAYAN_GUN]
        if ms and isinstance(b.get("r"), list) and all(list(m["ft"]) != b["r"] for m in ms): aykiri += 1

def karne(L, bas):
    R = [e for e in L if isinstance(e.get("r"), list) and e.get("p") and e["d"] >= bas and e["d"] < str(date.today())]
    n = len(R); hit = ll = 0
    for e in R:
        p = e.get("ps") or e["p"]; y = 0 if e["r"][0] > e["r"][1] else 1 if e["r"][0] == e["r"][1] else 2
        hit += int(max(range(3), key=lambda i: p[i]) == y); ll += -math.log(max(p[y] / sum(p), 1e-9))
    return {"n": n, "isabet": round(hit / n, 4), "ll": round(ll / n, 4)} if n else {"n": 0}

bas = str(date.today() - timedelta(days=30))
out = {"v": 1, "tarih": str(date.today()), "kayit": len(log), "silinen": len(once) - len(log), "beklenen_fazla": fazla, "ozet": oz,
       "kilit_degisen": kilit_degisen, "sezon_aykiri": aykiri, "kumesiz_degisen": kumesiz_degisen,
       "son30_once": karne(once, bas), "son30_sonra": karne(log, bas)}
out["kapi2"] = (oz["isaretlenen"] == fazla and kilit_degisen == 0 and out["silinen"] == 0 and aykiri == 0 and kumesiz_degisen == 0)
json.dump(out, open(os.path.join(ROOT, "data", "kayan_cift_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False))
