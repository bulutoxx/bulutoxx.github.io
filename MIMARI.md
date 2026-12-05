# OXXai mimarisi

Tamamen GitHub üzerinde, ücretsiz ve insan müdahalesi olmadan çalışan, kendini ölçüp geliştiren bir tahmin sistemi.
Hiçbir yapay zekâ servisine (Claude vb.) bağlı değildir; tüm botlar GitHub Actions'ta çalışan Python/Node betikleridir.

## Katmanlar

```
 Kaynaklar (ücretsiz, herkese açık)          Botlar (GitHub Actions)                     Çıktı (data/*.json)            Uygulama (GitHub Pages)
 ───────────────────────────────            ───────────────────────────                 ─────────────────────          ────────────────────────
 football-data.co.uk  ─┐                    🧠 Motor          her saat :17               season, model, fixtures        Bülten · Canlı · Power Now
 ESPN (lig + kupa)     ├──────────────────▶ 🗂️ Toplayıcı      her saat (motordan sonra)   archive/*, daily               Sonuçlar · Kupon · Motor
 iddaa.com (bülten,    │                    ⏱️ Canlı kayıt     5 dakikada bir (iş içi döngü) archive/live/*, health       (tarayıcı canlı skor ve
   canlı, sonuçlar)    │                    🛡️ Bekçi           15 dakikada bir             health                          canlı oranları doğrudan
 EuroLeague            ┘                    🔬 Araştırmacı     her gece 03:07 UTC          research                        iddaa'dan okur)
 PyPI (penaltyblog)  ──────────────────────▶📊 Analist         her gece                    analyst
 football-data (eski sezonlar) ────────────▶🗄️ Derin arşiv     her gece (bir kez indirir)  derin/*
                                            🛟 Koruyucu        her gece                    changes, rollback
                                            🧹 Denetçi         her gece                    dq
                                            🎨 Kalite          her gece                    qa, qa/*.jpg
                                            💬 Sohbet koçu     her gece (kaliteden sonra)  bot_kb, bot_coach, bot_tests
                                            🧪 Laboratuvar     her pazar 02:41 UTC         auto_lab
                                            🤖 Robot arenası   her pazar (laboratuvarla)   arena
```

## Altın kurallar

1. **Kanıtsız değişiklik yok.** Her otomatik değişiklik önce eski veride öğrenilir, sonra hiç görmediği yeni veride sınanır
   (motor: son %30; laboratuvar: iki sezon; analist/araştırmacı: arşivin iki yarısı). Geçemeyen uygulanmaz.
2. **Uygulanan değişiklik izlenir.** Koruyucu, değişiklikten önceki ve sonraki 14 günün kilitli önerilerini karşılaştırır;
   isabet belirgin düşerse (Brier +0,01) 14 gün boyunca önceki yapılandırmaya döner.
3. **Tahminler maçtan önce kilitlenir.** Toplayıcı ve canlı kayıt, sonradan değiştirilemeyen kayıt tutar; tüm isabet raporları bu kayıtlardan gelir.
4. **Hata sistemi durdurmaz.** Her bot kendi adımında çalışır; biri hata verirse diğerleri ve yayın devam eder.
   Motor hatası `data/engine_error.txt`'e yazılır; sorunlar ve gelişmeler e-posta/bildirim yerine uygulama içinde gösterilir (Motor sayfası, ana ekran uyarısı, Gelişim günlüğü).
5. **Gizlilik ve lisans.** Depoya anahtar/şifre yazılmaz (denetçi her gün tarar); ham ücretli veri yayınlanmaz;
   açık kaynak bileşenler yalnız uygun lisanslı (penaltyblog: MIT) ve laboratuvarda yarıştırılarak kullanılır.
6. **Ücretsiz kalır.** Depo herkese açık olduğundan GitHub Actions ve Pages ücretsizdir; ücretli API gerekmez.

## ⏸️ At bölümü kapalı (v152, 2026-10-31) — geri alınabilir

**At yarışı bölümü şu an KAPALI.** Açık sonuç/program aynası 27.10.2026'dan beri güncellenmiyor; kullanıcı kararıyla gizlendi.
Kod (js/at*.js, lab/at/), iş akışı dosyaları ve geçmiş at verisi (data/at/) depoda duruyor; hiçbir şey silinmedi.

- **Bayrak:** `data/ozellik.json` → `"at": false`. Dosya gelmezse (ağ hatası / yok) varsayılan da kapalı.
- **Uygulama:** `js/baslangic.js` `ozellik-v152` (en erken katman): `<html class="at-kapali">` (index.html'de de yazılı) + stil-bas'taki
  kurallar At düğmesi, menü girişi, #v-at, hatırlatma şeridi, Ayarlar'daki at satırları/sesleri, güvenilirlik "At" sekmesi,
  at KUPO paylaş panellerini gizler; `data/at/…` ve `data/oxx_kupon/at/…` istekleri ağa çıkmaz (404 + `null`); localStorage
  `bx-kuponlar` okunurken `spor:"at"` KUPO'lar listeden çıkar, yazılırken diskteki at KUPO'ları geri eklenir (**silinmez**).
  `js/katmanlar.js` `at-kapali-v152`: `showSport("at")`/`goView("at")`/`#at…` → Bülten; OXXai at sorularına "bölüm kapalı" der.
  At paketleri yüklenmeye devam eder (global bağımlılık zinciri bozulmasın); veri gelmediği için hiçbir şey çizmez.
- **İş akışları:** `at-canli.yml`, `at-lab.yml` GitHub'da devre dışı (dosyalar depoda). Kurtarıcı bayrak kapalıyken bu ikisini izlemez/tetiklemez,
  at tazeliği ve at kaynak gecikmesi alarm sayılmaz. `lab/qa.mjs` at ekranları yerine `at_kapali` denetimi yapar.
  Yol haritasında `· at ·` maddeleri "beklemede".
- **Nöbetçi:** `lab/at/nobetci.py` (auto-lab.yml, günde bir): aynanın HEAD karması değişirse `data/saglik/at-kaynak.json` → `at_kaynak_dondu: <tarih>`.
  Yalnız yazar, hiçbir şeyi tetiklemez.
- **Geri açmak:** (1) `data/ozellik.json` → `"at": true`; (2) `gh api -X PUT repos/bulutoxx/bulutoxx.github.io/actions/workflows/at-canli.yml/enable`
  ve aynısı `at-lab.yml` için; (3) yol haritasındaki at maddelerini önceki durumlarına döndür. Uygulama kodu değişmeden eski hâline döner
  (bayrak true iken katmanlar hiçbir şey yapmaz; gizlenen at KUPO'ları geri gelir).

## Yanılma payını düşürme ilkeleri

Futbolda tek maçın sonucu doğası gereği belirsizdir; hiçbir model her maçı bilemez. Yanılma payı şu dört yolla düşük tutulur:

1. **Doğru referans:** Bahis piyasası en güçlü tek tahmincidir. Robot arenası her hafta beş bağımsız robotu
   (piyasa, Poisson, Elo, form, momentum) ve onları birleştiren öğrenen konseyi piyasaya karşı yarıştırır.
   İlk ölçümde (5.657 maç, iki sezon) konsey ağırlığın tamamını piyasaya verdi: diğer robotlar piyasaya bilgi eklemiyor.
   Sistem bu yüzden piyasa + kalibrasyon üzerine kuruludur. Konsey bir pazarda iki sezonda da piyasayı geçerse onay beklemeden devreye girer (scripts/konsey.py yaklaşan maçlara konsey olasılığını ekler); koruyucu sonrasını izler.
2. **Kalibrasyon:** Gösterilen yüzde, geçmişte o güvendeki önerilerin gerçek tutma oranına göre düzeltilir
   (maç öncesi: 9.000+ maç; canlı: kilitli canlı seçimler; lig bazında: analist).
   Maç öncesi ayarlar (calT keskinleştirme, gscale gol ölçeği, dk beraberlik payı) **uygulamanın gerçekten gösterdiği yolda**
   öğrenilir (`calibrate_served`, `params.cal_yol = "sunulan"`): power marj ayırma → gol beklentisi tablosu → iki yarı Dixon-Coles → T/dk.
   Amaç = oranlı maç payı × piyasa yolu + kalanı × model yolu. **ml80'den beri karar yürüyen pencereyle verilir** (`_served_walkforward`):
   derin arşiv + sezon 1 Temmuz sınırlarıyla yıllık katlara bölünür; her kat yalnız önceki maçlarla T/g/dk seçer, kendi yılında sınanır
   (≈51 bin oranlı maç sınama). Kabul: birleşik sınamada piyasa amacı daha düşük + katların çoğunda daha düşük + öneri Brier'i düşmüyor +
   Altın isabeti düşmüyor (her iki tarafta ≥100 Altın) + model yolu son katta en fazla 0,002 kötüleşir. Geçerse tüm veride seçilen değer uygulanır;
   geçemezse eski (model yolu) ayar kalır. Sonuç `backtest.kalibrasyon.sunulan.wf` (katlar, %95 bootstrap aralıkları). Koruyucu `cal_yol`'u izler, geri almada dondurur.
3. **Seçicilik (pas geçme):** Güven %58'in altındaysa öneri verilmez ("⏸️ Pas"). Güçlü öneri %70+, Power Now canlı %80+.
   Az ama isabetli öneri, çok ama yarı yarıya öneriden iyidir.
4. **Dürüst ölçüm ve geri alma:** Her öneri maçtan önce kilitlenir, sonuçla puanlanır; koruyucu bozulan değişikliği geri alır.

## Veri sözleşmeleri (data/)

| Dosya | Üreten | Okuyan | İçerik |
|---|---|---|---|
| season.json | Motor | Motor, denetçi | Tüm liglerin maçları, oranlar, piyasa beklenen golü |
| model.json | Motor | Uygulama, koruyucu, bekçi | Ayarlar (`cal_yol`), geriye dönük test (`backtest.kalibrasyon.sunulan`: son %30 kimlik/eski/aday karşılaştırması), öneri kalibrasyonu, kupa gücü, `veritabani` (sezon/derin/arşiv büyüklüğü) |
| fixtures.json | Motor | Uygulama | Yaklaşan maçlar + iddaa oranları, MBS, yarışma adı |
| iddaa.json | Motor | Uygulama, canlı kayıt | Maç öncesi gol beklentisi (8 gün) |
| archive/GGGG-AA-GG.json | Toplayıcı | Motor, analist, araştırmacı, koruyucu, uygulama (son 30 gün) | Kilitli öneri + oran + sonuç (son 120 gün). `rk/rp/ok` = ham piyasa ölçeği; ml80: `sk/sp/sok` = uygulamanın gösterdiği öneri (calT/gscale/dk dahil) ve sonucu — koruyucu ikisinde de ≥400 kayıt varsa bunu ölçer |
| archive/eski/GGGG-AA-GG.json | Toplayıcı (`scripts/arsiv.py`) | Motor, analist, araştırmacı, koruyucu | 120 günden eski günler: yalnız puanlı kayıtlar, `lam` atılmış; bir kez yazılır, **silinmez** |
| derin/<lig>-<sezon>.json, derin/index.json | Derin arşiv (`lab/derin.py`) | Motor (`load_deep` → kalibrasyon) | football-data bitmiş eski sezonlar (son 5): `m` = [tarih, ev, dep, ev_gol, dep_gol, o1, oX, o2, o2.5üst, o2.5alt]; `tam: false` = ağ yokken season.json'dan geçici kopya |
| archive/live/*.json | Canlı kayıt | Toplayıcı | Kilitli canlı seçimler ve sonuçları |
| daily.json | Toplayıcı | Uygulama, koruyucu | Günlük karne, `veritabani` (arşiv gün/kayıt/puanlı), canlı kalibrasyon (`canli.bins`; `canli.platt` = zaman sıralı sınamayı geçerse `kabul: true` olan logit-doğrusal canlı kalibrasyon) |
| research.json | Araştırmacı | Motor, uygulama | Yeni ligler, kütüphane sürümü, marj yöntemi (power / prop / shin / hibrit: marj <%12 power, üstü oransal) |
| analyst.json | Analist | Uygulama | Lig güven katsayıları (doğrulanmışsa; ampirik Bayes küçültme), `teshis`: pazar ve oran bandına göre sapma |
| changes.json, rollback.json | Koruyucu | Motor, analist, uygulama | Değişiklik geçmişi, geri alma |
| dq.json | Denetçi | Uygulama | Veri bütünlüğü ve güvenlik taraması |
| qa.json, qa/*.jpg | Kalite | Uygulama | Düğme testi, açılış süresi, ekran görüntüleri |
| health.json | Bekçi | Uygulama | Nabız; gecikmede uyarı |
| auto_lab.json | Laboratuvar | Motor, uygulama | Açık kaynak modellerle yarış sonucu |
| arena.json | Robot arenası | Motor (konsey), uygulama | 5 robot + konsey: sezon sezon isabet, ağırlıklar, kabul edilen pazarlar (uygula) |
| gelisim.json | Koruyucu, sohbet koçu | Uygulama | Gelişim günlüğü: otomatik uygulanan gelişmeler, geri almalar, ölçümler, karneler |
| bot_kb.json | Sohbet koçu | Uygulama (OXXai, `bot-v70`) | OXXai'nin bilgi bankası: takım takma adları/okunuşları (`takim`), lig adları (`lig`), eş anlamlılar (`esanlam`), yazım hataları (`yazim`), kalıp cümleler (`para`), terimler (`sozluk`), öne çıkan maçlar (`onemli`), `sayim` |
| bot_coach.json | Sohbet koçu | Uygulama (sohbet başlığı, Otonom ekip paneli) | Son gece: soru sayısı, niyet/faydalı %, önceki bankayla karşılaştırma, eklenenler, yayın kararı ve nedeni; `yayin` = yayındaki bankanın skoru; `gecmis` |
| bot_tests.json | Sohbet koçu | Sohbet koçu | Her gece büyüyen test soruları (veriye bağlı olanlar 21 gün sonra emekli olur); sabit 224 soru `lab/bot/suite.cjs`'te |
| bk_form.json | Basket (`scripts/basket.py`; update.yml) | Uygulama (yalnız basket maç penceresi açılınca, `bkFormLoad`) | Takım başına son 5 maç formu (`ligler.<lig>.<takım>`); YH-42 ile `basket.json`'dan ayrıldı, açılışta indirilmez. Hızlı modda önceki dosya korunur |
| fx_pz.json | **Yalnız yayın kopyası** (`lab/yayin_listesi.py kur` → `pz_ayir`; depoda yok) | Uygulama (`js/pazar.js` `pzLoad`: boşta ya da maç penceresi / KUPO / sohbet pz isteyince) | `fixtures.json`'daki pazar motoru olasılıkları (`m."lg|d|h|a"` = pz); YH-43 ile yayın `fixtures.json`'undan ayrıldı. Depodaki `data/fixtures.json` pz'yi tutmaya devam eder (Python okuyucuları için) |
| oxx_kupon/GGGG-AA-GG.json, oxx_kupon/at/GGGG-AA-GG.json | OXXai kupon robotu (`scripts/oxx_kupon.py`; update.yml / at-canli.yml) | Uygulama, öğrenme döngüsü | OXXai'nin maçtan önce KİLİTLEDİĞİ kendi kuponları (Altın, %70+, 3'lü, değerli, güvenli; basket; at Altın/ikili/çifte/6'lı) + sonuçlar. Şema: `lab/OXX_KUPON.md` |
| oxx_karne.json | OXXai kupon robotu | Uygulama, öğrenme döngüsü | Strateji başına kupon/bacak isabeti, beklenen, kalibrasyon, son 7/30 gün, seri (canlı ve geriye dönük ayrı) |
| oxx_ayar.json, deney_kuyrugu.json, ogrenme_gunlugu.json, oxx_rollback.json | OXXai öğrenme döngüsü (`lab/oxx_ogren.py`, otonom-ekip) | OXXai kupon robotu, uygulama | Sinyal → deney adayı → ileriye dönük sanal oynatma + alfa yatırımı kapısı (mFDR ≤ 0,05) → yalnız OXXai strateji ayarı; 14 gün sonra yeniden sınama / geri alma |
| saglik/<iş akışı>.json | Her iş akışı adımı (`lab/adim.py`) | Kurtarıcı | Adım çıkış kodu, süre, tur/hata sayısı (çalışma kimliğiyle); `imza` = durum özeti |
| basari_trend.json | Başarı eğilimi (`lab/basari_izle.py`, otonom-ekip) | Otonom döngü (`lab/dongu_durum.py`), takip özeti | Kilitli kayıtlardan haftalık (12 hafta) ve son 30 / önceki 30 gün: futbol gösterilen 1X2 isabet / LL / Brier / piyasaya göre ΔLL, basket kazanan isabeti / skor farkı MAE; `yon` alan başına iyileşiyor / geriliyor / durağan. Yalnız ölçüm |
| saglik.json | Kurtarıcı (`lab/kurtarici.py`) | Uygulama (isteğe bağlı), insan | Sağlık özeti: başarısız adımlar, ana dosyaların tazeliği (fixtures, model, daily, predlog, health, bugünkü at canlı), kalite alarmları (qa*.json), `sorunlar` |
| deney/<iş>/<zaman>.json, deney/golge.json, deney/durum.json | Sürekli deney (`lab/surekli_deney.py`, surekli-deney.yml) | Sürekli deney karar işi, OXXai öğrenme döngüsü | Her 3 saatte bir deney sonuçları (son 7 gün), gölge ölçümdeki adaylar, işlenen dosyalar |
| tazeveri.json | Motor (`scripts/tazeveri.py`, update.py içinde) | Taze veri kapısı | Gölge kayıt: maç başına açılış/son oran (o0/o1, u0/u1), temel (sunulan) tahmin b/bo, model yolu pm/pmo, kadro özeti kd, kadro / oran hareketi / karışım ayarlı gölge tahminler g, yayında uygulanan adaylar s, sonuç r (120 gün; yalnız türetilmiş) |
| tazeveri_ayar.json | Taze veri kapısı (`lab/tazeveri_kapi.py`, sürekli deney karar işi) | Motor | Aday durumları (kadro_1x2/ou, hareket_1x2/ou, karisim_1x2/ou; varsayılan gölge), parametreler, son ölçüm, alfa yatırımı, 14 gün izleme / geri alma. Aktif aday yalnız fixtures.json çıktısında kp/ko'ya uygulanır (tz alanı) |
| keskin_piyasa.json | Keskin piyasa lab (`lab/keskin_piyasa.py`, keskin-lab.yml, haftalık) | İnsan, yol haritası (YH-02) | Avg / Pinnacle / uzlaşı yürüyen pencere kalibrasyon karşılaştırması (1X2 maç öncesi ve kapanış, 2,5 A/Ü); yalnız toplu metrik, üretimi değiştirmez |
| kg_piyasa.json | YH-55 bayrağı (elle; izleme `scripts/kg_piyasa.py`, motor her çalışmada) | Motor (`params.kg_piyasa` → uygulama katmanı `kg-piyasa-v165`) | KG Var'a iddaa KG oranı katılımı: `aktif`, `w`, 14 gün izleme, `durum` izleniyor / kalici / geri_alindi (otomatik geri alma) |
| isabet_teshis_lab.json, bulten_kal_lab.json, kg_piyasa_lab.json | `lab/isabet_teshis.py`, `lab/bulten_kal_lab.py`, `lab/kg_piyasa_lab.py` (elle) | İnsan, yol haritası (YH-53…55) | Kilitli kayıtlardan son 30/60 gün isabet / LL / Brier / ECE teşhisi; zaman sıralı laboratuvar kapıları. **predlog.json kimlik başına tek kayıt sayılır** (`scripts/predlog_tekil.py`; motor ve gonder.py da tekilleştirir) |

## 🩺 Sağlık sinyali, sürekli döngü ve sürekli deney (2026-10-27)

- **Sağlık:** iş akışı adımları hatayı yutmaz, kaydeder: `python3 lab/adim.py <ad> [--onem bilgi] -- komut` çıkış kodunu ve süreyi
  `data/saglik/<iş akışı>.json`'a yazar ve 0 döner (hata sistemi durdurmaz). Kurtarıcı bu kayıtları, ana dosyaların tazeliğini ve
  kalite alarmlarını okur (`data/saglik.json`); önemli adım başarısızsa ya da dosya bayatsa ilgili iş akışını bir kez yeniden tetikler
  (aynı sorun için 6 saatte 1, iş başına 2 saatte en çok 1 elle tetikleme, çalışan varsa dokunmaz). Issue/mail/bildirim yok.
- **Kaydetme:** tüm iş akışları `python3 lab/gonder.py -m "mesaj" yol...` kullanır. Uzak dal ilerlediyse `pull --rebase -X theirs` yerine
  dosya dosya 3 yollu birleştirme: JSON'lar anahtar düzeyinde (kimlikli listeler kimlik kimlik), diğer metinler `git merge-file`;
  aynı alanı iki iş de değiştirdiyse yerel kazanır. Gönderemezse 1 ile çıkar (iş başarısız görünür). Yalnız nabız değiştiyse commit atılmaz.
- **Sıklık:** canlı kayıt tek işte ~25 dk boyunca 5 dk arayla (zamanlayıcı 20 dk'da bir), at canlı yarış saatlerinde (TSİ 11:00–00:59) ~28 dk boyunca 5 dk arayla (zamanlayıcı 15 dk'da bir; yeni koşu sonucu gelince o tur hemen kaydedilir, sonuç yokken en çok 15 dk'da bir kayıt), gece/sabah (TSİ 01:07–02:37, 07:07–10:37) 30 dk'da bir tek tur; her çalışma son 3 günün sonucu eksik koşularını yeniden dener (tahminler korunur), Ek kaynak A yalnız secret üzerinden sonuç yedeğidir (`lab/at/ek_sonuc.py`, durum `data/at/ek_ozellik/_sonuc_durum.json`);
  concurrency kuyruğu üst üste binmeyi önler, turlar tek commit'te birleşir. Turlar arasında girdiler `gonder.py --tazele` ile uzak daldan alınır.
- **Sürekli deney** (`surekli-deney.yml`, 3 saatte bir): matris (futbol, basket, at → `oxx_ogren` kuyruğu ve kapısı; autolab → dönen lig
  alt kümesi, yalnız ölçüm) sonuçları `data/deney/<iş>/`'e yazar; karar işi kapıyı geçeni gölgeye alır (en az 3 gün / 3 ölçüm), kötüleşmezse
  `oxx_ogren.uygula` ile `oxx_ayar.json`'a yazar (14 gün izleme, canlı gölge kupon, `oxx_rollback`). Koruyucu geri alması aktifken uygulama yok.
  Gelişim günlüğüne kısa Türkçe satır (`guardian.gelisim_ekle`).
- **Otonom geliştirme döngüsü** (tek zamanlanmış Claude görevi "OXXai · Otomasyon (tek görev)", bulutta 6 saatte bir; aynı görev 2 günde bir ilerleme özeti bildirir): `python3 lab/dongu_durum.py` (salt okunur sağlık + yol haritası özeti,
  çıkış 2 = kırık) → onarım → en üstteki alınabilir madde (`lab/YOL_HARITASI.md`, kurallar 1–8; yoksa boşta modu: yeni kanıtlı madde) →
  tur satırı `lab/DONGU_KAYDI.md`'nin en üstüne.

## 💬 OXXai'nin kendini geliştirmesi (v70)

OXXai (sohbet asistanı) tamamen telefonda çalışır; yapay zekâ servisi ve sunucu yoktur. **Kullanıcının yazdıkları hiçbir zaman telefondan çıkmaz.**

1. **Gece koçu** (`lab/bot_coach.mjs`, otonom ekip iş akışında): yalnız uygulama verisinden (fikstür, lig adları, karne, uygulamanın kendi takım listesi)
   aday bilgi üretir, uygulamayı başsız tarayıcıda açıp OXXai'ye soru sorarak her adayı sınar (aday olmadan yanlış, adayla doğru → kabul).
   Kabul edilen sorular test kümesine eklenir; küme her gün büyür (sabit 224 soru + üretilenler).
2. **Kapı (tek yönlü iyileşme):** dünkü banka ve yeni banka aynı sorularla çalıştırılır. Yeni banka yalnız niyet doğruluğu ve faydalı cevap oranı
   düşmüyorsa, dünkü bankanın doğru bildiği hiçbir soru yanlışa dönmüyorsa (iki kez sorularak doğrulanır) ve sayfa hatası yoksa yayınlanır.
   Gerileme varsa suçlu bilgi tek tek çıkarılarak aranır; yine geçmezse dünkü banka kalır. Kararın nedeni `bot_coach.json`'da yazar.
3. **Telefonda öğrenme** (`localStorage` "bx-bot70", ≤16 KB): anlaşılmayan mesajdan sonra dokunulan çip / yeniden yazılan cümle eşlenir,
   👍/👎 ile beğenilmeyen cevapta alternatif sunulur, "takımım …" ile favori takım hatırlanır. "ne öğrendin?" gösterir, "öğrendiklerini sıfırla" siler.
4. Sohbet başlığında "Bu gece X yeni şey öğrendim · test başarısı %Y" satırı `bot_coach.json`'dan gelir (yalnız ölçülmüş rakamlar).

Yerel deneme: `node lab/bot_coach.mjs --dry` (dosya yazmaz) · `node lab/bot_coach.mjs --eval` (yalnız test kümesi) ·
`BOT_COACH_TIME=2026-10-25T12:00:00+03:00` saati sabitler · `BOT_COACH_INDEX=<dosya>` başka bir index.html'i sınar.

## 📦 Uygulama dosya yapısı (v143): index.html ince kabuk + js/ css/ paketleri

`index.html` (~170 KB; gzip ~38 KB) yalnız HTML iskeleti, ilk boyama stili (`stil-bas`, head'de satır içi: ilk ziyarette açılış
görseli ek istek beklemeden çizilir), küçük satır içi stiller ve sürüm satırıdır. Eskiden satır içi olan tüm katmanlar
**aynı yerde, aynı sırayla** `<script src="js/<paket>.js?v=<özet>"></script>` ile yüklenir (defer/async YOK: yürütme sırası,
global kapsam ve sarmalayıcı zincirleri — `quickPred=function…`, `msRender=function…` — birebir aynı).

| Dosya | İçindeki katmanlar (eski `<script id>`, sırayla) |
|---|---|
| *(satır içi, head)* `<style id="stil-bas">` | ilk boyama stili (kritik CSS; dışarı alınınca Fast 3G'de ilk boyama 0,8 → 2,1 sn gecikti) |
| js/baslangic.js | ui-v122-yardim, perf-v118, istek-v124, ui-v92, ozellik-v152 (özellik bayrağı kapısı; bilerek en erken pakette) |
| *(satır içi)* `<script id="surum">` | `const APP_V="…";` — update.yml (`sed ^const APP_V=`) ve oxxLatestV buradan okur; **sürüm burada artırılır** |
| js/core.js | ana çekirdek (id'siz eski büyük blok; `"use strict"` dosyanın başında, bu yüzden tek başına) |
| js/bot.js · js/ekran.js · js/at.js · js/futbol.js | bot-v69, bot-v70 · core-v69, ui-v70, pw-v70, canli-v70 · at-v73 · rec-v77 … oxxai-bot-v88 |
| css/govde.css + `<style id="stil-govde-svg">` + css/govde-2.css | stil-govde (SVG `url(#…)` kuralları belgede kalır) |
| js/kupo.js | kupon-v93, derbi-v95, kuponum-v95, gollu-v97, onarim-v100, kupo-canli-v101 |
| *(satır içi SVG gradyanları)* | |
| js/at-kupo.js · js/pazar.js · js/at2.js · js/canli-gt.js · js/at5.js · js/arayuz.js | ust-ikon-v101, atkupon-v98 · canli-sirada-v103, pazar-v104, sonuc-oxx-v104 · at2-v106, at3-v109 · canli-gt-v107, canli-dr-v117, oxx-kupon-v110, oxxai-v111, canli-gece-v115 · at5-v116 · perf-v118-nabiz, ui-v122, bot-v123, bot-v127, ui-v125 |
| js/ses.js · js/paylas.js · js/guvenilirlik.js · js/canli-isaret.js | ses-v121 · kpaylas-v129, kpaylas-at-v129, oransiz-kupa-v132, canli-coklu-v133, canli-nabiz-v134 · guvenilirlik-v138 · canli-isaret-v140 (aralarındaki küçük `<style id>` blokları index.html'de, eski yerinde) |
| css/katmanlar.css · js/katmanlar.js | ara-geri-v142-css · ara-geri-v142 **+ bundan sonraki tüm yeni katmanlar** |

**Paket biçimi.** Her katman kendi işaretiyle ve kendi `try` bloğunda (bir katmanın hatası yalnız onu durdurur — eskiden ayrı
`<script>` olmasının davranışı; hata `reportError` ile yine sayfa hatası olarak görünür):

```js
/* id: ornek-v150 */ try {
(function(){ … katman … })();
} catch (e) { if (typeof reportError === "function") reportError(e); else setTimeout(function () { throw e; }); } /* /id: ornek-v150 */
```

### Yeni katman nereye eklenir (otonom döngü ve tüm ajanlar için kural)
1. **index.html'e yeni satır içi `<script>` EKLEME.** Yeni JS katmanı `js/katmanlar.js` dosyasının **sonuna**, yukarıdaki biçimle
   (`/* id: <ad-vNNN> */ try {` … `} catch (e) {…} /* /id: <ad-vNNN> */`) eklenir. En sonda olduğu için önceki tüm katmanları sarabilir.
   Katman tek bir IIFE olmalı: dosya düzeyinde `function`/`var`/`let`/`const` bildirme (aynı dosyadaki önceki katmanlara sızar/hoist olur).
2. Yeni CSS `css/katmanlar.css` sonuna (`/* ===== <ad-vNNN> ===== */` başlığıyla). Mevcut bir katmanı düzeltmek: ilgili paketteki
   `/* id: … */` bloğunu yerinde değiştir.
3. Paket 600 KB'ı geçecekse yeni bir paket aç (ör. `js/katmanlar-2.js`), index.html'de `js/katmanlar.js` satırının hemen ALTINA
   `<script src="js/katmanlar-2.js?v=x"></script>` ekle ve sw.js SHELL listesine yaz.
4. Sürüm: index.html `<script id="surum">` içindeki APP_V, sw.js `oxxai-vNNN`, data/version.json. `?v=` özetleri için
   `python3 lab/yayin_listesi.py damga` (unutulsa bile `yayin_listesi.py kur` yayın kopyasında gerçek içerik özetini yazar).
5. Testler blokları id ile `lab/_kaynak.cjs` (`K.blok("canli-v70")`, `K.tumKaynak()`) / `lab/_kaynak.py` ile okur; index.html'i
   regex'le okuyan yeni test yazma.

**Önbellek.** sw.js: index.html ve data/ her zaman önce ağdan; `js/`, `css/` adresleri `?v=<içerik özeti>` taşıdığı için önce
önbellekten (aynı adres = aynı içerik), yeni sürümde index.html yeni `?v=` ister → eski JS önbellekten gelmez; aynı dosyanın eski
sürümleri önbellekten silinir. Arşiv gün dosyaları (`data/archive/<gün>.json`) için `js/baslangic.js` blok `arsiv-v154` aynı adresi 60 sn içinde tek
istekle birleştirir (v154, YH-40; çağıran kod değişmez, her çağırana ayrı Response). Tekrar açılışta ağdan yalnız index.html iner (gzip ~38 KB; eskiden her açılışta 1,5 MB / gzip 475 KB).

**Kapı.** `lab/yayin_kapisi.py denetle` (update.yml duman testinden önce): index.html ≤ 1500 KB, her paket ≤ 600 KB, ilk yük
(index.html + paketler) ≤ 2000 KB (1700 üstü uyarı), satır içi script > 30 KB uyarı, her paket `node --check`. Yayın listesi
(`lab/yayin_listesi.py`) paketleri index.html/sw.js'den bulur ve içlerindeki `data/…` yollarını da tarar.
Tembel yükleme yok: tüm paketler açılışta, eski sırayla (window global listesi ve davranış birebir aynı kalsın diye).

## Yeni bot eklemek

1. `lab/<bot>.py` (veya `.mjs`) yaz: girdiyi `data/`'dan okusun, çıktıyı tek bir `data/<bot>.json`'a yazsın, hata verse bile sıfırdan farklı çıkmasın.
2. Uygulanacak bir değişiklik üretiyorsa: öğrenme/sınama ayrımı yap ve sonuca `kabul: true/false` koy; okuyan taraf yalnız `kabul` ise kullansın.
3. `.github/workflows/otonom-ekip.yml`'e bir adım ekle (veya kendi zamanlamasıyla yeni iş akışı); `git add` listesine çıktısını ekle.
4. Uygulamadaki Motor sayfasının "Otonom ekip" paneline bir satır ekle.
5. Koruyucu, `config()` içine eklenen her ayarı otomatik izler.

## Veri tabanı ve eğitim (ml70, 2026-10-25)

- **Hiçbir kilitli öneri silinmez.** Toplayıcı 120 günden eski arşiv günlerini `archive/eski/`'ye taşır (`scripts/arsiv.py`); tüm okuyucular
  (`arsiv.kayitlar`) iki katmanı birlikte okur. `predlog.json` 400 gün tutulur.
- **Derin arşiv:** gece botu football-data'nın bitmiş son 5 sezonunu bir kez indirir (≈50 bin maç); sonra yalnız eksik sezonu dener.
- **Eğitim:** saatlik motor yeni sonuç gelince tam öğrenir; kalibrasyon artık uygulamanın sunduğu yolda ve derin arşivle öğrenilir.
  Ölçüm (8.990 maç, Ocak–Ekim 2026, aylık yürüyen pencere, piyasa yolu): 1X2 log-loss 1,00220 → 1,00106; öneri Brier 0,23661 → 0,23611;
  %70+ öneri isabeti %74,2 → %75,9; Altın (≥%78, oran 1,20–2,00, günde ≤3) %76,1 → %77,9. Bedel: oransız (yalnız model) yolda 1X2 log-loss 1,0095 → 1,0104.

## Öğrenme ml80 (2026-10-25): yürüyen pencere kararı

- **Sorun:** ml70'in sunulan yol kalibrasyonu tek bir "son %30" sınamasıyla (65–92 Altın seçim) karar veriyordu; CI'da Altın %77,2 → %76,6
  (gürültü düzeyinde) farkla reddedildi ve uygulama model yolunda öğrenilmiş calT=1,05 / gscale=1,02 / dk=1,03 ile kaldı.
  Teşhis: bu ayarlar piyasa yolunda yüksek güvenli önerileri ~2 puan fazla gösteriyordu (%78–86 diliminde gerçek isabet 2 puan düşük).
- **Değişiklik:** karar 5 yıllık katla (2022-07 … 2026-07) verilir; seçilen ayar T=1,05, g=1,01, dk=1,14 (beraberlik payı: piyasa
  power marj ayırmada beraberliği sistemli olarak az gösteriyor; 5 katın 5'inde de dk=1,14 seçildi).
- **Ölçüm (50.835 maç, yalnız geçmişle seçilmiş ayarlar, uygulamanın öneri kuralıyla):** piyasa amacı 1,33993 → 1,33855 (5/5 kat);
  öneri Brier 0,23481 → 0,23473; %70+ öneri isabeti %76,6 → %78,1 (5.441 → 4.708 öneri; fark %95 aralığı +0,9…+2,0 puan);
  Altın %78,8 → %79,8 (1.100 → 892 seçim; aralık −0,2…+2,2 puan); model yolu son kat +0,0004 (sınır 0,002).
- **Reddedilenler (kanıt yok):** öneri düzeyinde kova kalibrasyonu (MODEL.oneri; Brier'i kötüleştirdi), lig bazında model/piyasa karışımı
  (ikinci yarıda LL 1,00572 → 1,00589), kademe bazında dk (1,00092 → 1,00095), lig bazında ev sahibi kayması (1,00105 → 1,00102, ihmal edilebilir).
- **İzleme:** toplayıcı artık uygulamanın gösterdiği öneriyi (`sp`) de kilitler; koruyucu kalibrasyon değişikliklerini bununla ölçer.


## 🐎 At modeli v7 (deney7, 28.10.2026)
- Harman (model + oran) için ayrı kalıntı GBM (`model.HARMAN_KALINTI`): doğrusal puandan başlayan ağaçlar + kendi yığma/kalibrasyon/α-β; sabah (yalnız-model) olasılığı değişmez. Ağaçlar `gbm_uretim.txt` içinde `AYIRAC_H` ile ayrılır; yoksa klasik harmana düşer.
- Gece kapısında harman dalı (`gece.HARMAN_ANAHTARLARI`): yalnız harman anahtarı değiştiyse ortak sınama koşularında harman LL (> 0,0001) düşmeli, harman ilk seçimi ve yalnız-model kötüleşmemeli, B katı harmanı kötüleşmemeli.
- Elenenler (gürültü içinde): haftalık/günlük yeniden kalibrasyon, haftalık yeniden eğitim, gün içi jokey/antrenör kalıntısı, koşu içi z/sıra özellikleri.

## 🐎 At Yarışı 2.0 (v106, lab/at/TASARIM.md Aşama 1–2)
- Bloklar: `at2-v106` (v143'ten beri js/at2.js içinde `/* id: at2-v106 */`; stili css/govde-2.css). Silinirse eski at ekranı (`at-v73`, js/at.js) geri gelir.
- `at-v73` çekirdeği (`BX_AT`) sarılır: eski `render()` gizli `#atBox`'a yazmaya devam eder (atkupon-v98 `deco` ve geriye uyum); yeni ekranlar `#at2Box`'ta, sekmeler uygulamanın yapışkan `.at-head` kabında (`#at2Nav`).
- Yollar: `#at` · `#at/{bugun|program|bahis|sonuc|kupon}` (sekme: replaceState) · `#at/kosu/<gün~hipodrom~no>` · `#at/at/<koşu>/<no>` · `#at/jokey/<ad>` · `#at/antrenor/<ad>` · `#at/takip` · `#at/istatistik` (detay: pushState; tarayıcı geri tuşu çalışır). Eski `AT.tab` (altili/sonuc/jokey/altin) yeni sekmeye eşlenir; `BX_AT.horseSheet` at profiline yönlenir.
- Kupon: ayrı kupon yok; koşu kartı/at profili/6'lı düğmeleri `data-atkr` / `data-atkh` / `data-atka` ile atkupon-v98 kurucusunu açar. Kupon sekmesi KX'teki aktif at kuponunu okur (Aşama 3 genişletecek).
- Takip: `bx-at-fav` (at adları dizisi, değişmedi) + `bx-at-takip` `{v:1,jokey:[],antrenor:[]}`.
