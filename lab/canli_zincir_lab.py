"""YH-130 · Canlı zincir kararının iş geçmişinde yeniden oynatılması (yalnız ölçüm, salt okunur).
REST: gh api repos/<repo>/actions/workflows/live-log.yml/runs. Her bitmiş turun bitiş anında (updated_at) diğer turların durumu
(bitişten 90 sn önce: zincir adımının çalıştığı an, kendi başlattığı tur hariç) yeniden kurulur ve eski (createdAt'siz) ile yeni (YH-130) karar karşılaştırılır. Çıktı: data/canli_zincir_lab.json."""
import json, os, subprocess, sys
from datetime import datetime, timezone, timedelta
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import canli_zincir as z

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.environ.get("GH_REPO", "bulutoxx/bulutoxx.github.io")
BAS = sys.argv[1] if len(sys.argv) > 1 else "2026-11-28"
T = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00")) if s else None


def runs():
    out = []
    for p in range(1, 30):
        r = json.loads(subprocess.run(["gh", "api", f"repos/{REPO}/actions/workflows/live-log.yml/runs?per_page=100&page={p}&created=>={BAS}"],
                                      capture_output=True, text=True, check=True).stdout)["workflow_runs"]
        out += r
        if len(r) < 100:
            break
    return out


def durum(r, t):
    c, s, u = T(r["created_at"]), T(r.get("run_started_at")), T(r["updated_at"])
    if r["status"] != "completed":
        return "queued" if r["status"] in z.BEKLEYEN else r["status"]
    if s and s > c and t < s:
        return "queued"
    if t < u:
        return "in_progress"
    return "completed"


def main():
    R = sorted(runs(), key=lambda r: r["created_at"])
    sonuc = {"n_tur": 0, "eski_tetik": 0, "yeni_tetik": 0, "yanlis_tetik": 0, "hayalet_engeli": 0, "hayalet_kurtarilan": 0, "ornek": []}
    for r in R:
        if r["status"] != "completed" or r.get("conclusion") == "cancelled":
            continue
        t = T(r["updated_at"]) - timedelta(seconds=90)  # zincir adımı turun son ~1 dk'sında; kendi başlattığı tur sayılmasın
        onc = [x for x in R if T(x["created_at"]) <= t][-10:]
        snap = [{"databaseId": x["id"], "status": durum(x, t), "createdAt": x["created_at"]} for x in onc]
        snap_eski = [{"databaseId": d["databaseId"], "status": d["status"]} for d in snap]
        e, _ = z.karar(snap_eski, r["id"])
        y, ny = z.karar(snap, r["id"], simdi=t)
        diger = [d for d in snap if d["databaseId"] != r["id"]]
        gercek = [d for d in diger if d["status"] == "in_progress" or
                  (d["status"] in z.BEKLEYEN and (t - T(d["createdAt"])).total_seconds() / 60 < z.HAYALET_DK)]
        sonuc["n_tur"] += 1; sonuc["eski_tetik"] += e; sonuc["yeni_tetik"] += y
        if y and gercek:
            sonuc["yanlis_tetik"] += 1
        if not e and not gercek:
            sonuc["hayalet_engeli"] += 1
            sonuc["hayalet_kurtarilan"] += y
            sonuc["ornek"].append({"tur": r["id"], "bitis": r["updated_at"], "yeni": y, "neden": ny})
    sonuc.update({"bas": BAS, "guncelleme": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "hayalet_dk": z.HAYALET_DK})
    json.dump(sonuc, open(os.path.join(ROOT, "data", "canli_zincir_lab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({k: v for k, v in sonuc.items() if k != "ornek"}, ensure_ascii=False)); [print(o) for o in sonuc["ornek"]]


if __name__ == "__main__":
    main()
