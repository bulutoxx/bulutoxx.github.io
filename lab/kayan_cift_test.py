#!/usr/bin/env python3
"""YH-141 birim testi: scripts/predlog_tekil.kayan_cift_duzelt. Çalıştır: python3 lab/kayan_cift_test.py"""
import copy, json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts"))
from predlog_tekil import kayan_cift_duzelt  # noqa: E402

KILIT = ("id", "d", "lg", "h", "a", "p", "o", "ps", "pso", "mp", "mo", "pc", "pco", "mpc", "psc", "pz", "pzv", "ts", "v", "pk", "ft")
ok = fail = 0


def chk(ad, kosul):
    global ok, fail
    if kosul: ok += 1
    else: fail += 1; print("BAŞARISIZ:", ad)


def K(lg, d, h, a, ts, r=None, rs=None, rh=None):
    e = {"id": f"{lg}|{d}|{h}|{a}", "d": d, "lg": lg, "h": h, "a": a, "p": [0.5, 0.3, 0.2], "o": 0.5, "ps": [0.5, 0.3, 0.2],
         "pz": [1, 2, 3], "ts": ts, "v": "t", "ft": "1-0"}
    if r is not None: e["r"] = r
    if rs: e["rs"] = rs
    if rh: e["rh"] = rh
    return e


def kilit_ayni(a, b):
    return all(json.dumps({k: x.get(k) for k in KILIT}, sort_keys=True) == json.dumps({k: y.get(k) for k in KILIT}, sort_keys=True)
               for x, y in zip(a, b)) and len(a) == len(b)


# 1–3 gün kayan çiftler, sezon maçı ikinci tarihte
for g in (1, 2, 3):
    d2 = f"2026-11-{1 + g:02d}"
    L = [K("ecu", "2026-11-01", "A", "B", "2026-10-24T02:25Z", [1, 0], "iddaa"), K("ecu", d2, "A", "B", "2026-10-26T14:11Z", [1, 1])]
    S = {"ecu": [{"d": d2, "h": "A", "a": "B", "ft": [1, 1], "ht": [0, 1]}]}
    ilk = copy.deepcopy(L); oz = kayan_cift_duzelt(L, S)
    chk(f"{g} gün: tutulan sezon tarihli kayıt", L[1]["r"] == [1, 1] and L[1].get("rh") == [0, 1])
    chk(f"{g} gün: diğeri r=false", L[0]["r"] is False and L[0]["rs"] == f"kayan:ecu|{d2}|A|B" and "rh" not in L[0])
    chk(f"{g} gün: kilit alanları aynı", kilit_ayni(ilk, L))
    chk(f"{g} gün: özet", oz["kume"] == 1 and oz["isaretlenen"] == 1)
    oz2 = kayan_cift_duzelt(L, S)
    chk(f"{g} gün: idempotent", oz2["isaretlenen"] == 0 and oz2["duzeltilen_sonuc"] == 0)

# iddaa yanlış skoru sezon skoruyla düzelir (tutulan kayıt iddaa sonuçlu)
L = [K("ecu", "2026-11-07", "C", "D", "2026-11-03T13:15Z", [1, 0], "iddaa"), K("ecu", "2026-11-09", "C", "D", "2026-11-04T00:00Z")]
S = {"ecu": [{"d": "2026-11-07", "h": "C", "a": "D", "ft": [2, 0], "ht": None}]}
oz = kayan_cift_duzelt(L, S)
chk("yanlış iddaa skoru düzelir", L[0]["r"] == [2, 0] and "rs" not in L[0] and oz["duzeltilen_sonuc"] == 1)
chk("sonuçsuz kardeş işaretlenir", L[1]["r"] is False and L[1]["rs"].startswith("kayan:"))

# 4+ gün arası dokunulmaz
L = [K("mx", "2026-12-01", "E", "F", "2026-11-28T00:00Z", [0, 0]), K("mx", "2026-12-05", "E", "F", "2026-11-30T00:00Z", [1, 0])]
ilk = copy.deepcopy(L); kayan_cift_duzelt(L, {"mx": [{"d": "2026-12-01", "h": "E", "a": "F", "ft": [0, 0]}, {"d": "2026-12-05", "h": "E", "a": "F", "ft": [1, 0]}]})
chk("4 gün arası dokunulmaz", L == ilk)

# ev / deplasman yer değiştirmiş dokunulmaz
L = [K("col", "2026-12-13", "G", "H", "2026-12-10T00:00Z", [1, 0]), K("col", "2026-12-14", "H", "G", "2026-12-10T00:00Z", [2, 2])]
ilk = copy.deepcopy(L); kayan_cift_duzelt(L, {"col": [{"d": "2026-12-13", "h": "G", "a": "H", "ft": [1, 0]}]})
chk("ev/dep değişik dokunulmaz", L == ilk)

# tek kayıt dokunulmaz (sezon sonucu farklı olsa bile — yalnız kümeler)
L = [K("en", "2026-12-01", "I", "J", "2026-11-30T00:00Z", [3, 1], "iddaa")]
ilk = copy.deepcopy(L); kayan_cift_duzelt(L, {"en": [{"d": "2026-12-01", "h": "I", "a": "J", "ft": [3, 2]}]})
chk("tek kayıt dokunulmaz", L == ilk)

# sezon maçı yok → en erken ts tutulur
L = [K("hon", "2026-12-09", "K", "M", "2026-12-07T08:10Z", [3, 4], "iddaa"), K("hon", "2026-12-10", "K", "M", "2026-12-07T02:10Z", [3, 4], "iddaa")]
kayan_cift_duzelt(L, {})
chk("sezonsuz: en erken ts tutulur", L[1]["r"] == [3, 4] and L[0]["r"] is False and L[0]["rs"] == "kayan:hon|2026-12-10|K|M")

# henüz sonuçsuz küme dokunulmaz
L = [K("ar2", "2026-12-20", "N", "P", "2026-12-10T00:00Z"), K("ar2", "2026-12-21", "N", "P", "2026-12-11T00:00Z")]
ilk = copy.deepcopy(L); kayan_cift_duzelt(L, {})
chk("sonuçsuz küme dokunulmaz", L == ilk)

# üçlü küme (1 + 1 gün) → tek tutulur
L = [K("slv", "2026-11-01", "Q", "R", "2026-10-25T00:00Z", [1, 1]), K("slv", "2026-11-02", "Q", "R", "2026-10-26T00:00Z", [1, 1]),
     K("slv", "2026-11-03", "Q", "R", "2026-10-27T00:00Z", [1, 1])]
kayan_cift_duzelt(L, {"slv": [{"d": "2026-11-02", "h": "Q", "a": "R", "ft": [1, 1]}]})
chk("üçlü küme tek sonuçlu", [isinstance(e["r"], list) for e in L] == [False, True, False])

print(f"kayan_cift_test: {ok} / {ok + fail}")
sys.exit(1 if fail else 0)
