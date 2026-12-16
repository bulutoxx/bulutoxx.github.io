# OXXai — oturum devri (handoff)

Son güncelleme: 2026-12-16 12:40 UTC · otomasyon turu (6 saatte bir) · sürüm v2026-12-16.192

## 1. Hedef
Dünyanın en iyi tahmin sitesi: sürekli akıllanan, masaüstüne bağımlı olmayan otonom sistem. Her tur:
sağlık → yol haritasında sıradaki madde (yoksa boşta modu: kanıtı en güçlü tek yeni madde, kapı ölçümden önce) →
yayın → kayıt → 2 günde bir özet bildirimi. Ölçüt: piyasaya göre ΔLL (futbol), MAE ve isabet (basket).

## 2. Son durum
- Sağlık temiz: 8 sa'te 36 motor turu, başarısız 0; saglik.json alarm 0; qa_yayin 06:35 hata 0.
- At iş akışları (`at-canli.yml`, `at-lab.yml`) elle kapalı → YH-44 kullanıcı eylemi bekliyor.
- Başarı (son 30 gün): futbol isabet %50,7 (önceki %53,9), piyasaya göre ΔLL +0,0008 durağan;
  basket isabet %74,1 (önceki %77,8), MAE 12,14 (önceki 17,30), piyasaya göre iyileşiyor.
- Alınabilir madde yok. Veri bekleyenler: YH-142 ≈ 12-17, YH-139 ≈ 12-23, YH-138 ≈ 12-26,
  YH-133 ≈ 12-30, YH-154 ≈ 12-30, YH-122 ≈ 01-08, YH-128 ≈ 02-15.
- Son ÖZET bildirimi: 2026-12-15 22:56 UTC → sıradaki özet ≈ 2026-12-17 20:56 UTC sonrası ilk turda.

## 3. İlgili dosyalar
- `lab/dongu_durum.py` (ilk komut, `--saat 8`), `lab/YOL_HARITASI.md` (kurallar 1–9, maddeler), `lab/DONGU_KAYDI.md` (tur satırları)
- `js/core.js` → `bestTeamName`, `_btMakul`, `_btUlkeYedekRet`, `_btCelisRet` (takım adı eşleme, YH-151…153)
- `lab/yh152_test.cjs` (taban 8766 / aday 8767 ad eşleme ölçümü), `data/yh153_lab.json`, `data/yh154_lab.json`
- `data/basari_trend.json`, `data/saglik.json`, `data/qa_yayin.json`, `data/fixtures.json` (git geçmişi 2026-10-23'ten beri)

## 4. Yapılan değişiklikler (bu tur)
- YH-154 açıldı: kısaltma eşdeğerliği (`_btKisaltma`: utd ~ united, weds ~ wednesday). Kapı 2043d29f5'te önceden kayıtlı.
- Aday 2cd65cb60, dal `yh154` (main'e alınmadı). Ölçüm `data/yh154_lab.json`; tur satırı DONGU_KAYDI'nda (7ccb64ec1).
- Site / APP_V değişmedi.

## 5. Ne tutmadı + neden · elenen varsayım
- YH-154 kapı (0) tutmadı: bağımsız kümede (11-20…12-16, 330 yeni ad) değişen ad 0 < 5 → karar yok.
  Neden: bağımsız küme önceki dönemde görülen adları dışlıyor; düzenli oynayan takımlar (Dundee Utd vb.) hep ayar kümesinde kalıyor.
  Ayar kümesinde 7 değişim, 6'sı doğru görünüyor (Adelaide Utd → kadın takımı şüpheli). 12-30'da da değişen < 5 olabilir; kapı gevşetilmez.
- Elenen varsayım: standardize isabet düşüşü model gerilemesi değil, dönem zorluğu (piyasaya göre ΔLL durağan).
- `lab/duman.sh` sabit tarayıcı sürümü bu ortamda kurulamıyor → 390 px kontrolü Playwright ile yapılıyor.

## 6. Sıradaki adım
1. `python3 lab/dongu_durum.py --saat 8`; YH-142 tarihi geldiyse kayıtlı kapısını koş (n ≥ 300 / 30 gün şartı).
2. Değilse boşta modu: kalan yanlış eşlemelerden kadın ligi ("Women" lig adı) ve milli takım → kulüp eşlemesi
   (Porto Riko → Porto, Aruba → Inca Aruba) aday fikir; yeni bağımsız veri gerekir (12-17 sonrası fikstür).
3. Özet zamanı geldiyse (son ÖZET 46 sa'ten eski) 2 günlük özeti gönder.
4. Tur sonunda bu dosyayı yeniden yaz.
