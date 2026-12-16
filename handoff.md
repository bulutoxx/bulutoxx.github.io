# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-16 18:45 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-16.193

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 39 motor turu, başarısız 0; saglik.json alarm 0; qa_yayin 06:35 hata 0 (v193 yayın sonrası kontrol bu turda).
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %50,5 (önceki %54,0), piyasaya göre ΔLL +0,0008 durağan;
  basket isabet %74,1 (önceki %78,0), MAE 12,11 (önceki 17,26), piyasaya göre iyileşiyor.
- Alınabilir madde yok. Veri bekleyenler: YH-142 ≈ 12-17, YH-139 ≈ 12-23, YH-138 ≈ 12-26,
  YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-128 ≈ 02-15.
- Son ÖZET bildirimi: 2026-12-15 22:56 UTC → sıradaki özet ≈ 2026-12-17 20:56 UTC sonrası ilk turda.

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `js/core.js` → `bestTeamName`, `_btMakul`, `_btUlkeYedekRet`, `_btCelisRet`, `_btKadin` (takım adı eşleme, YH-151…155)
- `js/kupo.js` satır 13: `bestTeamName` sarmalayıcısı (VAR varyant koruması; "(K)" + kadın ligi istisnası YH-155)
- `lab/yh152_test.cjs` (taban 8766 / aday 8767 ad eşleme ölçümü), `data/yh153_lab.json`, `data/yh154_lab.json`, `data/yh155_lab.json`
- `data/basari_trend.json`, `data/saglik.json`, `data/qa_yayin.json`, `data/fixtures.json` (git geçmişi 2026-10-23'ten beri)

## 4. Yapılan değişiklikler (bu tur)
- YH-155 açıldı: "(K)" ekli kadın takımı yalnız kadın ligi takımına eşlenir. Kapı 75617a65e'de önceden kayıtlı.
- Aday be19647a4 + 6be6879d7 (kupo.js VAR istisnası), birleştirme 76dfb155b, yayın dcc77abed (v2026-12-16.193).
- Ölçüm: bağımsız 4.713 ad'da değişen 8, 8 / 8 doğru; "(K)" dışı değişen 0; koç faydalı %99 = taban; 390 px temiz; canli_gt 62 / 0.

## 5. Ne tutmadı + neden · elenen varsayım
- YH-154 kapı (0) tutmadı: bağımsız kümede değişen ad 0 < 5 → karar yok (≈ 12-30). Kapı gevşetilmez.
- Ders (YH-155): `js/kupo.js` sarmalayıcısı `bestTeamName` sonucunu varyant işaretine göre geri çevirir;
  ad eşleme adayında ilk ölçüm "değişen 0" ise önce bu sarmalayıcıyı kontrol et.
- Elenen varsayım: standardize isabet düşüşü model gerilemesi değil, dönem zorluğu (piyasaya göre ΔLL durağan).
- `lab/duman.sh` sabit tarayıcı sürümü bu ortamda kurulamıyor → 390 px kontrolü Playwright ile yapılıyor.
- `lab/canli_gt_test.cjs` `lab/_shots/*.png` dosyalarını değiştirir → commit etmeden geri al.

## 6. Sıradaki adım
1. `python3 lab/dongu_durum.py --saat 8`; v193 sonrası qa_yayin hatasız mı bak; YH-142 tarihi geldiyse kayıtlı kapısını koş (n ≥ 300 / 30 gün).
2. Değilse boşta modu aday fikir: "(K)" adında genel kelime atılınca iki aday kalan durumda (Manchester City (K)) tam eşitliğe
   öncelik; milli takım → kulüp eşlemesi (Porto Riko → Porto). Yeni bağımsız veri gerekir (12-17 sonrası fikstür).
3. Özet zamanı geldiyse (son ÖZET 46 sa'ten eski) 2 günlük özeti gönder.
4. Tur sonunda bu dosyayı yeniden yaz.
