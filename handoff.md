# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-17 06:45 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 36 motor turu, başarısız 0; saglik.json alarm 0; qa_yayin 12-17 00:31 hata 0 (v194 yayın sonrası temiz).
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %50,5, piyasaya göre ΔLL +0,0008 durağan; basket isabet %74,1, MAE 12,1, piyasaya göre iyileşiyor.
- YH-142 yayında (v194): fikstürde `zr` yazılıyor; v194 sonrası 8 yeni kilidin hepsi pro → kolej kilidinde `zr` henüz görülmedi. İzleme ≈ 2026-12-31.
- Veri bekleyenler: YH-139 ≈ 12-23, YH-138 ≈ 12-26, YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-156 ≈ 01-20, YH-128 ≈ 02-15.
- Son ÖZET bildirimi: 2026-12-15 22:56 UTC → sıradaki özet 2026-12-17 20:56 UTC sonrası ilk turda.

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `js/core.js` `_btKadin` (YH-155; YH-156 adayı dal `yh156`, tek satır: iki aday kalırsa tam ad eşitliği)
- `lab/yh152_test.cjs <adlar.json> <çıktı.json>` (taban 8766 = main yayın kopyası, aday 8767 = dal kopyası; `lab/yayin_listesi.py kur`)
- `scripts/basket.py` `BK_ZAYIF_RAKIP` / `zayif_rakip_hazirla` (YH-142), `data/bk_predlog.json` (`zr` alanı)
- `lab/isabet_teshis.py` → `data/isabet_teshis_lab.json` (bu tur yenilendi), `data/basari_trend.json`, `data/saglik.json`, `data/qa_yayin.json`

## 4. Yapılan değişiklikler (bu tur)
- Boşta modu → YH-156 açıldı: kapı kaydı f1ddf1f (ölçümden önce), aday bece218 (dal `yh156`, `_btKadin` tam eşitlik önceliği).
- Kısmi ölçüm: 12-17 fikstüründe "(K)" adı 0 → değişen 0, "(K)" dışı değişen 0, sayfa hatası 0 → karar yok, veri bekliyor.
  Bilgi (sentetik): Manchester City (K) / Manchester United (K) → WSL takımları; diğerleri değişmedi.
- `data/isabet_teshis_lab.json` yenilendi (11-17 → son 30 gün): oranlı gösterilen 1X2 LL 1,0076 / piyasa 1,0068; beraberlik kalibre.
- Site / APP_V değişmedi (yayın yok).

## 5. Ne tutmadı + neden · elenen varsayım
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez.
- YH-154 dersi: önceden görülen adları dışlayan küme düzenli takımları içermez → YH-156'da bağımsızlık yalnız zamansal.
- YH-155 dersi: `js/kupo.js` sarmalayıcısı `bestTeamName` sonucunu varyant işaretine göre geri çevirebilir; ilk ölçüm "değişen 0" ise önce onu kontrol et (YH-156'da engel değil).
- Elenen varsayım: standardize isabet düşüşü model gerilemesi değil, dönem zorluğu (piyasaya göre ΔLL durağan).
- Elenen varsayım (bu tur): futbol beraberlik eksik tahmini yok (son 30 gün oranlı gösterilen 0,241 / gerçek 0,246; 12-a dilimindeki 0,276 gürültü).
- Rusya ligi (dq uyarısı): YH-81 reddedildi; oransız maçları küçük ağırlıkla katan fikir ancak 11-08 sonrası bağımsız veriyle ve ESPN sondası (iş akışı) ile açılabilir — n küçük (≈ 30), şimdilik değmez.
- `lab/duman.sh` sabit tarayıcı sürümü bu ortamda kurulamıyor → 390 px kontrolü Playwright ile.
- `lab/canli_gt_test.cjs` `lab/_shots/*.png`, koç `--eval` `lab/bot_eval.json` dosyasını değiştirir → commit etmeden geri al.

## 6. Sıradaki adım
1. `python3 lab/dongu_durum.py --saat 8`; kolej kilitlerinde `zr` alanı görünmeye başladı mı bak (`data/bk_predlog.json`, lg ncaa / ncaaw).
2. Özet zamanı geldiyse (2026-12-17 20:56 UTC sonrası) 2 günlük özeti gönder.
3. YH-139 ≈ 12-23 tarihi gelince kayıtlı kapıyı koş; öncesinde boşta modu. YH-156 için yeni fikstür sürümlerinde "(K)" adı birikince ölç
   (her gün son `data/fixtures.json` sürümü, 12-17 ve sonrası; değişen ≥ 3 gerekir).
4. Tur sonunda bu dosyayı yeniden yaz.
