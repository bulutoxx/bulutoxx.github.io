# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-18 00:55 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 37 motor turu, başarısız 0; saglik.json alarm 0; qa_yayin 12-17 00:31 hata 0 (o tarihten beri yayın yok).
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %50,6, piyasaya göre ΔLL +0,0008 durağan; basket isabet %74,2, MAE 12,0, piyasaya göre iyileşiyor.
- Basket pro grubu (NBA / NBL) 12-16 21:12'de sürekli deneyle piyasa yoluna alındı (`params.bk_piyasa.pro = true`); `cp` o andan sonraki kilitlerde.
- Veri bekleyenler: YH-139 ≈ 12-23, YH-138 ≈ 12-26, YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-156 ≈ 01-20, YH-158 ≈ 01-20, YH-157 ≈ 01-25, YH-128 ≈ 02-15. YH-142 izleme ≈ 12-31.
- Son ÖZET bildirimi: 2026-12-18 00:55 UTC → sıradaki özet 2026-12-19 22:55 UTC sonrası ilk turda.

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `lab/yh159_lab.py` → `data/yh159_lab.json` (YH-159, reddedildi), `lab/yh158_lab.py` → `data/yh158_lab.json` (YH-158 sayımı)
- `data/isabet_teshis_lab.json` (futbol teşhisi), `data/bk_piyasa.json` (basket grupları), `data/oxx_ayar.json` `params.bk_piyasa`
- `scripts/update.py` `kapanis_kilidi` / `sunulan_olasilik` (ps / psc nasıl üretiliyor)

## 4. Yapılan değişiklikler (bu tur)
- Boşta modu → YH-159 açıldı (oranlı 1X2'ye model Benter harmanı, yürüyen a/b); kapı ccdcea364 ölçümden önce.
- Ölçüm aynı tur: n 1.366 / 37 gün, ΔLL +0,0034 [+0,0008, +0,0063], iki yarı da kötü → reddedildi, üretim değişmedi.
- 2 günlük ÖZET gönderildi. Site / APP_V değişmedi (yayın yok).

## 5. Ne tutmadı + neden · elenen varsayım
- YH-159 reddedildi: kilitli futbol modeli canlı iddaa açılışında piyasaya bilgi eklemiyor; yürüyen ağırlık geçmişe aşırı uyuyor. Aynı veride yeniden açma.
- Elenen: "kapanışta gösterilen 1X2 piyasadan kötü" — son 30 gün +0,0020 anlamlı ama haftalık işaret karışık (−0,006 … +0,007).
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez.
- YH-154 dersi: önceden görülen adları dışlayan küme düzenli takımları içermez → bağımsızlık yalnız zamansal.
- YH-155 dersi: `js/kupo.js` sarmalayıcısı `bestTeamName` sonucunu geri çevirebilir; "değişen 0" ise önce onu kontrol et.
- Elenen: standardize isabet düşüşü model gerilemesi değil, dönem zorluğu (piyasaya göre ΔLL durağan).
- Elenen: futbol beraberlik eksik tahmini yok (gösterilen 0,241 / gerçek 0,246).
- Elenen: canlı %70+ KUPO aşırı güveni seçim yanlılığı değil (düzey kayması → YH-158).
- Kolej pc (YH-110), arşiv Platt (YH-143), Avrupa basket harmanı (isabet düşürüyor; motorun kendi kapısı izliyor), Rusya (YH-81), basket.json erteleme (YH-146) → yeniden açma.
- Koç `--eval` kalan "faydasız" yanıtlar oranı henüz açılmamış maçlar (doğru davranış), madde değil.
- `lab/duman.sh` bu ortamda kurulamıyor → 390 px kontrolü Playwright ile. `canli_gt_test.cjs` ve koç `--eval` izlenen dosyaları değiştirir → commit etmeden geri al.

## 6. Sıradaki adım
1. `python3 lab/dongu_durum.py --saat 8`.
2. YH-139 ≈ 12-23 tarihi gelince kayıtlı kapıyı koş; öncesinde boşta modu (yukarıdaki elenenleri açma).
3. `python3 lab/yh158_lab.py` ile YH-158 sayımını ara ara güncelle (kapı aynen; çıktı dosyasını yalnız ölçüm turunda commit et).
4. Kolej kilitlerinde `zr`, pro kilitlerinde `cp` görünüyor mu bak.
5. Tur sonunda bu dosyayı yeniden yaz; sıradaki ÖZET 12-19 22:55 UTC sonrası.
