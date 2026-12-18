"""YH-160 · Oransız maçta gösterilen beraberliğin lig başına yürüyen kayması — zaman sıralı lab (üretimi değiştirmez).
Kapı lab/YOL_HARITASI.md YH-160'ta (ölçümden önce kayıtlı). Çıktı: data/yh160_lab.json"""
import json, math, random, collections
K0, YARI, BAS = 30.0, 60.0, "2026-11-08"
d = json.load(open("data/predlog.json"))
gor, rows = set(), []
for r in d:
    if not isinstance(r.get("r"), list) or "mp" in r or r["id"] in gor: continue
    gor.add(r["id"]); rows.append(r)
rows.sort(key=lambda r: (r["d"], r.get("ts", "")))
def y(r):
    h, a = r["r"]; return 0 if h > a else (1 if h == a else 2)
hist = collections.defaultdict(list)  # lig -> [(d, yx - Ax)]
out, gunler = [], collections.defaultdict(list)
for r in rows:
    A = r.get("ps") or r["p"]; s = sum(A); A = [x / s for x in A]
    H = [e for e in hist[r["lg"]] if e[0] < r["d"]]
    m = len(H); num = den = 0.0
    for i, (_, res) in enumerate(H):
        w = 0.5 ** ((m - 1 - i) / YARI); num += w * res; den += w
    R = num / (den + K0)
    bx = min(0.60, max(0.05, A[1] + R)); f = (1 - bx) / (1 - A[1])
    B = [A[0] * f, bx, A[2] * f]
    k = y(r); hist[r["lg"]].append((r["d"], (1.0 if k == 1 else 0.0) - A[1]))
    if r["d"] < BAS: continue
    ll = lambda P: -math.log(max(1e-12, P[k]))
    br = lambda P: sum((P[j] - (1 if j == k else 0)) ** 2 for j in range(3))
    isa = lambda P: 1.0 if max(range(3), key=lambda j: P[j]) == k else 0.0
    t = (ll(B) - ll(A), br(B) - br(A), isa(A), isa(B))
    out.append(t); gunler[r["d"]].append(t)
n = len(out); G = sorted(gunler)
dll = sum(t[0] for t in out) / n; dbr = sum(t[1] for t in out) / n
iA = sum(t[2] for t in out) / n; iB = sum(t[3] for t in out) / n
random.seed(160); bs = []
for _ in range(2000):
    s = [t for g in random.choices(G, k=len(G)) for t in gunler[g]]
    bs.append(sum(t[0] for t in s) / len(s))
bs.sort(); ga = [bs[49], bs[1949]]
h1 = [t for g in G[:len(G)//2] for t in gunler[g]]; h2 = [t for g in G[len(G)//2:] for t in gunler[g]]
yar = [sum(t[0] for t in h) / len(h) for h in (h1, h2)]
kosul = {"1": n >= 700 and len(G) >= 25, "2": dll <= -0.001 and ga[1] < 0, "3": all(v < 0 for v in yar), "4": dbr <= 0, "5": iB >= iA - 0.005}
res = {"madde": "YH-160", "n": n, "gun": len(G), "ilk": G[0], "son": G[-1], "dLL": round(dll, 5), "ga95": [round(x, 5) for x in ga],
       "yarilar": [round(v, 5) for v in yar], "dBrier": round(dbr, 5), "isabet_A": round(iA, 4), "isabet_B": round(iB, 4),
       "kosul": kosul, "gecti": all(kosul.values()), "prm": {"k0": K0, "yari_omur_mac": YARI, "sinama_bas": BAS}}
json.dump(res, open("data/yh160_lab.json", "w"), ensure_ascii=False, indent=1); print(json.dumps(res, ensure_ascii=False))
