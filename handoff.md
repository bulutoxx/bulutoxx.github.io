# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-18 06:50 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 35 motor turu bitti (1 sürüyor), başarısız 0; saglik.json alarm 0; qa_yayin 12-17 00:31 hata 0 (o tarihten beri yayın yok).
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %50,6, piyasaya göre ΔLL +0,0008 durağan; basket isabet %74,2, MAE 12,0, piyasaya göre iyileşiyor.
- Veri bekleyenler: YH-139 ≈ 12-23, YH-138 ≈ 12-26, YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-156 ≈ 01-20, YH-158 ≈ 01-20, YH-157 ≈ 01-25, YH-128 ≈ 02-15. YH-142 izleme ≈ 12-31.
- Son ÖZET bildirimi: 2026-12-18 00:55 UTC → sıradaki özet 2026-12-19 22:55 UTC sonrası ilk turda.

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `lab/yh160_lab.py` → `data/yh160_lab.json` (YH-160, reddedildi), `lab/yh159_lab.py` (YH-159, reddedildi), `lab/yh158_lab.py` (YH-158 sayımı)
- `data/isabet_teshis_lab.json` (futbol teşhisi; `guven_kovasi_1x2`, `lig`), `data/bk_piyasa.json` (basket grupları)
- `data/predlog.json`: sonuç `r` = [ev, dep] listesi (`ft` sonuç değil); oranlı satırda `mp` var.

## 4. Yapılan değişiklikler (bu tur)
- Boşta modu → YH-160 açıldı (oransız maçta gösterilen beraberliğe lig başına yürüyen kayma); kapı ce3ec8f2d ölçümden önce.
- Ölçüm aynı tur: n 658 / 38 gün, ΔLL −0,0007 [−0,0072, +0,0053], yarılar −0,0033 / +0,0029, isabet −0,76 puan → reddedildi, üretim değişmedi.
- Site / APP_V değişmedi (yayın yok). Özet gerekmedi.

## 5. Ne tutmadı + neden · elenen varsayım
- YH-160 reddedildi: oransız ligde lig beraberlik sapmaları (nl2, ar2, slv) ileriye taşınmıyor; küçük örneklem gürültüsü. Aynı veride yeniden açma.
- YH-159 reddedildi: kilitli futbol modeli canlı iddaa açılışında piyasaya bilgi eklemiyor. Yeniden açma.
- Elenen: "kapanışta gösterilen 1X2 piyasadan kötü" — haftalık işaret karışık.
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez; bağımsızlık yalnız zamansal.
- YH-155 dersi: `js/kupo.js` sarmalayıcısı `bestTeamName` sonucunu geri çevirebilir.
- Elenen: standardize isabet düşüşü model gerilemesi değil, dönem zorluğu. Futbol genel beraberlik kalibre (0,241 / 0,246).
- Elenen: canlı %70+ KUPO aşırı güveni seçim yanlılığı değil (→ YH-158). Güven kovası ≥ 0,78 aşırı güveni YH-143 / YH-158 kapsamında.
- Zaten var / yeniden açma: KG oranı (YH-55/56), oransız sıcaklık (YH-124/125/135), piyasalı beraberlik (YH-39), Kolej pc (YH-110), arşiv Platt (YH-143), Avrupa basket harmanı, Rusya (YH-81), basket.json erteleme (YH-146).
- `lab/duman.sh` bu ortamda kurulamıyor → 390 px kontrolü Playwright ile. `canli_gt_test.cjs` ve koç `--eval` izlenen dosyaları değiştirir → commit etmeden geri al.

## 6. Sıradaki adım
1. `python3 lab/dongu_durum.py --saat 8`.
2. YH-139 ≈ 12-23 tarihi gelince kayıtlı kapıyı koş; öncesinde boşta modu (yukarıdaki elenenleri açma). Aday alanlar: basket gösterilen isabet (std geriliyor), canlı modül, arayüz açılış ölçümü.
3. `python3 lab/yh158_lab.py` ile YH-158 sayımını ara ara güncelle (çıktıyı yalnız ölçüm turunda commit et).
4. Kolej kilitlerinde `zr`, pro kilitlerinde `cp` görünüyor mu bak.
5. Tur sonunda bu dosyayı yeniden yaz; sıradaki ÖZET 12-19 22:55 UTC sonrası.
