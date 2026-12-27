# Chaxini Travel

Telefon ağırlıklı kişisel gezi haritası. Statik HTML, CSS ve JavaScript dosyalarıyla çalışır; sunucu veya ücretli API anahtarı gerekmez.

## Gezi planı

| Şehir | Varış | Ayrılış | Varış noktası | Ayrılış noktası |
|---|---|---|---|---|
| Berlin | 3 Şubat 2027 | 6 Şubat 2027 | Berlin Brandenburg Havalimanı | Berlin Südkreuz |
| Bremen | 6 Şubat 2027 | 7 Şubat 2027 | Bremen Hauptbahnhof | Bremen Hauptbahnhof |
| Amsterdam | 7 Şubat 2027 | 11 Şubat 2027 | Amsterdam Sloterdijk | Amsterdam Sloterdijk |
| Köln | 11 Şubat 2027 | 13 Şubat 2027 | Leverkusen Mitte | Köln Bonn Havalimanı |

6, 7 ve 11 Şubat iki şehrin de gezi aralığına dahildir. Tarih değiştiğinde mevcut şehir o gün uygunsa korunur; değilse uygun şehir seçilir. Şehir seçimi tarih aralığının dışında yapılırsa tarih o şehrin ilk gününe geçer. Kullanıcı varış/ayrılış saati vermediğinden saat alanları gösterilmez.

Dört otel ve altı ulaşım noktası `data/` altında kayıtlıdır. Şehirlerin dikdörtgen gezi bölgeleri havalimanı ve istasyonları da kapsayacak şekilde belirlenmiştir; resmi belediye sınırları değildir. Başka şehirlere haritayı sürükleyerek geçilemez.

## GitHub Pages kurulumu

1. ZIP dosyasını aç.
2. GitHub'da açtığın `chaxini-travel` reposuna ZIP'in içindeki **dosyaları ve klasörleri** yükle. `index.html` deponun kökünde olmalı; ek bir üst klasörün içinde kalmamalı.
3. Repository → Settings → Pages bölümünü aç.
4. Build and deployment → Source: Deploy from a branch → Branch: main / (root) → Save.
5. GitHub'ın verdiği HTTPS adresini telefonda aç.
6. Android Chrome: Menü → Uygulamayı yükle veya Ana ekrana ekle. iOS Safari: Paylaş → Ana Ekrana Ekle.

GitHub Pages için hesabının planına göre private repo desteği değişebilir. Private repo, yayınlanan siteyi kendiliğinden private yapmaz. Otel ve gezi verileri kişiseldir; yayınlamadan önce erişim koşullarını kontrol et. Uygulama içindeki istemci taraflı parola koruması, doğrudan JSON erişimini engellemez. Bu sürümde kullanıcı girişi yoktur.

## Yerel kullanım

Python kuruluysa proje klasöründe:

```sh
python -m http.server 8000
```

Bir tarayıcıdan `http://localhost:8000/` adresine git. index.html dosyasını çift tıklamak JSON dosyalarının tarayıcı güvenlik kuralları nedeniyle yüklenmesini engelleyebilir.

## Place Editor – bağımsız masaüstü uygulaması

Windows'ta `tools/Place_Editor.bat` dosyasını çalıştır veya `tools/place_editor.pyw` dosyasına çift tıkla. Python 3 ve Tkinter gerekir; normal Windows Python kurulumunda Tkinter bulunur. Editör ana siteden bağımsızdır.

- Şehri seç (Berlin, Bremen, Amsterdam, Köln).
- Mekân adını, kategorisini ve Google Maps paylaşım linkini gir.
- **Koordinatı çöz** düğmesine bas. Google Maps kısa linki uzun linke yönlendirilir; linkteki kesin nokta koordinatı okunur. Bağlantı yalnızca harita merkezi içeriyorsa koordinatı Google Maps'te doğrula. İnternet yoksa enlem/boylamı elle gir.
- İstersen **OSM'de mekân bilgisi ara** ile koordinatın çevresindeki, aynı adı taşıyan OSM kaydının bilgilerini sorgula. Eşleşme varsa adres, açılış saati, site, menü ve Commons fotoğraf bağlantısı (varsa) getirilebilir. Onaylamadan alanlara yazılmaz.
- İstersen kendi adres, saat, menü ve fotoğraf linklerini gir. Görsel URL için lisans/kaynak belirt.
- **JSON oluştur** tek bir JSON kaydı gösterir. **Şehir dosyasına kaydet** ilgili şehir dosyasına yeni kaydı ekler. Mevcut yerler korunur ve aynı noktalar tekrar eklenmez. İlk kez ayrı çalıştırılıyorsa uygulamanın `data` klasörünü seç.
- GitHub'a güncellenen `data/berlin.json`, `data/bremen.json`, `data/amsterdam.json` veya `data/koln.json` dosyasını yükle. Site yeni verileri kullanır.

Oteller ve ulaşım noktaları sabit gösterilir. Yeni normal mekân kategorileri: Kahvaltı, Kafe, Restoran, Tarihi yer, Kişisel yer. Editör bir örnek yer eklemez.

### JSON alanları

```json
{
  "id": "berlin-unique-id",
  "name": "Bir mekân adı",
  "category": "cafe",
  "lat": 52.52,
  "lon": 13.40,
  "google_maps_url": "https://www.google.com/maps/search/?api=1&query=52.52%2C13.40",
  "address": "İsteğe bağlı",
  "opening_hours": "İsteğe bağlı",
  "menu_url": "https://example.com/menu",
  "images": [{"url": "https://example.com/photo.jpg", "credit": "Fotoğraf sahibi / lisans"}]
}
```

Şehir dosyaları JSON dizileridir. Örnekteki kayıt gerçek bir ziyaret yeri değildir. Şehirlerin tarihleri, merkezleri ve sınırları `data/travel.json` dosyasında tanımlıdır. Gidildi bilgisi her noktanın benzersiz ID'sine göre tarayıcı LocalStorage'ında tutulur; çerez veya tarayıcı verilerini silersen sıfırlanır, farklı cihazlara senkronize olmaz.

## Rota ve harita

- Leaflet 1.9.4: en güncel kararlı 1.x sürümü; uygulamaya yerel olarak dahil.
- [OpenStreetMap](https://www.openstreetmap.org/copyright) canlı çevrimiçi harita döşemeleri. [Kullanım koşulları](https://operations.osmfoundation.org/policies/tiles/). Uygulama harita döşemelerini toplu indirmez ve çevrimdışı harita sözü vermez.
- [Transitous](https://transitous.org/api/) (MOTIS API v5): yürüyüş ve toplu taşıma rotaları, duraklar ve süreler. İstek yalnızca kullanıcı rota düğmesine bastığında yapılır. Uygulama kişisel ve ticari olmayan kullanım içindir. API anahtarı gerekmez; servis yoğunluk, kapsama, veri ve kullanım kotaları nedeniyle zaman zaman yanıt vermeyebilir.
- Yürüyüş güzergâhı varsayılan seçenektir. Toplu taşıma, yürüyüş yoksa veya bekleme dahil süreyi en az 5 dakika ve %15 azaltıyorsa ayrıca gösterilir. Bu eşik `app.js` içinden değiştirilebilir.
- Konum izni verildiğinde seçili şehir içindeki konum haritada gösterilir. Rota talep edildiğinde başlangıç ve hedef koordinatları Transitous'a gönderilir. Google Maps bağlantısına basarsan Google'a yönlendirilirsin ve mevcut konum (varsa) rota linkine eklenir. Üçüncü taraf hizmetleri kendi gizlilik koşullarına tabidir.
- Rota, yaya ağına dayanır; yolların güvenliği, erişilebilirliği, güncel sefer saatleri ve gerçek zamanlı durum garanti edilemez. Sesli veya otomatik adım adım navigasyon yoktur; çizgiyi ve durakları haritada gösterir, canlı konum noktası hareket eder. Google Maps bağlantısı harici navigasyon için kullanılabilir.
- Google Maps'in ticari Places API'si kullanılmaz; Google Maps web sayfaları kazınmaz. Ücretsiz şekilde Google fotoğraf/menü/saat bilgilerini eksiksiz otomatik almak mümkün değildir. Yer bilgileri editör, açık OSM verileri ve kullanıcının eklediği lisanslı görsellerden sağlanır. Harita bağlantısı üzerinden Google Maps'teki resmi liste açılabilir.
- OSM veri araması, editörde elle başlatılan küçük Overpass sorgusudur. [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) ve [OSM lisansı](https://www.openstreetmap.org/copyright). Eşleşmeler eksik veya güncel olmayabilir.

## PWA

`manifest.json` ve `sw.js` uygulamayı ana ekrana eklemek için hazırlar. Gönderilen logo favicon, Apple Touch Icon ve PWA simgesi olarak kullanılmıştır; haritanın görünür arayüzünde logo yoktur. Uygulama kabuğu ve son başarılı gezi dosyaları çevrimdışı açılabilir, fakat harita döşemeleri, harici fotoğraflar ve canlı rotalar için bağlantı gerekir.

## Dosya yapısı

- `index.html`, `style.css`, `app.js`: ana uygulama
- `data/`: dört ayrı şehir dosyası ve seyahat tarihleri
- `icons/`: uygulama simgeleri
- `vendor/leaflet/`: Leaflet ve BSD lisansı
- `tools/`: bağımsız Python editörü
- `manifest.json`, `sw.js`: PWA

Geziye ilişkin kullanıcı verilerini, özel bir erişim kontrolü olmadan yayınlamadan önce gizlilik riskini değerlendir.
