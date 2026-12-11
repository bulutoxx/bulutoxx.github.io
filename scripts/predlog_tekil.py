"""🧹 predlog.json tekilleştirme (YH-53). Yalnız standart kütüphane.

Sorun: lab/gonder.py'nin 3 yollu JSON birleştirmesi kimlikli listeyi yalnız kimlikler TEKİLSE kimlik kimlik birleştiriyordu; bir kez
çift kimlik oluşunca (2026-10-27) liste "küme birleşimi"ne düşüyor, iki tarafta da değişen her kayıt ikiye katlanıyordu
(2026-11-08: 3.047 kaydın 1.227'si fazlalık; tek maç 128 kopya). Karneler, drift alarmı ve öğrenme bu fazlalığı ağırlık sanıyordu.

Kural (kilitli tahmin DEĞİŞMEZ): aynı kimliğin tüm kopyalarında p aynıdır (doğrulandı). Kimlik başına tek kayıt:
  * açılış alanları (p, o, mp, ps, ts, v …) ilk kilitlenen kopyadan (en erken ts; yoksa listedeki ilk) alınır;
  * kapanış kilidi alanları (pc, pco, mpc, mpco, psc, psco, pcts, pcdk) en erken pcts'li kopyadan — "bir kez yazılır" ilkesi;
  * eksik alanlar (sonuç r/rh/rs, kadro kd …) diğer kopyalardan liste sırasıyla tamamlanır. Sıra: kimliğin ilk göründüğü yer.
"""

KAPANIS = ("pc", "pco", "mpc", "mpco", "psc", "psco", "pcts", "pcdk")


def tekillestir(log):
    """Dönüş: (tekil liste, özet {n_ham, n_tekil, fazla, cift_kimlik, p_farkli})."""
    grup, sira = {}, []
    for e in log:
        k = e.get("id") if isinstance(e, dict) else None
        if k is None:
            sira.append(("_", e)); continue
        if k not in grup: grup[k] = []; sira.append(("k", k))
        grup[k].append(e)
    out, cift, pf = [], 0, 0
    for tur, x in sira:
        if tur == "_": out.append(x); continue
        L = grup[x]
        if len(L) == 1: out.append(L[0]); continue
        cift += 1
        if len({repr(e.get("p")) for e in L}) > 1: pf += 1
        ilk = min(L, key=lambda e: (e.get("ts") is None, e.get("ts") or ""))
        r = dict(ilk)
        kap = [e for e in L if e.get("pc") is not None]
        if kap:
            k0 = min(kap, key=lambda e: (e.get("pcts") is None, e.get("pcts") or ""))
            for a in KAPANIS:
                if a in k0: r[a] = k0[a]
                else: r.pop(a, None)
        for e in L:
            for a, v in e.items():
                if a in KAPANIS and kap: continue
                if r.get(a) is None and v is not None: r[a] = v
        out.append(r)
    return out, {"n_ham": len(log), "n_tekil": len(out), "fazla": len(log) - len(out), "cift_kimlik": cift, "p_farkli": pf}


# ------------------------------------------------------------------ YH-141: tarihi kayan maçın çift kilit kaydı
KAYAN_GUN = 3


def _gun(d):
    from datetime import date
    return date.fromisoformat(str(d)[:10])


def kayan_cift_duzelt(log, all_ms=None, gun=KAYAN_GUN):
    """Aynı (lg, h, a) için tarihi ≤ gun kayan kayıt kümelerinde tek kayıt sonuçlu kalır (YH-141).

    Fikstür tarihi kayınca (UTC / yerel gün, erteleme) maç yeni kimlikle ikinci kez kilitleniyor ve sonuç ±3 gün penceresiyle iki
    kayda da yazılıyordu. Küme: tarih sırasında ardışık farkı ≤ gun olan kayıtlar. Sezon verisinde (all_ms) ±gun içinde maç varsa
    maç tarihine en yakın kayıt (eşitlikte en erken ts) tutulur ve sonucu sezon verisiyle yazılır; yoksa sonuçlu kayıtlardan en
    erken ts. Diğerleri r = False, rs = "kayan:<kimlik>". Kilit alanları değişmez, kayıt silinmez. Yerinde değiştirir.
    Dönüş: {"kume": .., "isaretlenen": .., "duzeltilen_sonuc": ..}."""
    idx = {}
    for lg, ms in (all_ms or {}).items():
        for m in ms:
            if isinstance(m, dict) and m.get("ft") and m.get("d"):
                idx.setdefault((lg, m.get("h"), m.get("a")), []).append(m)
    grup = {}
    for e in log:
        if isinstance(e, dict) and e.get("lg") and e.get("h") and e.get("a") and e.get("d"):
            grup.setdefault((e["lg"], e["h"], e["a"]), []).append(e)
    oz = {"kume": 0, "isaretlenen": 0, "duzeltilen_sonuc": 0}
    for k, L in grup.items():
        if len(L) < 2: continue
        L = sorted(L, key=lambda e: (str(e["d"])[:10], e.get("ts") or ""))
        kumeler, cur = [], [L[0]]
        for e in L[1:]:
            if (_gun(e["d"]) - _gun(cur[-1]["d"])).days <= gun: cur.append(e)
            else: kumeler.append(cur); cur = [e]
        kumeler.append(cur)
        for K in kumeler:
            if len(K) < 2: continue
            sonuclu = [e for e in K if isinstance(e.get("r"), list) or (isinstance(e.get("rs"), str) and e["rs"].startswith("kayan:"))]
            if not sonuclu: continue   # henüz sonuç yok: sonuç gelince düzeltilir
            oz["kume"] += 1
            d0, d1 = _gun(K[0]["d"]), _gun(K[-1]["d"])
            ms = [m for m in idx.get(k, []) if (d0 - _gun(m["d"])).days <= gun and (_gun(m["d"]) - d1).days <= gun]
            ts = lambda e: (e.get("ts") is None, e.get("ts") or "")
            if ms:
                m = min(ms, key=lambda m: min(abs((_gun(m["d"]) - _gun(e["d"])).days) for e in K))
                tut = min(K, key=lambda e: (abs((_gun(m["d"]) - _gun(e["d"])).days), ts(e)))
                r_ = [int(x) for x in m["ft"]]
                if tut.get("r") != r_:
                    if isinstance(tut.get("r"), list): oz["duzeltilen_sonuc"] += 1
                    tut["r"] = r_
                    if tut.get("rs") == "iddaa" or (isinstance(tut.get("rs"), str) and tut["rs"].startswith("kayan:")): tut.pop("rs", None)
                ht = m.get("ht")
                if ht and len(ht) == 2 and ht[0] is not None: tut["rh"] = [int(x) for x in ht]
            else:
                aday = [e for e in K if isinstance(e.get("r"), list)]
                if not aday: continue
                tut = min(aday, key=ts)
            for e in K:
                if e is tut: continue
                isaret = f"kayan:{tut.get('id')}"
                if e.get("r") is not False or e.get("rs") != isaret:
                    e["r"] = False; e["rs"] = isaret; e.pop("rh", None); oz["isaretlenen"] += 1
    return oz
