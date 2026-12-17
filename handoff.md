# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-17 00:30 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-17.194

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 37 motor turu, başarısız 0; saglik.json alarm 0; qa_yayin 12-16 18:36 hata 0 (v194 yayın sonrası kontrol bu turda).
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %50,5, piyasaya göre ΔLL +0,0008 durağan; basket isabet %74,1, MAE 12,1, piyasaya göre iyileşiyor.
- YH-142 yayında (v194): kolejde az kayıtlı rakibe karşı fark kayması; 14 gün izleme ≈ 2026-12-31.
- Veri bekleyenler: YH-139 ≈ 12-23, YH-138 ≈ 12-26, YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-128 ≈ 02-15.
- Son ÖZET bildirimi: 2026-12-15 22:56 UTC → sıradaki özet 2026-12-17 20:56 UTC sonrası ilk turda (bu turda gönderilmedi).

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `scripts/basket.py` → `BK_ZAYIF_RAKIP`, `zayif_rakip_hazirla`, `lock_and_grade(..., ZR)` (YH-142; kilitte `zr`, taban = ph − pa − zr)
- `js/core.js` `bkPredict` (`f.zr`, `f.yd`), `js/katmanlar.js` (açıklama satırı)
- `lab/bk_zayif_rakip_lab.py` → `data/bk_zayif_rakip_lab.json` (YH-142 ölçümü)
- `js/core.js` → `bestTeamName` ailesi; `js/kupo.js` satır 13 sarmalayıcı (ad eşleme, YH-151…155)
- `data/basari_trend.json`, `data/saglik.json`, `data/qa_yayin.json`, `data/bk_predlog.json`

## 4. Yapılan değişiklikler (bu tur)
- YH-142 kapısı koşuldu (n 311 / 30 gün): ΔMSE −220,4 [%99 GA −280,8, −156,3], ΔLL −0,0519, ΔBrier −0,0106, isabet %98,1 → %99,0,
  iki yarı / iki lig iyileşme, çizgili pay %0 → geçti.
- Üretim: f70fb02 (dal `yh142-uretim`), birleştirme 5109ff4 [guncelle], update.yml tetiklendi. 390 px hata 0, taşma 0; canli_gt 62 / 0.
- Kuru denemede 897 fikstürden 65'ine kayma (ncaa δ ≈ 13,1, ncaaw ≈ 15,7).

## 5. Ne tutmadı + neden · elenen varsayım
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez.
- Ders (YH-155): `js/kupo.js` sarmalayıcısı `bestTeamName` sonucunu varyant işaretine göre geri çevirir;
  ad eşleme adayında ilk ölçüm "değişen 0" ise önce bu sarmalayıcıyı kontrol et.
- Elenen varsayım: standardize isabet düşüşü model gerilemesi değil, dönem zorluğu (piyasaya göre ΔLL durağan).
- YH-142 izleme notu: üretimde sayaç kilit anındaki kayıtlarla hesaplanır (lab son durumla); küçük fark beklenir.
- `lab/duman.sh` sabit tarayıcı sürümü bu ortamda kurulamıyor → 390 px kontrolü Playwright ile yapılıyor.
- `lab/canli_gt_test.cjs` `lab/_shots/*.png` dosyalarını değiştirir → commit etmeden geri al.

## 6. Sıradaki adım
1. `python3 lab/dongu_durum.py --saat 8`; v194 sonrası qa_yayin hatasız mı bak; `data/bk_predlog.json`'da yeni kilitlerde `zr` alanı yazılıyor mu kontrol et.
2. Alınabilir madde yoksa boşta modu aday fikir: "(K)" adında iki aday kalan durumda tam eşitliğe öncelik; milli takım → kulüp
   eşlemesi (Porto Riko → Porto). Yeni bağımsız veri gerekir (12-17 sonrası fikstür).
3. Özet zamanı geldiyse (2026-12-17 20:56 UTC sonrası) 2 günlük özeti gönder.
4. Tur sonunda bu dosyayı yeniden yaz.
