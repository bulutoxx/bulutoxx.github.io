# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-19 00:30 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 36 motor turu bitti, düzelmemiş başarısız 0; saglik.json alarm 0; qa_yayin 12-17 00:31 hata 0 (site sürümü değişmedi). update.yml fd81fbc başarılı.
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %50,5, piyasaya göre ΔLL +0,0008 durağan; basket isabet %74,2, MAE 11,96, piyasaya göre iyileşiyor.
- YH-162 yayında (fd81fbc): basket yeni kilit maça ≤ 36 sa kala. 12-18 00:38'den beri yeni basket kilidi yok: 36 sa içindeki maçlar eski kuralla önceden kilitli, kilitsiz kalanlar modelsiz `i*` ligleri → beklenen. İlk yeni kilitler ≈ 12-24 (12-25 / 12-26 maçları). İzleme ≈ 2027-01-08.
- Veri bekleyenler: YH-139 ≈ 12-23, YH-138 ≈ 12-26, YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-156 ≈ 01-20, YH-158 ≈ 01-20, YH-157 ≈ 01-25, YH-163 ≈ 01-25, YH-128 ≈ 02-15. YH-142 izleme ≈ 12-31; bk_piyasa:pro yeniden sınama 12-31.
- Son ÖZET bildirimi: 2026-12-18 00:55 UTC → sıradaki özet 2026-12-19 22:55 UTC sonrası ilk turda (YH-162 kabulü ve YH-163 açılışı özete).

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `lab/yh163_lab.py` → `data/yh163_lab.json` (yerel, hızlı; yalnız `data/predlog.json` okur)
- `lab/yh162_lab.py` + `.github/workflows/yh162-lab.yml` (yalnız elle) → `data/yh162_lab.json`
- `scripts/basket.py` `KILIT_UFUK_SAAT` (YH-162), `lock_and_grade`; `scripts/update.py` `kapanis_kilidi` (pc / pcts, maça ≤ 75 dk), `acilis_sunulan` (ps)
- `data/isabet_teshis_lab.json` (futbol teşhisi), `data/bk_piyasa.json` (basket grupları), `data/basari_trend.json`
- `data/predlog.json`: sonuç `r` = [ev, dep] (`ft` sonuç değil); oranlı satırda `mp`; `pc` kapanış tahmini. `data/bk_predlog.json`: `ph`/`pa`, `cp`, `pg`, `ts`, `dt`.

## 4. Yapılan değişiklikler (bu tur)
- YH-162 denetimi: basket kilit akışı sağlam (yukarıda); değişiklik gerekmedi.
- Boşta modu → YH-163 açıldı (oransız futbol kilidi ≈ 10 gün → ≤ 36 sa); kapı + `lab/yh163_lab.py` 0a838fa ölçümden önce. Ölçüm n 0 → veri bekliyor.
- Koç `--eval`: niyet %99,9, faydalı %99,6, sayfa hatası 0 (dosya geri alındı). Site / APP_V değişmedi. Özet gerekmedi (son özet 23,5 sa önce).

## 5. Ne tutmadı + neden · elenen varsayım
- YH-161 / YH-160 / YH-124 reddedildi: oransız futbolda yürüyen, lig düzeyli kalibrasyon (sıcaklık, beraberlik, güven) gürültüye uyuyor → bu ailede yeni madde açma.
- YH-159 reddedildi: kilitli model canlı iddaa açılışında piyasaya bilgi eklemiyor.
- Elenen: "kapanışta gösterilen 1X2 piyasadan kötü" (+0,002 GA [0,0008, 0,004] ama haftalık işaret karışık); oranlı 1X2'de saf piyasa kazancı +0,0008 → değmez.
- Elenen (bu tur): oranlı futbol kilit ufku — oranlı kilit zaten maça ortanca 2,2 gün kala; `pc` − `p` ΔLL −0,0010 (n 1.389) → değmez. Oransız ≥ 7 gün kilitte `pc` iyi değil (+0,0034) — YH-163 bunu bağımsız veride karara bağlayacak.
- Elenen: basket canlı gösterilen olasılık kalibre; oransız 2,5 Üst topluluk yolunda büyük sapma yok; kolej ev farkı sapması YH-139 kapsamında; Avrupa basket harmanı bk_piyasa kapısında (n 169, GA sıfırı içeriyor).
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez.
- YH-155 dersi: `js/kupo.js` sarmalayıcısı `bestTeamName` sonucunu geri çevirebilir.
- Zaten var / yeniden açma: KG oranı (YH-55/56), oransız sıcaklık (YH-124/125/135), piyasalı beraberlik (YH-39), marj ayıklama (YH-23), gol ailesi (YH-131), Kolej pc (YH-110), kolej fark (YH-118/139), arşiv Platt (YH-143), Rusya (YH-81), basket.json erteleme (YH-146), basket dinlenme (YH-04 gece kapısı).
- `lab/duman.sh` bu ortamda kurulamıyor → 390 px kontrolü Playwright ile. `canli_gt_test.cjs` ve koç `--eval` izlenen dosyaları değiştirir → commit etmeden geri al.

## 6. Sıradaki adım
1. `python3 lab/dongu_durum.py --saat 8`; klon ayrık HEAD'deyse `git checkout -B main origin/main`.
2. 12-19 22:55 UTC geçtiyse 2 günlük ÖZET'i gönder (YH-162 kabulü, YH-163 açılışı, sürüm değişmedi).
3. ≈ 12-24 sonrası `data/bk_predlog.json`'da yeni kilitlerin `dt − ts` ≤ 36 sa olduğunu, kolej kilidinde `zr`, pro kilidinde `cp` göründüğünü doğrula; kilit gelmiyorsa `KILIT_UFUK_SAAT` büyüt.
4. YH-139 ≈ 12-23 tarihi gelince kayıtlı kapıyı koş; öncesinde boşta modu (aday: basket ham model piyasadan MAE +0,78 kötü — gösterilen yol çapayla kapatıyor; çapasız maçlarda pazar dışı iyileştirme).
5. Tur sonunda bu dosyayı yeniden yaz.
