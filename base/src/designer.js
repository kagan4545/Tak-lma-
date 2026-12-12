// Base tasarlayıcı: oyuncuların kullandığı kalıplardan (kare çekirdek, petek/honeycomb, üçgen airlock,
// yüksek temelli TC bunker, katlı ev) rastgele modeller üretir, raid ve upkeep'e göre puanlar.
// Arayüzden bağımsız; node ile test edilir.
import {
  createBase, addFoundation, addEdge, addFloor, addBlock, addItem, addStair, polyEdges, polyKey, midKey, outward,
  raidPath, upkeep, checks, buildCost,
} from "./logic.js";

const sq = (i, j) => ({ s: "sq", x: 1.5 + 3 * i, z: 1.5 + 3 * j, r: 0 });
const pick = (rng, a) => a[Math.floor(rng() * a.length)];

// Rastgele model ayarları; mutate: iyi bir modelin bir ayarını değiştirerek yeni model
export const OPTIONS = {
  w: [1, 2, 3], d: [1, 2, 3], floors: [1, 2, 3], hc: [0, 1, 2], hcTier: ["stone", "metal"], outTier: ["stone", "metal", "hq"],
  inTier: ["stone", "metal"], floorTier: ["stone", "metal"], door: ["metal", "hq"], inner: ["all", "tc"], bunker: [false, true], tcTop: [false, true],
};
export function randomParams(rng = Math.random) { const p = {}; for (const k in OPTIONS) p[k] = pick(rng, OPTIONS[k]); return p; }
export function mutate(p, rng = Math.random) {
  const q = { ...p }, ks = Object.keys(OPTIONS), n = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < n; i++) { const k = pick(rng, ks); q[k] = pick(rng, OPTIONS[k]); }
  return q;
}
export const sig = p => Object.keys(OPTIONS).map(k => p[k]).join("|");

// Ayarlardan base kur
export function build(P, people = 3) {
  const b = createBase(), W = P.w, D = P.d, Lv = P.floors;
  const core = [], cell = new Map();
  for (let i = 0; i < W; i++) for (let j = 0; j < D; j++) { const p = sq(i, j); core.push(p); cell.set(polyKey(p), { i, j, p }); }
  const ent = sq(0, 0), [ea, ec] = polyEdges(ent).find(([a, c]) => Math.abs(a.z) < 0.01 && Math.abs(c.z) < 0.01); // giriş: güney kenar
  // Petek (honeycomb): çekirdeğin dış kenarlarına üçgen ya da kare hücre
  const outerEdges = [];
  for (const p of core) for (const [a, c] of polyEdges(p)) { const q = outward(p, a, c, "sq"); if (!cell.has(polyKey(q))) outerEdges.push({ p, a, c }); }
  const isEnt = e => midKey(e.a, e.c) === midKey(ea, ec);
  const comb = P.hc ? outerEdges.filter(e => !isEnt(e)).map(e => outward(e.p, e.a, e.c, P.hc === 1 ? "tri" : "sq")) : [];
  const air = outward(ent, ea, ec, "tri");
  // Temeller
  for (const p of core) addFoundation(b, p, "stone");
  for (const p of comb) addFoundation(b, p, "stone");
  addFoundation(b, air, "stone");
  // Kenar paylaşımı
  const owners = new Map();
  for (const p of [...core, ...comb, air]) for (const [a, c] of polyEdges(p)) { const k = midKey(a, c); if (!owners.has(k)) owners.set(k, { a, c, ps: [] }); owners.get(k).ps.push(p); }
  const isCore = p => cell.has(polyKey(p));
  // TC ve merdiven hücreleri: TC girişten en uzak hücrede
  const dist = new Map([[polyKey(ent), 0]]), queue = [ent], prev = new Map();
  while (queue.length) {
    const p = queue.shift();
    for (const [a, c] of polyEdges(p)) { const q = outward(p, a, c, "sq"); const k = polyKey(q); if (cell.has(k) && !dist.has(k)) { dist.set(k, dist.get(polyKey(p)) + 1); prev.set(k, p); queue.push(q); } }
  }
  const far = core.reduce((m, p) => dist.get(polyKey(p)) > dist.get(polyKey(m)) ? p : m, ent);
  const bunker = P.bunker && Lv >= 2 && core.length >= 2;
  const tcLv = bunker ? 0 : P.tcTop ? Lv - 1 : 0, tcCell = core.length > 1 ? far : ent;
  const stairCell = ent;
  // Giriş → TC yolundaki iç kenarlar kapı olur
  const doorEdges = new Set();
  if (!bunker) { let k = polyKey(tcCell); while (prev.has(k)) { const p = prev.get(k), q = cell.get(k).p; const e = polyEdges(q).find(([a, c]) => polyKey(outward(q, a, c, "sq")) === polyKey(p)); doorEdges.add(midKey(e[0], e[1])); k = polyKey(p); } }
  const tcEdges = new Set(polyEdges(tcCell).map(([a, c]) => midKey(a, c)));
  // Bunker: TC'nin komşu çekirdek hücreleri yüksek temelle dolar; TC'ye üstten HQ kapakla girilir
  const blocks = new Set();
  if (bunker) for (const [a, c] of polyEdges(tcCell)) { const q = outward(tcCell, a, c, "sq"), k = polyKey(q); if (cell.has(k) && k !== polyKey(stairCell)) blocks.add(k); }
  for (const k of blocks) addBlock(b, cell.get(k).p, 0, P.inTier);
  // Duvarlar
  for (const [k, e] of owners) for (let z = 0; z < Lv; z++) {
    const ps = e.ps, inCore = ps.filter(isCore).length, hasAir = ps.includes(air), hasComb = ps.some(p => comb.includes(p));
    if (z > 0 && hasAir && ps.length === 1) continue;              // airlock tek kat
    if (ps.length === 2 && inCore === 2) {                         // çekirdek iç kenarı
      const nearTc = z === tcLv && tcEdges.has(k);
      if (P.inner === "tc" && !nearTc && !(bunker && z === 0)) continue;
      const door = z === tcLv && doorEdges.has(k);
      addEdge(b, e.a, e.c, z, door ? { t: "doorway", tier: P.inTier, door: P.door } : { t: "wall", tier: P.inTier });
    } else if (inCore === 1) {                                     // çekirdeğin dış kenarı
      if (z === 0 && hasAir) addEdge(b, e.a, e.c, 0, { t: "doorway", tier: P.outTier, door: P.door });
      else addEdge(b, e.a, e.c, z, { t: "wall", tier: P.outTier });
    } else if (ps.length === 1) {                                  // en dış kenar (petek ya da airlock)
      if (hasAir) continue;
      addEdge(b, e.a, e.c, z, { t: "wall", tier: P.hcTier });
    } else if (hasComb && z < Lv) addEdge(b, e.a, e.c, z, { t: "wall", tier: P.hcTier }); // iki petek hücresi arası
  }
  // Airlock dış kenarları: biri kapı, biri duvar
  polyEdges(air).forEach(([a, c], idx) => { const k = midKey(a, c); if (k === midKey(ea, ec)) return; addEdge(b, a, c, 0, idx === 1 ? { t: "doorway", tier: P.outTier, door: P.door } : { t: "wall", tier: P.outTier }); });
  addFloor(b, air, 1, { t: "floor", tier: P.floorTier });
  // Katlar ve tavan; merdiven hücresinde kat çerçevesi + kapak
  for (let z = 1; z <= Lv; z++) {
    for (const p of core) {
      const k = polyKey(p);
      if (z < Lv && k === polyKey(stairCell)) addFloor(b, p, z, { t: "frame", tier: P.floorTier, door: P.door });
      else if (bunker && z === 1 && k === polyKey(tcCell)) addFloor(b, p, z, { t: "frame", tier: P.floorTier, door: "hq" });
      else addFloor(b, p, z, { t: "floor", tier: P.floorTier });
    }
    for (const p of comb) addFloor(b, p, z, { t: "floor", tier: P.floorTier });
  }
  for (let z = 0; z < Lv - 1; z++) addStair(b, stairCell, z, { t: "u", tier: P.inTier });
  // Eşyalar: TC, kişi başı 2 kutu ve 1 yatak
  addItem(b, tcCell, tcLv, { t: "tc" });
  const free = [];
  for (let z = 0; z < Lv; z++) for (const p of core) { const k = polyKey(p); if ((k === polyKey(tcCell) && z === tcLv) || (z === 0 && blocks.has(k)) || (k === polyKey(stairCell) && z < Lv - 1) || (bunker && k === polyKey(tcCell))) continue; free.push([p, z]); }
  let boxes = people * 2, beds = people;
  for (const [p, z] of free) {
    if (boxes > 0) { const n = Math.min(4, boxes); addItem(b, p, z, { t: "box", n }); boxes -= n; }
    else if (beds > 0) { const n = Math.min(4, beds); addItem(b, p, z, { t: "bed", n }); beds -= n; }
  }
  return b;
}

// Upkeep'in kabaca "taş değeri" (toplama zahmetine göre): odun 0.5, taş 1, metal 2, HQM 60
const W8 = { wood: 0.5, stones: 1, frags: 2, hqm: 60 };
export const upkeepValue = u => Object.keys(W8).reduce((s, k) => s + (u[k] || 0) * W8[k], 0);
export const BUDGET = { cheap: 1200, mid: 2000, rich: 3500 }; // kişi başı günlük taş değeri

export function score(b, people = 3, budget = "mid") {
  const tc = raidPath(b, "tc"), box = raidPath(b, "box");
  const u = upkeep(b), uv = upkeepValue(u), limit = BUDGET[budget] * people;
  const ck = checks(b, people), bad = ck.filter(c => !c.ok && !/sülfür|sulfur/i.test(c.text)).length;
  const raid = tc ? tc.sulfur : 0, loot = box ? box.sulfur : raid;
  const fit = uv <= limit ? 1 : (limit / uv) ** 2; // bütçeyi aşan model hızla puan kaybeder
  return { raid, loot, upkeep: u, uv: Math.round(uv), limit, bad, value: Math.min(raid, loot) * fit - bad * 4000, cost: buildCost(b) };
}

// Tek adım: rastgele ya da iyi modelin varyasyonu
export function step(state, people, budget, rng = Math.random) {
  const P = state.top.length && rng() < 0.6 ? mutate(pick(rng, state.top.slice(0, 3)).P, rng) : randomParams(rng);
  const k = sig(P); state.tried++;
  if (state.seen.has(k)) return; state.seen.add(k);
  const b = build(P, people), name = describe(P, x => x);
  const s = score(b, people, budget), same = state.top.findIndex(t => t.name === name); // aynı tarifteki modellerden sadece en iyisi
  if (same >= 0) { if (state.top[same].s.value >= s.value) return; state.top.splice(same, 1); }
  state.top.push({ P, s, name }); state.top.sort((x, y) => y.s.value - x.s.value); state.top.length = Math.min(state.top.length, 5);
}
export const newSearch = () => ({ tried: 0, seen: new Set(), top: [] });

// Modelin kısa adı
export function describe(P, L) {
  const parts = [`${Math.max(P.w, P.d)}×${Math.min(P.w, P.d)}`, L(`${P.floors} kat`, `${P.floors} floor${P.floors > 1 ? "s" : ""}`)];
  if (P.hc) parts.push(P.hc === 1 ? L("üçgen petek", "triangle honeycomb") : L("kare petek", "square honeycomb"));
  if (P.bunker && P.floors >= 2 && P.w * P.d >= 2) parts.push(L("TC bunker", "TC bunker"));
  parts.push(L({ stone: "taş", metal: "metal", hq: "HQ" }[P.outTier] + " dış", `${P.outTier} outside`));
  parts.push(L(P.door === "hq" ? "HQ kapı" : "metal kapı", P.door === "hq" ? "HQ doors" : "metal doors"));
  return parts.join(" · ");
}
