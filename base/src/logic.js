// Base Yapım: base modeli (kare + üçgen + yüksek temel), yapı maliyeti, upkeep, en ucuz raid yolu ve öneriler.
// Arayüzden bağımsız; node ile test edilir (base/test).
import { L, fmt, EXP, ORDER, TARGETS, methods, state } from "./engine.gen.js";

/* ───────── Geometri ─────────
   Kare kenarı 3 m; üçgen eşkenar, kenarı 3 m. Düzlem: x, z (metre). Açı: atan2(z, x).
   Parça yeri bir çokgenle tanımlanır: { s: "sq" | "tri", x, z, r } (merkez ve dönüş). */
export const S = 3;
const R3 = Math.sqrt(3);
export const INR = { sq: S / 2, tri: S / (2 * R3) };              // iç yarıçap
const CIR = { sq: S / Math.SQRT2, tri: S / R3 };                   // dış yarıçap
const f2 = v => { const s = (Math.round(v * 100) / 100).toFixed(2); return s === "-0.00" ? "0.00" : s; };
export function verts(p) {
  const n = p.s === "sq" ? 4 : 3, a0 = p.s === "sq" ? Math.PI / 4 : -Math.PI / 2, out = [];
  for (let k = 0; k < n; k++) { const a = p.r + a0 + k * 2 * Math.PI / n; out.push({ x: p.x + CIR[p.s] * Math.cos(a), z: p.z + CIR[p.s] * Math.sin(a) }); }
  return out;
}
export const polyEdges = p => verts(p).map((a, i, v) => [a, v[(i + 1) % v.length]]);
export const polyKey = p => `${p.s}:${f2(p.x)}:${f2(p.z)}`;
export const midKey = (a, b) => `${f2((a.x + b.x) / 2)}:${f2((a.z + b.z) / 2)}`;
export const lk = (k, lv) => `${k}@${lv}`;
export const geo = o => ({ s: o.s, x: o.x, z: o.z, r: o.r });
// (a, b) kenarına, p'nin dışına doğru yeni bir çokgen
export function outward(p, a, b, s) {
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
  let nx = mx - p.x, nz = mz - p.z; const d = Math.hypot(nx, nz); nx /= d; nz /= d;
  return { s, x: mx + nx * INR[s], z: mz + nz * INR[s], r: s === "sq" ? Math.atan2(nz, nx) : Math.atan2(-nz, -nx) - Math.PI / 2 };
}
export function inside(p, x, z) {
  const v = verts(p); let c = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) if ((v[i].z > z) !== (v[j].z > z) && x < (v[j].x - v[i].x) * (z - v[i].z) / (v[j].z - v[i].z) + v[i].x) c = !c;
  return c;
}
// İki çokgen üst üste mi (komşu değil)
export const overlaps = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) < INR[p.s] + INR[q.s] - 0.15;

/* ───────── Model ─────────
   found: temel (zeminde)       { s,x,z,r, tier }                         anahtar polyKey
   block: yüksek temel (bunker) { s,x,z,r, lv, tier }  lv. katı tamamen doldurur (içi dolu)   anahtar polyKey@lv
   floor: kat / çatı            { s,x,z,r, lv, t: floor|frame|roof, tier, door? }  lv ≥ 1: lv. katın zemini
   edge:  kenar parçası         { ax,az,bx,bz, lv, t: wall|doorway|window|frame|half|low, tier, door? }  anahtar midKey@lv
   stair: merdiven              { s,x,z,r, lv, t: u|l|spiral, rot }
   item:  eşya                  { s,x,z,r, lv, t: tc|box|bed, n } */
export const TIERS = ["twig", "wood", "stone", "metal", "hq"];
export const LAYERS = ["found", "block", "floor", "edge", "stair", "item"];
// Temel yüksekliği: Rust'ta temel serbest konurken biraz yukarı/aşağı konabilir, eteği yere kadar uzar.
export const FH_MIN = 0.5, FH_MAX = 3, FH_DEFAULT = 1;
export const createBase = () => ({ found: {}, block: {}, floor: {}, edge: {}, stair: {}, item: {} });
export function setPiece(b, layer, key, piece) { if (piece) b[layer][key] = piece; else delete b[layer][key]; }
export const addFoundation = (b, p, tier) => (b.found[polyKey(p)] = { ...geo(p), tier }, polyKey(p));
export const addBlock = (b, p, lv, tier) => (b.block[lk(polyKey(p), lv)] = { ...geo(p), lv, tier }, lk(polyKey(p), lv));
export const addFloor = (b, p, lv, o) => (b.floor[lk(polyKey(p), lv)] = { ...geo(p), lv, ...o }, lk(polyKey(p), lv));
export const addEdge = (b, a, c, lv, o) => (b.edge[lk(midKey(a, c), lv)] = { ax: a.x, az: a.z, bx: c.x, bz: c.z, lv, ...o }, lk(midKey(a, c), lv));
export const addItem = (b, p, lv, o) => (b.item[lk(polyKey(p), lv)] = { ...geo(p), lv, ...o }, lk(polyKey(p), lv));
export const addStair = (b, p, lv, o) => (b.stair[lk(polyKey(p), lv)] = { ...geo(p), lv, rot: 0, ...o }, lk(polyKey(p), lv));
// Tüm zemin çokgenleri (temel + yüksek temel + katlar), anahtar → çokgen
export function footprints(b) {
  const m = new Map();
  for (const l of ["found", "block", "floor"]) for (const k in b[l]) { const p = b[l][k], pk = polyKey(p); if (!m.has(pk)) m.set(pk, geo(p)); }
  return m;
}

/* ───────── Maliyet verisi (yaklaşık; Rust wiki, değişebilir) ───────── */
// Kaynak: wiki.rustclash.com (Aralık 2026). Parça payları tam bloğa göre (temel/duvar = 1).
const FULL = { twig: { wood: 50 }, wood: { wood: 200 }, stone: { stones: 300 }, metal: { frags: 200 }, hq: { hqm: 25 } };
const SHARE = {
  found: { sq: 1, tri: 0.5 }, floor: { sq: 0.5, tri: 0.25 }, frame: { sq: 0.5, tri: 0.25 }, roof: { sq: 0.5, tri: 0.5 },
  wall: 1, doorway: 0.7, window: 0.7, frame_e: 0.5, half: 0.5, low: 0.5, u: 1, l: 1, steps: 0.5, ramp: 0.5, spiral: { sq: 1, tri: 1 },
};
const ITEM = {
  "door:wood": { wood: 300 }, "door:metal": { frags: 150 }, "door:hq": { hqm: 20, gears: 5 },
  "door:garage": { frags: 300, gears: 2 }, "door:dwood": { wood: 350 }, "door:dmetal": { frags: 200 }, "door:dhq": { hqm: 25, gears: 5 },
  "hatch:metal": { wood: 300, rope: 1, frags: 300, gears: 3 }, "hatch:hq": { wood: 300, rope: 1, hqm: 35, gears: 6 }, // kapak = tahta merdiven (300 wood + 1 rope) + metal
  "bars:metal": { frags: 25 }, "bars:glass": { hqm: 4 },
  tc: { wood: 1000 }, box: { wood: 250, frags: 50 }, bed: { cloth: 60, frags: 100, sewing: 2 },
};
const RES = ["wood", "stones", "frags", "hqm", "gears", "cloth", "rope", "sewing"];
export const RES_NAME = { wood: "Wood", stones: "Stones", frags: "Metal Fragments", hqm: "HQM", gears: "Gears", cloth: "Cloth", rope: "Rope", sewing: "Sewing Kit" };
const zero = () => Object.fromEntries(RES.map(r => [r, 0]));
const addTo = (acc, obj, k = 1) => { for (const r in obj) acc[r] += Math.ceil(obj[r] * k - 1e-9); };
const share = (layer, p) => {
  if (layer === "found" || layer === "block") return SHARE.found[p.s];
  if (layer === "floor") return SHARE[p.t][p.s];
  if (layer === "stair") return p.t === "spiral" ? SHARE.spiral[p.s] : SHARE[p.t];
  return p.t === "frame" ? SHARE.frame_e : SHARE[p.t];
};
const extraItem = (layer, p) => layer === "edge" ? (p.t === "doorway" || p.t === "frame" ? "door:" + p.door : p.t === "window" ? "bars:" + p.door : null) : layer === "floor" && p.t === "frame" ? "hatch:" + p.door : null;
// Bir parçanın maliyeti (blok + üstündeki kapı/kapak/parmaklık)
export function pieceCost(layer, p) {
  const block = zero(), extra = zero();
  if (layer === "item") { addTo(extra, ITEM[p.t] || {}, p.n || 1); return { block, extra }; }
  addTo(block, FULL[p.tier], share(layer, p));
  if (p.tier !== "twig") addTo(block, FULL.twig, share(layer, p)); // oyunda önce twig konur; o odun geri gelmez
  const it = extraItem(layer, p); if (it && ITEM[it]) addTo(extra, ITEM[it]);
  return { block, extra };
}
const BLOCK_LAYERS = ["found", "block", "floor", "edge", "stair"];
export function buildCost(b) {
  const c = zero(); let blocks = 0;
  for (const layer of LAYERS) for (const k in b[layer]) { const { block, extra } = pieceCost(layer, b[layer][k]); addTo(c, block); addTo(c, extra); if (layer !== "item") blocks++; }
  return { ...c, blocks };
}
// Günlük upkeep (wiki.facepunch.com/rust/the_tool_cupboard): yapı blokları + kapı, kapak ve pencere parçaları.
// Oran yapı bloğu sayısına göre kademeli (ilk 15 blok %10, 50'ye kadar %15, 125'e kadar %20, sonrası %33,3).
// Kapı/kapakta sadece ana malzeme sayılır (dişli, ip ve merdiven odunu sayılmaz; ör. metal kapı 15–50 frag).
const UPKEEP_ITEM = {
  "door:wood": { wood: 300 }, "door:metal": { frags: 150 }, "door:hq": { hqm: 20 }, "door:garage": { frags: 300 },
  "door:dwood": { wood: 350 }, "door:dmetal": { frags: 200 }, "door:dhq": { hqm: 25 },
  "hatch:metal": { frags: 300 }, "hatch:hq": { hqm: 35 }, "bars:metal": { frags: 25 }, "bars:glass": { hqm: 4 },
};
export function upkeepRate(n) {
  if (!n) return 0;
  const seg = (a, c) => Math.max(0, Math.min(n, c) - a);
  return (seg(0, 15) * 0.1 + seg(15, 50) * 0.15 + seg(50, 125) * 0.2 + seg(125, Infinity) * 0.333) / n;
}
export function upkeep(b) {
  const c = zero(); let n = 0;
  for (const layer of BLOCK_LAYERS) for (const k in b[layer]) {
    const p = b[layer][k], it = UPKEEP_ITEM[extraItem(layer, p)] || {};
    for (const x in FULL[p.tier]) c[x] += FULL[p.tier][x] * share(layer, p);
    for (const x in it) c[x] += it[x];
    n++;
  }
  const rate = upkeepRate(n), out = {};
  for (const r of RES) if (c[r]) out[r] = Math.ceil(c[r] * rate - 1e-9);
  return out;
}

/* ───────── Raid maliyeti ───────── */
const WALL_T = { wood: "wwall", stone: "stwall", metal: "smwall", hq: "awall" };
const DOOR_T = { wood: "wdoor", metal: "sdoor", hq: "adoor", garage: "gdoor", dwood: "wddoor", dmetal: "sddoor", dhq: "addoor" };
const HATCH_T = { sq: { metal: "hatch", hq: "ahatch" }, tri: { metal: "thatch", hq: "athatch" } };
const best = new Map();
// Kullanılabilir patlayıcılar (RaidKit ile aynı kimlikler); en az biri açık kalır
export const EXPLOSIVES = ORDER.filter(k => k !== "he");
export function setExplosives(list) {
  const on = EXPLOSIVES.filter(k => list.includes(k));
  for (const k of ORDER) state.enabled[k] = on.includes(k);
  if (!on.length) state.enabled.c4 = true;
  best.clear();
}
export function bestMethod(id) {
  if (!best.has(id)) { const t = TARGETS.find(x => x.id === id); best.set(id, methods(t)[0] || null); }
  return best.get(id);
}
export const targetCost = id => bestMethod(id)?.sulfur ?? Infinity;
export const methodLabel = m => m ? ORDER.filter(k => m.parts[k]).map(k => `${fmt(m.parts[k])} ${EXP[k].name}`).join(" + ") : "";

// Parçayı geçmenin en ucuz yolu: { sulfur, via: hedef kimliği | null, what: frame|door|open }
// Temel ve yüksek temelin canı ve koruması aynı seviyedeki duvarla aynı sayılır.
export function pieceRaid(layer, p) {
  if (layer === "edge" && p.t === "low") return { sulfur: 0, via: null, what: "open" }; // alçak duvarın üstünden atlanır
  const frame = p.tier === "twig" ? { sulfur: 0, via: null, what: "frame" } : { sulfur: targetCost(WALL_T[p.tier]), via: WALL_T[p.tier], what: "frame" };
  let alt = null;
  if (layer === "edge" && (p.t === "doorway" || p.t === "frame")) alt = DOOR_T[p.door] ? { sulfur: targetCost(DOOR_T[p.door]), via: DOOR_T[p.door], what: "door" } : { sulfur: 0, via: null, what: "open" };
  if (layer === "floor" && p.t === "frame") { const h = HATCH_T[p.s][p.door]; alt = h ? { sulfur: targetCost(h), via: h, what: "door" } : { sulfur: 0, via: null, what: "open" }; }
  return alt && alt.sulfur <= frame.sulfur ? alt : frame;
}
const PIECE_NAME = {
  found: { sq: ["Temel", "Foundation"], tri: ["Üçgen temel", "Triangle foundation"] },
  block: { sq: ["Yüksek temel", "Stacked foundation"], tri: ["Yüksek üçgen temel", "Stacked triangle foundation"] },
  floor: { sq: ["Kat", "Floor"], tri: ["Üçgen kat", "Triangle floor"] }, frame_f: { sq: ["Kat çerçevesi", "Floor frame"], tri: ["Üçgen kat çerçevesi", "Triangle floor frame"] },
  roof: { sq: ["Çatı", "Roof"], tri: ["Üçgen çatı", "Triangle roof"] },
  wall: ["Duvar", "Wall"], doorway: ["Kapı yeri", "Doorway"], window: ["Pencere", "Window"], frame: ["Duvar çerçevesi", "Wall frame"], half: ["Yarım duvar", "Half wall"], low: ["Alçak duvar", "Low wall"],
  u: ["U merdiven", "U-shaped stairs"], l: ["L merdiven", "L-shaped stairs"], steps: ["Temel basamağı", "Foundation steps"], ramp: ["Rampa", "Ramp"], spiral: { sq: ["Döner merdiven", "Spiral stairs"], tri: ["Üçgen döner merdiven", "Spiral triangle stairs"] },
};
export const TIER_NAME = { twig: ["Twig", "Twig"], wood: ["Ahşap", "Wood"], stone: ["Taş", "Stone"], metal: ["Metal", "Metal"], hq: ["HQ", "HQ"] };
export const DOOR_NAME = { none: ["Kapısız", "No door"], wood: ["Ahşap kapı", "Wooden door"], metal: ["Metal kapı", "Sheet metal door"], hq: ["HQ kapı", "Armored door"], garage: ["Garaj kapısı", "Garage door"], dwood: ["Ahşap çift kapı", "Wood double door"], dmetal: ["Metal çift kapı", "Sheet metal double door"], dhq: ["HQ çift kapı", "Armored double door"] };
export function pieceName(layer, p) {
  const n = layer === "found" || layer === "block" ? PIECE_NAME[layer][p.s] : layer === "floor" ? (p.t === "frame" ? PIECE_NAME.frame_f : PIECE_NAME[p.t])[p.s] : layer === "stair" ? (p.t === "spiral" ? PIECE_NAME.spiral[p.s] : PIECE_NAME[p.t]) : PIECE_NAME[p.t];
  return L(...TIER_NAME[p.tier]) + " " + L(...n).toLowerCase();
}

/* ───────── Hücre grafiği ─────────
   Düğümler: her zemin çokgeni × her kat (0..üst kat) + Dışarısı (0).
   Geçiş: komşu çokgen ya da dışarı (kenar parçası), bir üst kat (kat parçası).
   Yüksek temel düğümü doludur: içinden geçmek onu kırmak demek (maliyetin yarısı girişte, yarısı çıkışta). */
function graph(b) {
  const F = footprints(b); if (!F.size) return null;
  let top = 0;
  for (const l of ["block", "floor", "edge", "stair", "item"]) for (const k in b[l]) top = Math.max(top, b[l][k].lv);
  const keys = [...F.keys()], idx = new Map(keys.map((k, i) => [k, i])), P = keys.length;
  const node = (pi, z) => 1 + z * P + pi, N = 1 + (top + 1) * P;
  const solid = new Float64Array(N), solidKey = new Array(N);
  for (const k in b.block) { const p = b.block[k], n = node(idx.get(polyKey(p)), p.lv); solid[n] = pieceRaid("block", p).sulfur; solidKey[n] = k; }
  const adj = Array.from({ length: N }, () => []), link = new Map(); // link: katman|anahtar → [u, v]
  const con = (u, v, layer, key) => { adj[u].push([v, layer, key]); adj[v].push([u, layer, key]); if (key) link.set(layer + "|" + key, [u, v]); };
  const shared = new Map(); // kenar → çokgenler
  keys.forEach((k, pi) => { for (const [a, c] of polyEdges(F.get(k))) { const m = midKey(a, c); if (!shared.has(m)) shared.set(m, []); shared.get(m).push(pi); } });
  for (const [m, ps] of shared) for (let z = 0; z <= top; z++) {
    const key = lk(m, z), has = b.edge[key] ? key : null;
    con(node(ps[0], z), ps.length === 1 ? 0 : node(ps[1], z), "edge", has);
  }
  keys.forEach((k, pi) => { for (let z = 0; z <= top; z++) { const fk = lk(k, z + 1); con(node(pi, z), z === top ? 0 : node(pi, z + 1), "floor", b.floor[fk] ? fk : null); } });
  const targets = t => Object.values(b.item).filter(it => it.t === t).map(it => { const pi = idx.get(polyKey(it)); return pi === undefined ? -1 : node(pi, it.lv); }).filter(n => n > 0 && !solid[n]);
  const pos = n => { const z = Math.floor((n - 1) / P), p = F.get(keys[(n - 1) % P]); return { x: p.x, z: p.z, lv: z }; };
  return { N, adj, link, targets, pos, solid, solidKey };
}
// Dijkstra: kaynaklardan tüm düğümlere en ucuz maliyet (stop: bu düğümlerden birine varınca dur)
function field(b, G, sources, stop) {
  const dist = new Float64Array(G.N).fill(Infinity), prev = new Int32Array(G.N).fill(-1), via = new Array(G.N), heap = [];
  const push = (d, n) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
  const cost = new Map();
  const c = (layer, key) => { if (!key) return 0; const ck = layer + key; if (!cost.has(ck)) cost.set(ck, pieceRaid(layer, b[layer][key]).sulfur); return cost.get(ck); };
  for (const n of sources) { dist[n] = 0; push(0, n); }
  let hit = -1;
  while (heap.length) {
    const [d, n] = pop();
    if (d > dist[n]) continue;
    if (stop && stop.has(n)) { hit = n; break; }
    for (const [m, layer, key] of G.adj[n]) { const nd = d + c(layer, key) + (G.solid[n] + G.solid[m]) / 2; if (nd < dist[m]) { dist[m] = nd; prev[m] = n; via[m] = [layer, key]; push(nd, m); } }
  }
  return { dist, prev, via, hit };
}

// Hedefe (tc ya da box) dışarıdan en ucuz yol. Yoksa null.
export function raidPath(b, target = "tc") {
  const G = graph(b); if (!G) return null;
  const goals = G.targets(target); if (!goals.length) return null;
  const { dist, prev, via, hit } = field(b, G, [0], new Set(goals));
  if (hit < 0) return null;
  const steps = [], chain = [];
  for (let n = hit; n >= 0; n = prev[n]) chain.unshift(n);
  const step = (layer, key) => { const p = b[layer][key], r = pieceRaid(layer, p); steps.push({ layer, key, piece: p, sulfur: r.sulfur, what: r.what, method: r.via ? bestMethod(r.via) : null }); };
  for (let i = 1; i < chain.length; i++) {
    const [layer, key] = via[chain[i]];
    if (key) step(layer, key);
    if (G.solid[chain[i]] || G.solidKey[chain[i]]) step("block", G.solidKey[chain[i]]);
  }
  // Çizgi: dışarıdan base'e girdiği yerden başlat
  let s0 = 1; while (s0 < chain.length - 1 && dist[chain[s0]] === 0 && dist[chain[s0 + 1]] === 0) s0++;
  return { sulfur: dist[hit], steps, nodes: chain.slice(s0).map(G.pos) };
}
// Yolun toplam patlayıcısı: { c4: 3, ammo: 120, ... }
export function pathExplosives(path) {
  const t = {};
  for (const s of path.steps) if (s.method) for (const k in s.method.parts) t[k] = (t[k] || 0) + s.method.parts[k];
  return t;
}
export const mainTarget = b => Object.values(b.item).some(d => d.t === "tc") ? "tc" : "box";
const minRaid = b => { const t = raidPath(b, "tc"), x = raidPath(b, "box"); return Math.min(t ? t.sulfur : Infinity, x ? x.sulfur : Infinity); };

/* ───────── Öneriler ───────── */
const clone = b => JSON.parse(JSON.stringify(b));
function upgrades(layer, p) {
  const out = [], i = TIERS.indexOf(p.tier);
  if (i < TIERS.length - 1) out.push({ ...p, tier: TIERS[i + 1] });
  if (layer === "edge" && p.t === "doorway") { const nx = { none: "metal", wood: "metal", metal: "hq" }[p.door]; if (nx) out.push({ ...p, door: nx }); }
  if (layer === "edge" && p.t === "frame") { const nx = { none: "garage", garage: "dhq", dwood: "dmetal", dmetal: "dhq" }[p.door]; if (nx) out.push({ ...p, door: nx }); }
  if (layer === "floor" && p.t === "frame") { const nx = { none: "metal", metal: "hq" }[p.door]; if (nx) out.push({ ...p, door: nx }); }
  if (layer === "edge" && p.t === "low") out.push({ ...p, t: "wall" });
  return out;
}
const costText = c => RES.filter(r => c[r]).map(r => `${fmt(c[r])} ${RES_NAME[r]}`).join(" + ");
const diff = (a, b) => { const d = zero(); for (const r of RES) d[r] = Math.max(0, b[r] - a[r]); return d; };
const sum = ({ block, extra }) => { const s = zero(); for (const r of RES) s[r] = block[r] + extra[r]; return s; };
const changeText = (a, b) => a.t !== b.t ? `${L("Alçak duvar", "Low wall")} → ${L("Duvar", "Wall")}` : a.tier !== b.tier ? `${L(...TIER_NAME[a.tier])} → ${L(...TIER_NAME[b.tier])}` : `${L(...(DOOR_NAME[a.door] || ["", ""]))} → ${L(...DOOR_NAME[b.door])}`;

export function suggestions(b) {
  const base = minRaid(b), up = [], down = [];
  if (!isFinite(base)) return { base, up, down };
  const path = raidPath(b, mainTarget(b));
  const tryUp = (changes, text) => {
    const nb = clone(b); for (const c of changes) nb[c.layer][c.key] = c.piece;
    const gain = minRaid(nb) - base;
    if (gain <= 0) return;
    const pay = zero();
    for (const c of changes) addTo(pay, diff(sum(pieceCost(c.layer, b[c.layer][c.key])), sum(pieceCost(c.layer, c.piece))));
    up.push({ changes, gain, text, cost: costText(pay) });
  };
  // 1) Yoldaki parçayı tek başına yükselt
  const seen = new Set();
  for (const s of path.steps) {
    if (seen.has(s.layer + s.key)) continue; seen.add(s.layer + s.key);
    for (const np of upgrades(s.layer, s.piece)) tryUp([{ layer: s.layer, key: s.key, piece: np }], `${pieceName(s.layer, s.piece)}: ${changeText(s.piece, np)}`);
  }
  // 2) Toplu: aynı seviyedeki tüm duvar/kat/yüksek temelleri ya da tüm ahşap/metal kapıları yükselt
  for (const tier of TIERS.slice(0, -1)) {
    const ch = [], nt = TIERS[TIERS.indexOf(tier) + 1];
    for (const layer of ["edge", "floor", "block"]) for (const key in b[layer]) if (b[layer][key].tier === tier) ch.push({ layer, key, piece: { ...b[layer][key], tier: nt } });
    if (ch.length > 1) tryUp(ch, L(`Tüm ${L(...TIER_NAME[tier]).toLowerCase()} parçalar → ${L(...TIER_NAME[nt])} (${ch.length} parça)`, `All ${tier} pieces → ${nt} (${ch.length} pieces)`));
  }
  { const ch = [];
    for (const layer of ["edge", "floor"]) for (const key in b[layer]) { const p = b[layer][key]; if (p.door === "metal" || p.door === "wood") ch.push({ layer, key, piece: { ...p, door: "hq" } }); }
    if (ch.length > 1) tryUp(ch, L(`Tüm ahşap/metal kapı ve kapaklar → HQ (${ch.length})`, `All wood/metal doors and hatches → HQ (${ch.length})`)); }
  up.sort((x, y) => y.gain - x.gain || x.changes.length - y.changes.length);
  const uniq = new Set();
  const upU = up.filter(u => { const k = u.text + u.gain; return uniq.has(k) ? false : uniq.add(k); })
    .filter(u => u.changes.length === 1 || !up.some(o => o.changes.length === 1 && o.gain >= u.gain)); // tek parça aynısını yapıyorsa topluyu gösterme
  // Ucuzlatma: bir parçayı bir seviye düşürmek en ucuz raid'i değiştirmiyorsa. Hızlı: dışarıdan ve hedeflerden birer kez
  // tüm düğümlere maliyet; tek parça değişince yeni en ucuz = min(eski, dış[u] + yeni + hedef[v], dış[v] + yeni + hedef[u])
  const G = graph(b), out = field(b, G, [0]).dist;
  const tg = ["tc", "box"].map(t => G.targets(t)).filter(c => c.length).map(c => field(b, G, c).dist);
  for (const layer of ["edge", "floor"]) for (const key in b[layer]) {
    const p = b[layer][key], i = TIERS.indexOf(p.tier), uv = G.link.get(layer + "|" + key);
    if (i < 3 || !uv) continue; // sadece metal ve HQ
    const np = { ...p, tier: TIERS[i - 1] }, [u, v] = uv, c = pieceRaid(layer, np).sulfur + (G.solid[u] + G.solid[v]) / 2;
    if (tg.some(d => out[u] + c + d[v] < base || out[v] + c + d[u] < base)) continue;
    down.push({ changes: [{ layer, key, piece: np }], text: `${pieceName(layer, p)}: ${changeText(p, np)}`, save: costText(diff(sum(pieceCost(layer, np)), sum(pieceCost(layer, p)))), hq: p.tier === "hq" });
  }
  down.sort((x, y) => y.hq - x.hq);
  return { base, up: upU.slice(0, 4), down: down.slice(0, 5) };
}

/* ───────── 2-3 kişi kontrolü ───────── */
export function checks(b, people = 3) {
  const n = t => Object.values(b.item).filter(d => d.t === t).reduce((s, d) => s + (d.n || 1), 0);
  const out = [], tc = raidPath(b, "tc"), sz = p => p.s === "sq" ? 1 : 0.5;
  const area = Object.values(b.found).reduce((s, f) => s + sz(f), 0) + Object.values(b.floor).filter(f => f.t !== "roof").reduce((s, f) => s + sz(f), 0);
  out.push(n("tc") ? { ok: true, text: L("TC var", "Tool Cupboard placed") } : { ok: false, text: L("TC yok: koymazsan base çürür ve herkes yapı yapar", "No TC: the base will decay and anyone can build") });
  if (tc) {
    out.push(tc.sulfur > 0 ? { ok: true, text: L("Base kapalı", "Base is sealed") } : { ok: false, text: L("Base açık: TC'ye hiçbir şey kırmadan ulaşılıyor", "Base is open: TC is reachable without breaking anything") });
    const layers = tc.steps.filter(s => s.sulfur > 0).length;
    out.push(layers >= 2 ? { ok: true, text: L(`TC'ye ${layers} katman var`, `${layers} layers to TC`) } : { ok: false, text: L("TC'ye tek katman: en az 2 kapı ya da duvar koy (airlock)", "Only 1 layer to TC: add an airlock") });
    const goal = people >= 3 ? 12000 : 8000;
    out.push(tc.sulfur >= goal ? { ok: true, text: L(`Raid ${fmt(tc.sulfur)} sülfür: ${people} kişi için iyi`, `Raid ${fmt(tc.sulfur)} sulfur: good for ${people}`) } : { ok: false, text: L(`Raid ${fmt(tc.sulfur)} sülfür: ${people} kişi için en az ${fmt(goal)} hedefle`, `Raid ${fmt(tc.sulfur)} sulfur: aim for ${fmt(goal)} with ${people} players`) });
  }
  out.push(n("bed") >= people ? { ok: true, text: L(`${n("bed")} yatak`, `${n("bed")} beds`) } : { ok: false, text: L(`Yatak az: ${n("bed")} / ${people} (her kişiye 1 yatak)`, `Not enough beds: ${n("bed")} / ${people}`) });
  out.push(n("box") >= people * 2 ? { ok: true, text: L(`${n("box")} büyük kutu`, `${n("box")} large boxes`) } : { ok: false, text: L(`Kutu az: ${n("box")} / ${people * 2} (kişi başı 2)`, `Not enough boxes: ${n("box")} / ${people * 2}`) });
  const room = people >= 3 ? 6 : 4, a = Math.round(area * 10) / 10;
  out.push(area >= room ? { ok: true, text: L(`Kullanılır alan ${a} kare: yer yeterli`, `Usable area ${a} squares: enough room`) } : { ok: false, text: L(`Kullanılır alan ${a} kare: ${people} kişi için en az ${room}`, `Usable area ${a} squares: at least ${room} for ${people}`) });
  return out;
}

/* ───────── Base kodu ───────── */
const b64e = s => typeof btoa === "function" ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, "utf8").toString("base64");
const b64d = s => typeof atob === "function" ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, "base64").toString("utf8");
export const encode = b => "RKB2:" + b64e(JSON.stringify({ v: 2, ...b }));
// Eski kare ızgara kodu (RKB1) → yeni model
function fromV1(o) {
  const b = createBase(), sq = (x, y) => ({ s: "sq", x: x * S + S / 2, z: y * S + S / 2, r: 0 });
  for (const k in o.f) { const [x, y] = k.split(",").map(Number); addFoundation(b, sq(x, y), o.f[k].tier); }
  for (const k in o.e) {
    const [d, x, y, z] = k.split(","), p = o.e[k], a = { x: +x * S, z: +y * S }, c = d === "h" ? { x: (+x + 1) * S, z: +y * S } : { x: +x * S, z: (+y + 1) * S };
    addEdge(b, a, c, +z, p.t === "garage" ? { t: "frame", tier: p.tier, door: p.door === "garage" ? "garage" : "none" } : { t: p.t, tier: p.tier, ...(p.door ? { door: p.door } : {}) });
  }
  for (const k in o.c) { const [x, y, z] = k.split(",").map(Number), p = o.c[k]; addFloor(b, sq(x, y), z, p.t === "hatch" ? { t: "frame", tier: p.tier, door: p.door } : { t: "floor", tier: p.tier }); }
  for (const k in o.d) { const [x, y, z] = k.split(",").map(Number); addItem(b, sq(x, y), z, { t: o.d[k].t, ...(o.d[k].n ? { n: o.d[k].n } : {}) }); }
  return b;
}
export function decode(str) {
  const s = String(str).trim(), v = s.slice(0, 5);
  if (v !== "RKB1:" && v !== "RKB2:") throw new Error(L("Bu bir base kodu değil", "Not a base code"));
  let o; try { o = JSON.parse(b64d(s.slice(5))); } catch (e) { throw new Error(L("Base kodu bozuk", "Base code is broken")); }
  if (v === "RKB1:") {
    if (!o || o.v !== 1 || !["f", "e", "c", "d"].every(k => o[k] && typeof o[k] === "object")) throw new Error(L("Base kodu eksik", "Base code is incomplete"));
    return fromV1(o);
  }
  if (!o || o.v !== 2) throw new Error(L("Base kodu eksik", "Base code is incomplete"));
  for (const k of LAYERS) if (!o[k]) o[k] = {}; else if (typeof o[k] !== "object") throw new Error(L("Base kodu eksik", "Base code is incomplete"));
  const poly = p => p && TIERS.includes(p.tier) && (p.s === "sq" || p.s === "tri") && isFinite(p.x) && isFinite(p.z);
  if (![...Object.values(o.found), ...Object.values(o.block), ...Object.values(o.floor), ...Object.values(o.stair)].every(poly) || !Object.values(o.edge).every(p => p && TIERS.includes(p.tier)))
    throw new Error(L("Base kodunda bilinmeyen parça var", "Unknown piece in base code"));
  const out = Object.fromEntries(LAYERS.map(k => [k, o[k]]));
  if (Number.isFinite(o.fh) && o.fh >= FH_MIN && o.fh <= FH_MAX) out.fh = o.fh; // temel yüksekliği (m)
  return out;
}
