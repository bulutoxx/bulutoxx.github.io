# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-18 19:05 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 35 motor turu bitti, başarısız 0; saglik.json alarm 0; qa_yayin 12-17 00:31 hata 0 (site sürümü değişmedi).
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %50,5, piyasaya göre ΔLL +0,0008 durağan; basket isabet %74,2, MAE 11,96, piyasaya göre iyileşiyor.
- YH-162 yayında (fd81fbc): basket yeni kilitleri maça ≤ 36 sa kala. Eski kilitler değişmez → etki ≈ 12-27 sonrası maçlarda tam. İzleme ≈ 2027-01-08.
- Veri bekleyenler: YH-139 ≈ 12-23, YH-138 ≈ 12-26, YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-156 ≈ 01-20, YH-158 ≈ 01-20, YH-157 ≈ 01-25, YH-128 ≈ 02-15. YH-142 izleme ≈ 12-31; bk_piyasa:pro yeniden sınama 12-31.
- Son ÖZET bildirimi: 2026-12-18 00:55 UTC → sıradaki özet 2026-12-19 22:55 UTC sonrası ilk turda (YH-162 kabulünü özete yaz).

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `lab/yh162_lab.py` + `.github/workflows/yh162-lab.yml` (yalnız elle; `bk_games.json` yalnız actions/cache'te) → `data/yh162_lab.json`
- `scripts/basket.py` `KILIT_UFUK_SAAT` (YH-162), `lock_and_grade`; `scripts/bk_piyasa.py` cp kilitli kayıttan hesaplanır
- `data/isabet_teshis_lab.json` (futbol teşhisi), `data/bk_piyasa.json` (basket grupları), `data/basari_trend.json`
- `data/predlog.json`: sonuç `r` = [ev, dep] (`ft` sonuç değil); oranlı satırda `mp`. `data/bk_predlog.json`: `ph`/`pa`, `cp`, `pg`, `ts`, `dt`.

## 4. Yapılan değişiklikler (bu tur)
- Boşta modu → YH-162 açıldı (basket kilit ufku 7 gün → ≤ 36 sa); kapı ed285e2 ölçümden önce.
- Ölçüm aynı tur, Actions çalıştırması 50360493523 (592f55a): n 19.216 / 372 gün, ΔLL −0,0123 [−0,0168, −0,0087], isabet +0,67 puan, MAE −0,32; tüm kapılar ✓.
- Üretim fd81fbc [guncelle]: `KILIT_UFUK_SAAT = 36`, `data/gelisim.json` olayı. Site / APP_V değişmedi. Özet gerekmedi.

## 5. Ne tutmadı + neden · elenen varsayım
- YH-161 / YH-160 / YH-124 reddedildi: oransız futbolda yürüyen, lig düzeyli kalibrasyon (sıcaklık, beraberlik, güven) gürültüye uyuyor → bu ailede yeni madde açma.
- YH-159 reddedildi: kilitli model canlı iddaa açılışında piyasaya bilgi eklemiyor.
- Elenen: "kapanışta gösterilen 1X2 piyasadan kötü" — haftalık işaret karışık. Oranlı 1X2'de saf piyasa kazancı +0,0008 (GA sıfırı içeriyor) → değmez.
- Elenen (bu tur teşhis): basket canlı gösterilen olasılık kalibre (43.016 anlık, iki yarıda kovalar ±0,02); oransız 2,5 Üst topluluk yolunda büyük sapma yok; kolej ev farkı sapması YH-139 kapsamında.
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez.
- YH-155 dersi: `js/kupo.js` sarmalayıcısı `bestTeamName` sonucunu geri çevirebilir.
- Zaten var / yeniden açma: KG oranı (YH-55/56), oransız sıcaklık (YH-124/125/135), piyasalı beraberlik (YH-39), marj ayıklama (YH-23), gol ailesi (YH-131), Kolej pc (YH-110), kolej fark (YH-118/139), arşiv Platt (YH-143), Avrupa basket harmanı, Rusya (YH-81), basket.json erteleme (YH-146), basket dinlenme (YH-04 gece kapısı).
- `lab/duman.sh` bu ortamda kurulamıyor → 390 px kontrolü Playwright ile. `canli_gt_test.cjs` ve koç `--eval` izlenen dosyaları değiştirir → commit etmeden geri al.

## 6. Sıradaki adım
1. `python3 lab/dongu_durum.py --saat 8`; klon ayrık HEAD'deyse `git checkout -B main origin/main`. update.yml 50360879303 (fd81fbc) başarılı mı bak.
2. `data/bk_predlog.json`'da 12-19 sonrası yeni kilitlerin `dt − ts` ≤ 36 sa olduğunu ve KUPO basket bölümünün dolduğunu doğrula; sorun varsa `KILIT_UFUK_SAAT` büyüt (geri alma).
3. YH-139 ≈ 12-23 tarihi gelince kayıtlı kapıyı koş; öncesinde boşta modu. Aday alan: futbol kilit ufku (oranlı 1–5 gün, oransız 6+ gün kilit) — YH-162'nin futbol karşılığı (önce kilit dağılımını ölç).
4. Kolej kilitlerinde `zr`, pro kilitlerinde `cp` görünüyor mu bak.
5. Tur sonunda bu dosyayı yeniden yaz; sıradaki ÖZET 12-19 22:55 UTC sonrası.
