"""YH-161 · Oransız maçta lig başına yürüyen güven (sıcaklık) düzeltmesi — zaman sıralı lab (üretimi değiştirmez).
Kapı lab/YOL_HARITASI.md YH-161'de (ölçümden önce kayıtlı). Çıktı: data/yh161_lab.json"""
import json, math, random, collections
NMIN, K, BAS = 20, 40.0, "2026-11-08"
IZ = [1 + 0.05 * i for i in range(41)]
d = json.load(open("data/predlog.json"))
gor, rows = set(), []
for r in d:
    if r["id"] in gor: continue
    gor.add(r["id"])
    if not isinstance(r.get("r"), list) or "mp" in r: continue
    rows.append(r)
rows.sort(key=lambda r: (r["d"], r.get("ts", "")))
def y(r):
    h, a = r["r"]; return 0 if h > a else (1 if h == a else 2)
def sm(A, T):
    z = [math.exp(math.log(max(x, 1e-9)) / T) for x in A]; s = sum(z); return [x / s for x in z]
hist = collections.defaultdict(list)  # lig -> [(d, A, k)]
out, gunler, Tler = [], collections.defaultdict(list), []
for r in rows:
    A = r.get("ps") or r["p"]; s = sum(A); A = [x / s for x in A]; k = y(r)
    H = [e for e in hist[r["lg"]] if e[0] < r["d"]]
    T2 = 1.0
    if len(H) >= NMIN:
        T = min(IZ, key=lambda t: sum(-math.log(max(1e-12, sm(a, t)[kk])) for _, a, kk in H))
        T2 = 1 + (T - 1) * len(H) / (len(H) + K)
    B = sm(A, T2) if T2 > 1 else A
    hist[r["lg"]].append((r["d"], A, k))
    if r["d"] < BAS: continue
    ll = lambda P: -math.log(max(1e-12, P[k]))
    br = lambda P: sum((P[j] - (1 if j == k else 0)) ** 2 for j in range(3))
    isa = lambda P: 1.0 if max(range(3), key=lambda j: P[j]) == k else 0.0
    t = (ll(B) - ll(A), br(B) - br(A), isa(A), isa(B), T2 > 1.0)
    out.append(t); gunler[r["d"]].append(t); Tler.append((r["lg"], round(T2, 3)))
n = len(out); G = sorted(gunler)
dll = sum(t[0] for t in out) / n; dbr = sum(t[1] for t in out) / n
iA = sum(t[2] for t in out) / n; iB = sum(t[3] for t in out) / n
et = [t for t in out if t[4]]; dll_et = sum(t[0] for t in et) / max(1, len(et))
random.seed(161); bs = []
for _ in range(2000):
    s = [t for g in random.choices(G, k=len(G)) for t in gunler[g]]
    bs.append(sum(t[0] for t in s) / len(s))
bs.sort(); ga = [bs[49], bs[1949]]
h1 = [t for g in G[:len(G)//2] for t in gunler[g]]; h2 = [t for g in G[len(G)//2:] for t in gunler[g]]
yar = [sum(t[0] for t in h) / len(h) for h in (h1, h2)]
sonT = {}
for lg, t in Tler: sonT[lg] = t
kosul = {"1": n >= 600 and len(G) >= 25, "2": dll <= -0.001 and ga[1] < 0, "3": all(v < 0 for v in yar), "4": dbr <= 0,
         "5": len(et) >= 100 and dll_et < 0, "6": iB >= iA - 0.005}
res = {"madde": "YH-161", "n": n, "gun": len(G), "ilk": G[0], "son": G[-1], "dLL": round(dll, 5), "ga95": [round(x, 5) for x in ga],
       "yarilar": [round(v, 5) for v in yar], "dBrier": round(dbr, 5), "etkilenen": len(et), "dLL_etkilenen": round(dll_et, 5),
       "isabet_A": round(iA, 4), "isabet_B": round(iB, 4), "son_T": {k: v for k, v in sorted(sonT.items(), key=lambda x: -x[1]) if v > 1.0},
       "kosul": kosul, "gecti": all(kosul.values()), "prm": {"n_min": NMIN, "buzme_k": K, "izgara": [1.0, 3.0, 0.05], "sinama_bas": BAS}}
json.dump(res, open("data/yh161_lab.json", "w"), ensure_ascii=False, indent=1); print(json.dumps(res, ensure_ascii=False))
