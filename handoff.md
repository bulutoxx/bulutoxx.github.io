# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-17 18:45 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 37 motor turu, başarısız 0; saglik.json alarm 0; qa_yayin 12-17 00:31 hata 0.
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %50,6, piyasaya göre ΔLL +0,0008 durağan; basket isabet %74,1, MAE 12,0, piyasaya göre iyileşiyor.
- YH-142 yayında (v194): kolej kilidinde `zr` henüz yok çünkü son kolej kilidi 12-16 00:42Z (yayından önce; kolej ≈ 1 hafta önceden kilitleniyor). İzleme ≈ 2026-12-31.
- Veri bekleyenler: YH-139 ≈ 12-23, YH-138 ≈ 12-26, YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-156 ≈ 01-20, YH-158 ≈ 01-20, YH-157 ≈ 01-25, YH-128 ≈ 02-15.
- Son ÖZET bildirimi: 2026-12-15 22:56 UTC → sıradaki özet 2026-12-17 20:56 UTC sonrası ilk turda (bir sonraki tur).

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `lab/yh158_lab.py` → `data/yh158_lab.json` (YH-158 kapısı; sınama kilit ≥ 12-18), günlük KUPO kilit dosyaları (`fb_70` bacakları p / tuttu; betikte yolu var)
- `data/oxx_karne.json` `fb_70.canli` (z), `data/bk_predlog.json` (`cp`, `pg`, `zr`), `data/bk_piyasa.json`
- `js/core.js` `_btKadin` (YH-156 adayı dal `yh156`), `scripts/basket.py` `BK_ZAYIF_RAKIP` (YH-142)

## 4. Yapılan değişiklikler (bu tur)
- Boşta modu → YH-158 açıldı: canlı %70+ KUPO aşırı güveni (z −2,51; bacak p 0,855 / gerçek 0,763, n 97). Aday: `fb_70` bacağına canlı kilitlerden yürüyen kayma δ (şu an 0,07). Kapı kaydı 1c6d8df (ölçümden önce).
- Ölçüm: kilit ≥ 12-18 bacak n 0 → karar yok, veri bekliyor ≈ 2027-01-20. Betik doğrulaması (teşhis verisi, kapıda sayılmaz): yön tutarlı, GA sıfırı içeriyor.
- Site / APP_V değişmedi (yayın yok).

## 5. Ne tutmadı + neden · elenen varsayım
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez.
- YH-154 dersi: önceden görülen adları dışlayan küme düzenli takımları içermez → bağımsızlık yalnız zamansal.
- YH-155 dersi: `js/kupo.js` sarmalayıcısı `bestTeamName` sonucunu geri çevirebilir; "değişen 0" ise önce onu kontrol et.
- Elenen varsayım: standardize isabet düşüşü model gerilemesi değil, dönem zorluğu (piyasaya göre ΔLL durağan).
- Elenen varsayım: futbol beraberlik eksik tahmini yok (son 30 gün gösterilen 0,241 / gerçek 0,246).
- Elenen varsayım: canlı %70+ KUPO aşırı güveni seçim yanlılığı (model > piyasa bacakları) değil — 104 / 108 bacakta p < 1/oran; düzey kayması, lig / kupa / seçenek kırılımında aynı.
- Kolej çapalı kazanma olasılığı (pc) YH-110'da reddedildi; `bk_piyasa` nokta üstünlüğüne bakıp yeniden açma.
- Arşiv yolunda öneri Platt'ı (YH-143) reddedildi; aynı arşiv verisinde yeniden açma.
- Avrupa grubu (el / ec) harmanı LL'de iyi ama isabet düşürüyor → ayrı madde açma.
- Rusya ligi (dq uyarısı): YH-81 reddedildi; n küçük, şimdilik değmez.
- `lab/duman.sh` sabit tarayıcı sürümü bu ortamda kurulamıyor → 390 px kontrolü Playwright ile.
- `lab/canli_gt_test.cjs` `lab/_shots/*.png`, koç `--eval` `lab/bot_eval.json` dosyasını değiştirir → commit etmeden geri al.

## 6. Sıradaki adım
1. `python3 lab/dongu_durum.py --saat 8`.
2. 2 günlük ÖZET zamanı geldi (12-17 20:56 UTC sonrası): son 48 sa turlarını topla ve bildirimi gönder.
3. YH-139 ≈ 12-23 tarihi gelince kayıtlı kapıyı koş; öncesinde boşta modu. `python3 lab/yh158_lab.py` ile YH-158 sayımını ara ara güncelle (kapı aynen).
4. Kolej kilitlerinde `zr` görünüyor mu bak (yeni kolej kilidi gelince).
5. Tur sonunda bu dosyayı yeniden yaz.
