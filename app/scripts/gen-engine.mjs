// Base Yapım: RaidKit'in hasar motorunu ../index.html'den çıkarıp base/src/engine.gen.js yapar.
// Tek kaynak index.html: oradaki sayılar değişince bu betik yeniden çalıştırılır (build:base ve test:base otomatik yapar).
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const src = readFileSync(join(root, "index.html"), "utf8");
const cut = (from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error("index.html içinde işaret bulunamadı: " + (a < 0 ? from : to));
  return src.slice(a, b);
};
const data = cut("/* ───────── Oyun verisi", "/* ───────── Durum");
const methods = cut("/* ───────── Bir hedefi kırmanın yolları", "const label =");

const out = `// OTOMATİK ÜRETİLDİ (app/scripts/gen-engine.mjs). Elle değiştirme; kaynak: index.html
let LANG = "tr";
try { LANG = (JSON.parse(localStorage.getItem("raidhesap4")) || {}).lang === "en" ? "en" : "tr"; } catch (e) {}
const L = (tr, en) => LANG === "en" ? en : tr;
const fmt = n => Math.round(n).toLocaleString(LANG === "en" ? "en-US" : "tr-TR");
// Base analizi: raid her zaman dıştan (sert taraftan), bomba atar kapalı
const state = { side: "hard", enabled: { c4: true, rocket: true, satchel: true, ammo: true, beancan: true, hv: true, he: false } };
${data}
${methods}
export { LANG, L, fmt, state, BUILD, MAT, EXP, ORDER, TARGETS, UNIT, methods };
`;
writeFileSync(join(root, "base", "src", "engine.gen.js"), out);
console.log("engine.gen.js hazır");
