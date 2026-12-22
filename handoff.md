# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-22 22:40 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- ⚠️ Geliştirme turları 12-19 00:30 → 12-22 22:40 arası hiç çalışmadı (≈ 94 sa boşluk); motor iş akışları bu sürede kesintisiz ve başarılıydı.
- Sağlık temiz: 8 sa'te 35 motor turu bitti, düzelmemiş başarısız 0; saglik.json 12-22 21:15 alarm 0; qa_yayin 12-17 00:31 hata 0 (site sürümü değişmedi).
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %51,4, LL 0,988, piyasaya göre ΔLL −0,0000 durağan; basket isabet %74,5, MAE 12,07 (önceki 30 gün 16,03), gösterilen %75,3 / 11,74, piyasaya göre iyileşiyor.
- YH-162 (basket kilit ≤ 36 sa) çalışıyor: 12-18 sonrası 12 yeni kilit, maça 15,9–34,6 sa kala. Eski kuralla 7 gün önceden kilitlenmiş maçlar ≈ 12-25'e kadar bitiyor; sonra tüm kilitler yeni kuralla. İzleme ≈ 2027-01-08.
- Veri bekleyenler: YH-138 ≈ 12-26, YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-156 ≈ 01-20, YH-158 ≈ 01-20, YH-157 ≈ 01-25, YH-163 ≈ 01-25, YH-128 ≈ 02-15. YH-142 izleme ≈ 12-31; bk_piyasa:pro yeniden sınama 12-31. YH-135 14 gün izlemesi ≈ 12-23 doldu.
- Son ÖZET bildirimi: 2026-12-22 22:40 UTC → sıradaki özet 2026-12-24 20:40 UTC sonrası ilk turda.

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `lab/bk_fark_sm_lab.py` → `data/bk_fark_sm_lab.json` (YH-139, kapanmış)
- `lab/yh163_lab.py` → `data/yh163_lab.json`; `lab/yh162_lab.py` + `.github/workflows/yh162-lab.yml` (yalnız elle)
- `scripts/basket.py` `KILIT_UFUK_SAAT` (YH-162), `zayif_rakip_hazirla` / `zr` (YH-142), `lock_and_grade`; `scripts/update.py` `kapanis_kilidi`, `acilis_sunulan`
- `data/basari_trend.json`, `data/bk_piyasa.json`, `data/isabet_teshis_lab.json`
- `data/predlog.json`: sonuç `r` = [ev, dep]; `mp` oranlı; `pc` kapanış. `data/bk_predlog.json`: `ph`/`pa`, `cp`, `zr`, `ts`, `dt`.

## 4. Yapılan değişiklikler (bu tur)
- YH-139 kayıtlı kapı koşuldu (n 1.501 / 18 gün): ΔLL +0,00065 [%99 GA −0,0046, +0,0051], ΔMSE −17,0, ΔMAE −0,29, ΔBrier +0,0009 → reddedildi; üretim değişmedi.
- YH-162 denetimi: yeni kilitler ≤ 36 sa ✓; `zr` henüz kilitte yok (zr'li 3 fikstür eski kuralla önceden kilitliydi) → hata değil.
- Kayıt + bu dosya + 2 günlük ÖZET bildirimi. Site / APP_V değişmedi.

## 5. Ne tutmadı + neden · elenen varsayım
- YH-139 reddedildi: kolej fark + sm birlikte kalibrasyon nokta tahmini iyileştiriyor (MSE −17, MAE −0,29) ama kazanma olasılığını iyileştirmiyor (YH-118 ile aynı desen). Aday fikir: yalnız gösterilen fark (MAE) için, olasılığa dokunmayan madde — yalnız d ≥ 12-23 bağımsız veride; NCAA'da `cp` çapası zaten farkı düzeltiyor, kazanç çapasız maçlarla sınırlı olabilir.
- YH-161 / YH-160 / YH-124 reddedildi: oransız futbolda lig düzeyli kalibrasyon gürültüye uyuyor → bu ailede yeni madde açma.
- YH-159 reddedildi: kilitli model canlı açılışta piyasaya bilgi eklemiyor.
- Elenen: "kapanışta gösterilen 1X2 piyasadan kötü"; oranlı 1X2'de saf piyasa kazancı +0,0008 → değmez; oranlı futbol kilit ufku (`pc` − `p` ΔLL −0,0010) → değmez.
- Elenen: basket canlı gösterilen olasılık kalibre; oransız 2,5 Üst topluluk yolunda sapma yok; Avrupa basket harmanı bk_piyasa kapısında.
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez.
- YH-155 dersi: `js/kupo.js` sarmalayıcısı `bestTeamName` sonucunu geri çevirebilir.
- Zaten var / yeniden açma: KG oranı (YH-55/56), oransız sıcaklık (YH-124/125/135), piyasalı beraberlik (YH-39), marj (YH-23), gol ailesi (YH-131), Kolej pc (YH-110), kolej fark (YH-118/139), arşiv Platt (YH-143), Rusya (YH-81), basket.json erteleme (YH-146), basket dinlenme (YH-04).
- `lab/duman.sh` bu ortamda kurulamıyor → 390 px kontrolü Playwright ile. `canli_gt_test.cjs` ve koç `--eval` izlenen dosyaları değiştirir → commit etmeden geri al.
- Klon eski olabilir: ilk iş `git fetch && git checkout -B main origin/main`.

## 6. Sıradaki adım
1. `git fetch && git checkout -B main origin/main`; `python3 lab/dongu_durum.py --saat 8`.
2. YH-135 izleme süresi doldu (≈ 12-23): oransız 1,5 Üst / 3,5 Üst / KG Var yayın sonrası ΔLL'ye bak, Durum'u "izleme tamam" ya da geri alma ile kapat.
3. ≈ 12-26 sonrası kolej kilitlerinde `zr` göründüğünü doğrula (fikstürde `zr`'li maç kilitlenince); görünmezse `lock_and_grade` 533–538 satırlarını incele.
4. YH-138 ≈ 12-26 tarihi gelince kayıtlı kapıyı koş (`lab/ou_sapma_lab.py --bas 2026-12-10`); öncesinde boşta modu.
5. Tur sonunda bu dosyayı yeniden yaz.
