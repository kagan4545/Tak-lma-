import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createBase, addFoundation, addBlock, addFloor, addEdge, addItem, polyEdges, outward, verts, polyKey,
  buildCost, upkeep, raidPath, suggestions, checks, encode, decode, targetCost, setExplosives, pathExplosives,
} from "../src/logic.js";

const SQ = { s: "sq", x: 1.5, z: 1.5, r: 0 };
// Tek oda: temel, dört kenar, tavan, TC. door: ilk kenar kapı yeri olur
function room(tier = "stone", door = null, poly = SQ) {
  const b = createBase();
  addFoundation(b, poly, tier);
  polyEdges(poly).forEach(([a, c], i) => addEdge(b, a, c, 0, i === 0 && door ? { t: "doorway", tier, door } : { t: "wall", tier }));
  addFloor(b, poly, 1, { t: "floor", tier });
  addItem(b, poly, 0, { t: "tc" });
  return b;
}

test("taş oda: en ucuz yol bir taş duvar", () => {
  const p = raidPath(room(), "tc");
  assert.equal(p.sulfur, targetCost("stwall"));
  assert.equal(p.steps.length, 1);
});

test("metal kapı: kapı ile duvardan ucuz olan", () => {
  const p = raidPath(room("stone", "metal"), "tc");
  assert.equal(p.sulfur, Math.min(targetCost("sdoor"), targetCost("stwall")));
});

test("kapısız kapı yeri ve eksik duvar: 0; twig 0; TC yoksa null", () => {
  assert.equal(raidPath(room("stone", "none"), "tc").sulfur, 0);
  const b = room(); delete b.edge[Object.keys(b.edge)[1]];
  assert.equal(raidPath(b, "tc").sulfur, 0);
  assert.equal(raidPath(room("twig"), "tc").sulfur, 0);
  const c = room(); c.item = {};
  assert.equal(raidPath(c, "tc"), null);
});

test("üçgen: kareye bitişik üçgen oda, TC üçgende", () => {
  const b = room("metal"); b.item = {};
  const [a, c] = polyEdges(SQ)[1];
  const tri = outward(SQ, a, c, "tri");
  // üçgen kare kenarını paylaşır
  const near = q => verts(tri).some(v => Math.hypot(v.x - q.x, v.z - q.z) < 1e-6);
  assert.ok(near(a) && near(c));
  addFoundation(b, tri, "stone");
  polyEdges(tri).forEach(([x, y]) => addEdge(b, x, y, 0, { t: "wall", tier: "stone" })); // ortak kenar taşa döner
  addFloor(b, tri, 1, { t: "floor", tier: "stone" });
  addItem(b, tri, 0, { t: "tc" });
  assert.equal(raidPath(b, "tc").sulfur, targetCost("stwall"));
  assert.equal(Object.keys(b.edge).length, 6); // 4 + 3 - 1 ortak
});

test("yüksek temel (bunker): tavan yerine dolu blok kırılır", () => {
  const b = room("hq");
  delete b.floor[Object.keys(b.floor)[0]];
  addBlock(b, SQ, 1, "stone");                 // odanın üstü taş dolu blok
  // yanlar HQ, üst taş blok: en ucuz = bloğu kır (taş duvarla aynı)
  assert.equal(raidPath(b, "tc").sulfur, targetCost("stwall"));
  assert.ok(raidPath(b, "tc").steps.some(s => s.layer === "block"));
});

test("maliyet ve upkeep", () => {
  const c = buildCost(room());
  assert.equal(c.stones, 300 + 1200 + 150);
  assert.equal(c.wood, 1000 + 50 + 4 * 50 + 25); // TC + önce konan twig odunu
  assert.equal(c.blocks, 6);
  assert.equal(upkeep(room()).stones, 165);
  // kapı da upkeep'e eklenir (metal kapı 150 frag → %10 = 15); twig odunu upkeep'e girmez
  const u = upkeep(room("stone", "metal"));
  assert.equal(u.frags, 15); assert.equal(u.wood, undefined); assert.equal(u.gears, undefined);
});

test("öneriler ve 2-3 kişi kontrolü", () => {
  assert.ok(suggestions(room("stone", "metal")).up.length > 0);
  assert.ok(checks(room(), 2).some(x => !x.ok && /yatak|bed/i.test(x.text)));
});

test("patlayıcı seçimi: sadece roket", () => {
  setExplosives(["rocket"]);
  assert.deepEqual(Object.keys(pathExplosives(raidPath(room(), "tc"))), ["rocket"]);
  setExplosives(["c4", "rocket", "satchel", "ammo", "beancan", "hv"]);
  assert.equal(raidPath(room(), "tc").sulfur, targetCost("stwall"));
});

test("base kodu: geri döner, eski kod çevrilir, bozuk kod hata atar", () => {
  const b = room("metal", "hq");
  assert.deepEqual(decode(encode(b)), b);
  const v1 = "RKB1:" + Buffer.from(JSON.stringify({ v: 1, f: { "0,0": { tier: "stone" } }, e: { "h,0,0,0": { t: "wall", tier: "stone" }, "h,0,1,0": { t: "wall", tier: "stone" }, "v,0,0,0": { t: "wall", tier: "stone" }, "v,1,0,0": { t: "wall", tier: "stone" } }, c: { "0,0,1": { t: "floor", tier: "stone" } }, d: { "0,0,0": { t: "tc" } } })).toString("base64");
  const m = decode(v1);
  assert.equal(Object.keys(m.edge).length, 4);
  assert.ok(m.found[polyKey(SQ)]);
  assert.equal(raidPath(m, "tc").sulfur, targetCost("stwall"));
  assert.throws(() => decode("çöp"));
  assert.throws(() => decode("RKB2:" + Buffer.from("{}").toString("base64")));
});

test("güncel oyun maliyetleri (wiki.rustclash.com)", () => {
  const tri = { s: "tri", x: 0, z: 0, r: 0 };
  const one = (fn) => { const b = createBase(); fn(b); return buildCost(b); };
  const [a, c] = polyEdges(SQ)[0];
  assert.equal(one(b => addEdge(b, a, c, 0, { t: "low", tier: "stone" })).stones, 150);
  assert.equal(one(b => addEdge(b, a, c, 0, { t: "doorway", tier: "hq", door: "none" })).hqm, 18);
  assert.equal(one(b => addFloor(b, tri, 1, { t: "roof", tier: "stone" })).stones, 150);
  assert.equal(one(b => addFloor(b, tri, 1, { t: "frame", tier: "hq", door: "none" })).hqm, 7);
  const h = one(b => addFloor(b, SQ, 1, { t: "frame", tier: "twig", door: "hq" }));
  assert.equal(h.hqm, 35); assert.equal(h.gears, 6); assert.equal(h.rope, 1);
  const bed = one(b => addItem(b, SQ, 0, { t: "bed" }));
  assert.equal(bed.cloth, 60); assert.equal(bed.sewing, 2);
});
