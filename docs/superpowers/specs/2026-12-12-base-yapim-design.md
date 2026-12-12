# Base Yapım (PC) — kısa tasarım

## Amaç
Kullanıcı Rust base'ini bilgisayarda 3D kurar; sayfa en ucuz raid yolunu, zayıf parçaları,
iyileştirme / ucuzlatma önerilerini, yapı maliyetini, upkeep'i ve 2-3 kişiye uygunluğu gösterir.
Base bir koda çevrilip paylaşılabilir (kullanıcı ↔ Claude).

## Kapsam
- Hedef: PC (fare). Telefon uygulaması büyümesin diye ayrı sayfa: `docs/base.html`.
  RaidKit'te geniş ekranda görünen "Base Yapım" düğmesi bu sayfayı açar.
- v1: kare temeller, 4 kat. Üçgen temel yok (sonraki aşama).
- Türkçe/İngilizce: RaidKit'in dil kaydını kullanır.

## Yaklaşımlar
1. **three.js ile gerçek 3D (seçildi):** PC'de kullanıcı oyundaki gibi döndürerek kurmak istedi.
   Ayrı sayfa olduğu için kütüphane boyutu RaidKit'i etkilemez.
2. Kat kat 2D ızgara + basit 3D önizleme: telefona uygun ama kullanıcı PC seçti.
3. RaidKit içinde sekme: iPhone uygulamasını gereksiz büyütür, dikey ekrana uymaz.

## Model
- Hücre = 3 m kare, (x, y, kat). Temel sadece kat 0'da.
- Kenar parçaları (hücre kenarı, kat): duvar, kapı yeri (+kapı: yok/ahşap/metal/HQ),
  pencere (+parmaklık), garaj çerçevesi (+garaj kapısı). Seviye: twig/ahşap/taş/metal/HQ.
- Tavan/kat parçaları (hücrenin üstü): kat, kapaklı kat (+metal/HQ kapak).
- Eşyalar: TC, büyük kutu, yatak.

## Raid analizi
- Hücreler grafiği (base çevresinde 1 hücre boşluk + çatının üstü dışarı sayılır).
  Komşu hücreler arası geçiş maliyeti = aradaki parçayı kırmanın en ucuz sülfürü
  (RaidKit'in hasar motoru `methods()`, dış/sert taraf). Boş = 0, twig = 0, temelden aşağı geçilmez.
- Kapı yeri/kapaklı kat: kapı ile çerçeveden ucuz olanı. Pencere duvar gibi sayılır (oyuncu sığmaz).
- Dijkstra: dışarıdan TC'ye ve kutulara en ucuz yol. 3D'de kırmızı gösterilir.
- Öneriler: yoldaki her parçayı bir seviye yükselt → raid ne kadar artar / maliyet ne.
  Ucuzlatma: bir parçayı düşürmek en ucuz raid yolunu değiştirmiyorsa "bunu düşür, şu kadar tasarruf".

## Maliyet
- Parça maliyetleri (yaklaşık, Rust wiki): duvar/temel tam blok; kat %50; kapı yeri/pencere/çerçeve %70.
- Upkeep (24 saat): blok maliyeti × kademeli oran (ilk 15 blok %10, 50'ye kadar %15, 125'e kadar %20, sonrası %33,3).
- 2-3 kişi kontrolü: yatak ≥ kişi, kutu ≥ 2×kişi, TC'ye en az 2 kapı (airlock), raid maliyeti eşikleri.

## Yapı
- `base/src/main.js` (arayüz, three.js), `base/src/logic.js` (model, maliyet, Dijkstra, öneriler; testli).
- Hasar motoru `index.html`'den işaretli bölümler kopyalanarak üretilir (tek kaynak).
- `app/scripts/build-base.mjs` esbuild ile tek dosya `docs/base.html` üretir.
