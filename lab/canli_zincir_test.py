import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import canli_zincir as z
r = lambda i, st: {"databaseId": i, "status": st}
assert z.karar([], "1")[0] is True
assert z.karar([r(1, "in_progress"), r(0, "completed")], "1")[0] is True        # kendi turu sayılmaz
assert z.karar([r(1, "in_progress"), r(2, "queued")], "1")[0] is False          # bekleyen var
assert z.karar([r(1, "in_progress"), r(2, "pending")], 1)[0] is False
assert z.karar([r(1, "in_progress"), r(2, "in_progress")], "1")[0] is False     # başka çalışan
assert z.karar([r(1, "in_progress")], "1", bayrak=False)[0] is False            # bayrak kapalı
# YH-130: hayalet bekleyen (> 60 dk)
from datetime import datetime, timezone, timedelta
N = datetime(2026, 12, 8, 9, 7, tzinfo=timezone.utc)
q = lambda i, st, dk: {"databaseId": i, "status": st, "createdAt": (N - timedelta(minutes=dk)).strftime("%Y-%m-%dT%H:%M:%SZ")}
assert z.karar([r(1, "in_progress"), q(2, "queued", 825)], "1", simdi=N)[0] is True     # 19:21'den beri takılı
assert z.karar([r(1, "in_progress"), q(2, "queued", 30)], "1", simdi=N)[0] is False     # gerçek bekleyen
assert z.karar([r(1, "in_progress"), q(2, "queued", 59)], "1", simdi=N)[0] is False
assert z.karar([r(1, "in_progress"), q(2, "queued", 825), q(3, "in_progress", 5)], "1", simdi=N)[0] is False
assert z.karar([r(1, "in_progress"), q(2, "queued", 825), q(3, "queued", 10)], "1", simdi=N)[0] is False
assert z.karar([r(1, "in_progress"), {"databaseId": 2, "status": "queued", "createdAt": "bozuk"}], "1", simdi=N)[0] is False
# gh yoksa / hata verirse sessizce 0
os.environ["PATH"] = "/yok"
assert z.main() == 0
print("canli_zincir_test: 13/13 geçti")
