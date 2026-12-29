# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-29 21:30 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 32 motor turu, düzelmemiş başarısız 0; saglik.json alarm 0; qa_yayin 12-17 00:31 hata 0 (site sürümü değişmedi).
- Geliştirme turları: 12-28 06:10 → 12-29 21:30 arası tur yok (≈ 39 sa; beklenen 6 sa).
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi.
- Başarı (son 30 gün): futbol isabet %51,4, LL 0,987, piyasaya göre ΔLL +0,0003 durağan; basket isabet %77,5, MAE 11,86, gösterilen %78,0 / 11,54, piyasaya göre iyileşiyor.
- Veri bekleyenler: YH-133 ≈ 12-31 (gün şartı ≥ 20 gün 12-31'de doluyor), YH-122 ≈ 01-08, YH-164 ≈ 01-14, YH-156 / YH-158 ≈ 01-20, YH-157 / YH-163 / YH-165 ≈ 01-25, YH-128 ≈ 02-15. YH-142 izleme ≈ 12-31; bk_piyasa:pro yeniden sınama 12-31; YH-162 izleme ≈ 01-08.
- Son ÖZET bildirimi: 2026-12-28 06:10 UTC → sıradaki özet 2026-12-30 04:10 UTC sonrası ilk turda (bu tur 46 sa dolmadan).

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `lab/bk_toplam_kayma_lab.py` (YH-133, `BAS = "2026-12-10"`)
- `lab/pazar_m_kal_lab.py` (YH-135; YH-165 ölçümü bunun üstüne yazılacak, sınama d ≥ 12-30)
- `lab/yh152_test.cjs` + `data/yh154_lab.json` (YH-154, kapandı)
- `lab/yh164_lab.py` → `data/yh164_lab.json` (YH-164)
- `scripts/pazar.py` `PZ_KAYIT`, `MODEL_YOLU_KAL`, `fit_platt`; `scripts/basket.py` `KILIT_UFUK_SAAT`, `zr`
- `data/basari_trend.json`, `data/predlog.json` (`r`, `mp`, `pz`, `pzv`), `data/bk_predlog.json`

## 4. Yapılan değişiklikler (bu tur)
- YH-154 ikinci ölçüm (kapı aynen): 12-17 … 12-29 bağımsız 42 ad, değişen 0 → kapandı, karar yok.
- YH-165 açıldı, kapı önce kayıtlı; aynı turda d ≥ 12-30 veri 0 → veri bekliyor ≈ 01-25.
- Kayıt + bu dosya. Site / APP_V değişmedi.

## 5. Ne tutmadı + neden · elenen varsayım
- YH-154 kapandı (karar yok): kısaltma eşleme yalnız ayar kümesinde görülen ~7 ada dokunuyor; bağımsız yeni ad hızı günde ≈ 3 → değişen ≥ 5 hiç oluşmuyor. Ad eşleme fikri açmadan önce bağımsız kümede beklenen değişen sayısını hesapla.
- YH-138 reddedildi: 2,5 Üst kesişim kayması bağımsız veride kazandırmıyor → 2,5 Üst sapma ailesi kapandı (YH-137/138).
- YH-139 reddedildi: kolej fark + sm kalibrasyonu olasılığı iyileştirmiyor → yalnız gösterilen fark YH-164'te bekliyor.
- YH-161 / YH-160 / YH-124 reddedildi: oransız futbolda lig düzeyli kalibrasyon gürültüye uyuyor → bu ailede yeni madde açma (YH-165 lig düzeyli değil, tek kesişim).
- YH-159 reddedildi: kilitli model canlı açılışta piyasaya bilgi eklemiyor.
- Elenen: "kapanışta gösterilen 1X2 piyasadan kötü"; oranlı 1X2 saf piyasa kazancı +0,0008; oranlı futbol kilit ufku (ΔLL −0,0010) → değmez.
- Elenen: futbol lig karışımından arınmış isabet düşüşü model kaynaklı değil — dönem zorluğu.
- Elenen: basket canlı gösterilen olasılık kalibre; oransız 2,5 / 3,5 Üst YH-135 sonrası düzgün.
- Zaten var / yeniden açma: KG oranı (YH-55/56), oransız sıcaklık (YH-124/125/135), piyasalı beraberlik (YH-39), marj (YH-23), gol ailesi (YH-131), Kolej pc (YH-110), kolej fark (YH-118/139), arşiv Platt (YH-143), Rusya (YH-81), basket.json erteleme (YH-146), basket dinlenme (YH-04), 2,5 Üst sapma (YH-137/138), takım adı kısaltma (YH-154).
- `lab/duman.sh` bu ortamda kurulamıyor → 390 px kontrolü Playwright ile. `canli_gt_test.cjs` ve koç `--eval` izlenen dosyaları değiştirir → commit etmeden geri al.
- Klon: `gh repo clone` GraphQL'e takılıyor → `git clone https://github.com/bulutoxx/bulutoxx.github.io.git` kullan.

## 6. Sıradaki adım
1. `git fetch && git checkout -B main origin/main`; `python3 lab/dongu_durum.py --saat 8`.
2. ÖZET zamanı geldiyse (son ÖZET 12-28 06:10) 2 günlük özeti gönder.
3. 12-31 sonrası: YH-133 kayıtlı kapısını koş (`lab/bk_toplam_kayma_lab.py`; n ≥ 1.500, ≥ 20 gün); YH-142 izleme ve bk_piyasa:pro yeniden sınama.
4. Alınabilir madde yoksa boşta modu (elenenleri yeniden açma).
5. Tur sonunda bu dosyayı yeniden yaz.
