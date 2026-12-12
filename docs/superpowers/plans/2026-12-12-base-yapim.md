# Base Yapım Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PC'de 3D Rust base kurup en ucuz raid yolunu, önerileri, maliyeti ve upkeep'i gösteren `docs/base.html`.
**Architecture:** Saf mantık `base/src/logic.js` (node testli); arayüz `base/src/main.js` (three.js); hasar motoru `index.html`'den işaretlerle çıkarılıp `base/src/engine.gen.js` olur; esbuild hepsini tek HTML'e gömer.
**Tech Stack:** three.js, esbuild, node:test (Node 22).
**Spec:** docs/superpowers/specs/2026-12-12-base-yapim-design.md

## Global Constraints
- Ayrı sayfa; iPhone uygulamasına (`app/www`) eklenmez. İnternetsiz çalışır (her şey gömülü).
- Hasar sayıları RaidKit ile aynı olmalı: `methods(t)[0].sulfur`.
- Kayıt anahtarı `raidkit-base1`; dil `raidhesap4.lang`.

## Review Focus
- TC yoksa: analiz "TC koy" der, çökmez.
- Kapalı olmayan base (duvarsız kenar): raid maliyeti 0 ve "açık kenar" uyarısı.
- Bozuk / eski base kodu yapıştırma: hata mesajı, mevcut base silinmez.
- Twig parça yolda: 0 sülfür sayılır.
- Kapaklı kat ve kapılı kapı yeri: kapı ile çerçeveden ucuz olan seçilir.

---

### Task 1: Motor çıkarma + mantık (logic.js) + testler
**Files:** Create `app/scripts/gen-engine.mjs`, `base/src/logic.js`, `base/test/logic.test.mjs`
**Interfaces (logic.js):**
- `createBase() -> {f:{}, e:{}, c:{}, d:{}}` (anahtar: `"x,y"`, `"x,y,z,dir"` dir∈{n,w}, `"x,y,z"` tavan, `"x,y,z"` eşya)
- `buildCost(base) -> {wood, stones, frags, hqm, gears, blocks}`; `upkeep(base) -> {wood,stones,frags,hqm}`
- `pieceRaidCost(piece) -> sulfur` (motor ile); `raidPath(base, target) -> {sulfur, steps:[{key, kind, piece, sulfur, label}]} | null`
- `suggestions(base) -> {up:[...], down:[...]}`; `checks(base, people) -> [{ok, text}]`
- `encode(base) -> string`, `decode(str) -> base` (hata atar)
- [ ] Test: 1×1 taş kutu (4 taş duvar, taş tavan, temel, TC içeride): yol = min(taş duvar) sülfür; metal kapılı kapı yeri eklenince yol kapıdan gider; duvar eksikse 0; twig 0; encode/decode geri döner; upkeep 1 blok = %10.
- [ ] Uygula, `node --test base/test` geçer, commit.

### Task 2: 3D arayüz (main.js) + derleme
**Files:** Create `base/src/main.js`, `base/src/page.html`, `app/scripts/build-base.mjs`; Modify `app/package.json` (three, esbuild; `build:base` betiği)
- Araçlar: Temel, Duvar, Kapı yeri, Pencere, Garaj, Kat, Kapaklı kat, TC, Kutu, Yatak, Sil; seviye; kapı türü; kat seçimi 1-4.
- Sol tık koy, Shift+tık / Sil aracı kaldır, sağ sürükle döndür, tekerlek yakınlaştır. Üst katlar yarı saydam.
- Sağ panel: raid yolu (kırmızı vurgulu), öneriler, maliyet, upkeep, 2-3 kişi kontrolü, base kodu kopyala/yapıştır, örnek base.
- [ ] `npm run build:base` → `docs/base.html`; Playwright ile ekran görüntüsü, konsol hatası yok; commit.

### Task 3: RaidKit'e bağlantı
**Files:** Modify `index.html` (geniş ekranda "Base Yapım (PC)" bağlantısı), yeniden üret `docs/index.html`, `RaidKit.html`.
- [ ] Bağlantı görünür (≥900px), telefonda gizli; commit, push.
