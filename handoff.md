# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-28 06:10 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- ⚠️ Geliştirme turları yine aksadı: 12-22 22:40 → 12-28 06:10 arası tur yok (≈ 127 sa). Motor iş akışları kesintisiz ve başarılı.
- Sağlık temiz: 8 sa'te 36 motor turu, düzelmemiş başarısız 0; saglik.json alarm 0; qa_yayin 12-17 00:31 hata 0 (site sürümü değişmedi).
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi.
- Başarı (son 30 gün): futbol isabet %51,5, LL 0,988, piyasaya göre ΔLL −0,0000 durağan; basket isabet %76,2, MAE 11,89 (önceki 15,59), gösterilen %77,0 / 11,55, piyasaya göre iyileşiyor.
- Veri bekleyenler: YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-164 ≈ 01-14, YH-156 / YH-158 ≈ 01-20, YH-157 / YH-163 ≈ 01-25, YH-128 ≈ 02-15. YH-142 izleme ≈ 12-31; bk_piyasa:pro yeniden sınama 12-31; YH-162 izleme ≈ 01-08.
- Son ÖZET bildirimi: 2026-12-28 06:10 UTC → sıradaki özet 2026-12-30 04:10 UTC sonrası ilk turda.

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `lab/yh164_lab.py` → `data/yh164_lab.json` (YH-164; taban `lab/basari_izle.py` `bk_gosterilen`)
- `lab/ou_sapma_lab.py --bas 2026-12-10` → `data/ou_sapma_lab_yh138.json` (YH-138, kapandı)
- `lab/bk_fark_sm_lab.py` (YH-139), `lab/yh163_lab.py`, `lab/yh162_lab.py`
- `scripts/basket.py` `KILIT_UFUK_SAAT`, `zr`, `lock_and_grade`; `scripts/pazar.py` `PZ_KAYIT` (pz sırası), `MODEL_YOLU_KAL`
- `data/basari_trend.json`, `data/bk_piyasa.json`, `data/predlog.json` (`r` = [ev, dep], `mp`, `pc`, `pz` liste), `data/bk_predlog.json` (`ph`/`pa`, `cp`, `zr`)

## 4. Yapılan değişiklikler (bu tur)
- YH-138 kayıtlı kapı koşuldu: n 542 / 16 gün, ΔLL +0,00088 [GA −0,0047, +0,0058] → reddedildi.
- YH-135 izleme kapatıldı (zarar izi yok, yayında). YH-162: kolej kilitlerinde `zr` görünüyor ✓.
- YH-164 açıldı, kapı önce kayıtlı (6d2395f), aynı turda koşuldu: n 11 / 3 gün → veri bekliyor.
- Kayıt + bu dosya + 2 günlük ÖZET bildirimi. Site / APP_V değişmedi.

## 5. Ne tutmadı + neden · elenen varsayım
- YH-138 reddedildi: bağımsız veride de 2,5 Üst kesişim kayması kazandırmıyor (ilk yarı kötü, aday piyasadan kötü) → 2,5 Üst sapma ailesi kapandı (YH-137/138).
- YH-139 reddedildi: kolej fark + sm kalibrasyonu MAE'yi iyileştiriyor ama olasılığı iyileştirmiyor → yalnız gösterilen fark YH-164'te bekliyor.
- YH-161 / YH-160 / YH-124 reddedildi: oransız futbolda lig düzeyli kalibrasyon gürültüye uyuyor → bu ailede yeni madde açma.
- YH-159 reddedildi: kilitli model canlı açılışta piyasaya bilgi eklemiyor.
- Elenen: "kapanışta gösterilen 1X2 piyasadan kötü"; oranlı 1X2 saf piyasa kazancı +0,0008; oranlı futbol kilit ufku (ΔLL −0,0010) → değmez.
- Elenen: futbol lig karışımından arınmış isabet düşüşü (−1,2 puan) model kaynaklı değil — piyasaya göre fark aynı, dönem zorluğu.
- Elenen: basket canlı gösterilen olasılık kalibre; oransız 2,5 Üst topluluk yolunda sapma yok.
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez.
- YH-135 izleme notu: yayın sonrası oransız 1,5 Üst ortalama p 0,776 / gerçek 0,726 (n 186, küçük) — yeni veride aşırı tahmin sürerse ayrı madde düşünülebilir, şimdilik kanıt zayıf.
- Zaten var / yeniden açma: KG oranı (YH-55/56), oransız sıcaklık (YH-124/125/135), piyasalı beraberlik (YH-39), marj (YH-23), gol ailesi (YH-131), Kolej pc (YH-110), kolej fark (YH-118/139), arşiv Platt (YH-143), Rusya (YH-81), basket.json erteleme (YH-146), basket dinlenme (YH-04), 2,5 Üst sapma (YH-137/138).
- `lab/duman.sh` bu ortamda kurulamıyor → 390 px kontrolü Playwright ile. `canli_gt_test.cjs` ve koç `--eval` izlenen dosyaları değiştirir → commit etmeden geri al.
- Klon: `gh repo clone` GraphQL'e takılıyor → `git clone https://github.com/bulutoxx/bulutoxx.github.io.git` kullan.

## 6. Sıradaki adım
1. `git fetch && git checkout -B main origin/main`; `python3 lab/dongu_durum.py --saat 8`.
2. ≈ 12-30 sonrası YH-133 ve YH-154 kayıtlı kapılarını koş (n şartı tutmazsa yalnız yeni ≈ tarih).
3. 12-31: YH-142 izleme ve bk_piyasa:pro yeniden sınama.
4. Alınabilir madde yoksa boşta modu (elenenleri yeniden açma).
5. Tur sonunda bu dosyayı yeniden yaz.
