"""YH-140 kapı (2): gh_tekrar birim + 2026-12-10 15:48 olayının yeniden oynatması."""
import json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gh_tekrar as g


class Saat:
    def __init__(s): s.t = 0.0
    def __call__(s): return s.t
    def uyu(s, x): s.t += x


def sahte(hatalar, cikti="ok", sure=0.0, saat=None):
    cagri = []
    def f(args, zaman):
        cagri.append(zaman)
        if saat: saat.t += sure
        if len(cagri) <= len(hatalar):
            h = hatalar[len(cagri) - 1]
            if h == "TIMEOUT": raise subprocess.TimeoutExpired("gh", zaman)
            raise RuntimeError(h)
        return cikti
    return f, cagri

ok = 0
def kontrol(k, ad):
    global ok
    assert k, ad
    ok += 1

for h in ["HTTP 503: 503 Service Unavailable (https://api.github.com/x)", "HTTP 502: Server Error (https://api.github.com/x)", "TIMEOUT",
          "error connecting to api.github.com: connection reset by peer", "HTTP 429: rate"]:
    s = Saat(); f, c = sahte([h], saat=s)
    kontrol(g.gh("api", "x", calistir=f, saat=s, uyu=s.uyu) == "ok" and len(c) == 2, f"geçici sonra başarı: {h}")
for h in ["HTTP 403: Resource not accessible by integration", "HTTP 404: Not Found", "HTTP 422: Unprocessable", "bilinmeyen hata"]:
    s = Saat(); f, c = sahte([h], saat=s)
    try: g.gh("x", calistir=f, saat=s, uyu=s.uyu); r = False
    except RuntimeError: r = len(c) == 1
    kontrol(r, f"kalıcı tek deneme: {h}")
s = Saat(); f, c = sahte(["HTTP 503"] * 5, saat=s)
try: g.gh("x", calistir=f, saat=s, uyu=s.uyu); r = False
except RuntimeError: r = len(c) == 3 and s.t <= g.BUTCE_SN
kontrol(r, "3 geçici → 3 deneme, hata")
# bütçe: her çağrı 20 sn sürüp zaman aşımına düşerse 50 sn aşılmaz
s = Saat(); f, c = sahte(["TIMEOUT"] * 5, sure=20, saat=s)
try: g.gh("x", calistir=f, saat=s, uyu=s.uyu); r = False
except RuntimeError: r = s.t <= g.BUTCE_SN and all(z <= g.BUTCE_SN for z in c)
kontrol(r, f"bütçe aşılmaz ({s.t} sn, {len(c)} deneme)")
os.environ["GH_TEKRAR"] = "0"
s = Saat(); f, c = sahte(["HTTP 503"], saat=s)
try: g.gh("x", calistir=f, saat=s, uyu=s.uyu); r = False
except RuntimeError: r = len(c) == 1
kontrol(r, "GH_TEKRAR=0 tek deneme")
del os.environ["GH_TEKRAR"]

# 15:48 olayı: liste çağrısı önce 503, sonra yalnız kendi turu → zincir sonraki turu başlatır
import canli_zincir as z
s = Saat(); kayit = []
def olay(args, zaman):
    kayit.append(args[:2])
    if args[:2] == ["run", "list"] and sum(1 for a in kayit if a == ["run", "list"]) == 1:
        raise RuntimeError("failed to get runs: HTTP 503: 503 Service Unavailable (https://api.github.com/repos/x/actions/)")
    if args[:2] == ["run", "list"]:
        return json.dumps([{"databaseId": 48579622506, "status": "in_progress", "createdAt": "2026-12-10T15:23:07Z"}])
    return ""
eski = g.gh
g.gh = lambda *a: eski(*a, calistir=olay, saat=s, uyu=s.uyu, bas=0.0)
os.environ["GITHUB_RUN_ID"] = "48579622506"
import io, contextlib
buf = io.StringIO()
with contextlib.redirect_stdout(buf): rc = z.main()
g.gh = eski
kontrol(rc == 0 and "sonraki tur başlatıldı" in buf.getvalue() and ["workflow", "run"] in kayit, "15:48 yeniden oynatma: " + buf.getvalue().strip())
print(f"gh_tekrar_test: {ok}/{ok} geçti")
