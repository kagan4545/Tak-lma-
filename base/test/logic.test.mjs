import { test } from "node:test";
import assert from "node:assert/strict";
import { createBase, setPiece, buildCost, upkeep, raidPath, suggestions, checks, encode, decode, targetCost, edgeKey, ceilKey, cellKey } from "../src/logic.js";

// 1×1 oda: temel, 4 duvar, tavan, içinde TC
function box(tier = "stone", door = null) {
  const b = createBase();
  setPiece(b, "f", cellKey(0, 0), { tier });
  setPiece(b, "e", edgeKey("h", 0, 0, 0), { t: "wall", tier });
  setPiece(b, "e", edgeKey("h", 0, 1, 0), door ? { t: "doorway", tier, door } : { t: "wall", tier });
  setPiece(b, "e", edgeKey("v", 0, 0, 0), { t: "wall", tier });
  setPiece(b, "e", edgeKey("v", 1, 0, 0), { t: "wall", tier });
  setPiece(b, "c", ceilKey(0, 0, 1), { t: "floor", tier });
  setPiece(b, "d", cellKey(0, 0, 0), { t: "tc" });
  return b;
}

test("taş kutu: en ucuz yol bir taş duvar", () => {
  const p = raidPath(box(), "tc");
  assert.equal(p.sulfur, targetCost("stwall"));
  assert.equal(p.steps.length, 1);
});

test("metal kapı taş duvardan ucuzsa yol kapıdan gider", () => {
  const p = raidPath(box("stone", "metal"), "tc");
  assert.equal(p.sulfur, Math.min(targetCost("sdoor"), targetCost("stwall")));
  assert.equal(p.steps[0].piece.t, "doorway");
});

test("kapısız kapı yeri ve eksik duvar: 0 sülfür", () => {
  assert.equal(raidPath(box("stone", "none"), "tc").sulfur, 0);
  const b = box(); delete b.e[edgeKey("v", 0, 0, 0)];
  assert.equal(raidPath(b, "tc").sulfur, 0);
});

test("twig 0 sülfür, TC yoksa null", () => {
  assert.equal(raidPath(box("twig"), "tc").sulfur, 0);
  const b = box(); delete b.d[cellKey(0, 0, 0)];
  assert.equal(raidPath(b, "tc"), null);
});

test("iki katman: iki duvar toplamı", () => {
  const b = box();
  // dışına ikinci duvar halkası yerine: doğu tarafında 2. oda, TC orada; batıdan girmek 2 duvar
  setPiece(b, "f", cellKey(1, 0), { tier: "stone" });
  setPiece(b, "e", edgeKey("h", 1, 0, 0), { t: "wall", tier: "stone" });
  setPiece(b, "e", edgeKey("h", 1, 1, 0), { t: "wall", tier: "stone" });
  setPiece(b, "e", edgeKey("v", 2, 0, 0), { t: "wall", tier: "stone" });
  setPiece(b, "c", ceilKey(1, 0, 1), { t: "floor", tier: "stone" });
  b.d = {}; setPiece(b, "d", cellKey(1, 0, 0), { t: "tc" });
  assert.equal(raidPath(b, "tc").sulfur, targetCost("stwall"));
  // doğrudan dış duvarları metal yap: en ucuz artık taş(orta)+... değil, metal tek duvar ya da 1 taş + 1 taş
  for (const k of [edgeKey("h", 1, 0, 0), edgeKey("h", 1, 1, 0), edgeKey("v", 2, 0, 0)]) b.e[k].tier = "hq";
  b.c[ceilKey(1, 0, 1)].tier = "hq";
  assert.equal(raidPath(b, "tc").sulfur, Math.min(2 * targetCost("stwall"), targetCost("awall")));
});

test("maliyet ve upkeep", () => {
  const c = buildCost(box());
  // temel 300 + 4 duvar 1200 + kat 150 taş; TC 1000 odun
  assert.equal(c.stones, 300 + 1200 + 150);
  assert.equal(c.wood, 1000);
  assert.equal(c.blocks, 6);
  assert.equal(upkeep(box()).stones, Math.ceil(1650 * 0.1));
});

test("öneriler: yoldaki parçayı yükselt", () => {
  const s = suggestions(box("stone", "metal"));
  assert.ok(s.up.length > 0);
  assert.ok(s.up[0].gain > 0);
});

test("2-3 kişi kontrolü yatak sayısını söyler", () => {
  const r = checks(box(), 2);
  assert.ok(r.some(x => !x.ok && /yatak|bed/i.test(x.text)));
});

test("base kodu geri döner, bozuk kod hata atar", () => {
  const b = box("metal", "hq");
  assert.deepEqual(decode(encode(b)), b);
  assert.throws(() => decode("çöp"));
  assert.throws(() => decode("RKB1:" + btoa("{}")));
});

test("hızlı ucuzlatma kontrolü: dış duvarı düşürme önerilmez, iç duvarı önerilir", async () => {
  const { suggestions: sg } = await import("../src/logic.js");
  const b = box("metal");
  // TC'siz ikinci oda (doğuda), ortak duvar metal; dışı metal
  setPiece(b, "f", cellKey(1, 0), { tier: "metal" });
  for (const k of [edgeKey("h", 1, 0, 0), edgeKey("h", 1, 1, 0), edgeKey("v", 2, 0, 0)]) setPiece(b, "e", k, { t: "wall", tier: "metal" });
  setPiece(b, "c", ceilKey(1, 0, 1), { t: "floor", tier: "metal" });
  const keys = sg(b).down.map(d => d.changes[0].key);
  assert.ok(!keys.includes(edgeKey("h", 0, 0, 0)), "TC odasının dış duvarı");
  assert.ok(keys.includes(edgeKey("h", 1, 0, 0)), "boş odanın dış duvarı raid'i değiştirmez");
});

test("patlayıcı seçimi: sadece roket", async () => {
  const { setExplosives, pathExplosives } = await import("../src/logic.js");
  setExplosives(["rocket"]);
  const p = raidPath(box(), "tc");
  assert.deepEqual(Object.keys(pathExplosives(p)), ["rocket"]);
  setExplosives(["c4", "rocket", "satchel", "ammo", "beancan", "hv"]);
  assert.equal(raidPath(box(), "tc").sulfur, targetCost("stwall"));
});
