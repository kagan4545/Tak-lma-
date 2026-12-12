// Base Yapım: base modeli, yapı maliyeti, upkeep, en ucuz raid yolu ve öneriler.
// Arayüzden bağımsız; node ile test edilir (base/test).
import { L, fmt, EXP, ORDER, TARGETS, methods, state } from "./engine.gen.js";

/* ───────── Model ─────────
   Hücre 3 m kare. f: temel "x,y" (sadece kat 0)
   e: kenar parçası "h,x,y,z" (y çizgisinde, (x,y-1) ile (x,y) arası) ya da "v,x,y,z" ((x-1,y) ile (x,y) arası)
   c: kat/tavan "x,y,z" (z. katın tabanı = z-1. katın tavanı, z ≥ 1)
   d: eşya "x,y,z" (tc, box, bed) */
export const TIERS = ["twig", "wood", "stone", "metal", "hq"];
export const cellKey = (x, y, z) => z === undefined ? `${x},${y}` : `${x},${y},${z}`;
export const edgeKey = (o, x, y, z) => `${o},${x},${y},${z}`;
export const ceilKey = (x, y, z) => `${x},${y},${z}`;
export const createBase = () => ({ f: {}, e: {}, c: {}, d: {} });
export function setPiece(b, layer, key, piece) { if (piece) b[layer][key] = piece; else delete b[layer][key]; }

/* ───────── Maliyet verisi (yaklaşık; Rust wiki, değişebilir) ───────── */
const FULL = { twig: { wood: 50 }, wood: { wood: 200 }, stone: { stones: 300 }, metal: { frags: 200 }, hq: { hqm: 25 } };
const SHARE = { foundation: 1, wall: 1, doorway: 0.7, window: 0.7, garage: 0.7, floor: 0.5, hatch: 0.5 };
const ITEM = {
  "door:wood": { wood: 300 }, "door:metal": { frags: 150 }, "door:hq": { hqm: 20, gears: 5 },
  "door:garage": { frags: 300, gears: 2 },
  "hatch:metal": { frags: 300, gears: 1 }, "hatch:hq": { hqm: 20, gears: 5 },
  "bars:metal": { frags: 25 }, "bars:glass": { hqm: 4 },
  tc: { wood: 1000 }, box: { wood: 250, frags: 50 }, bed: { cloth: 30, frags: 100 },
};
const RES = ["wood", "stones", "frags", "hqm", "gears", "cloth"];
export const RES_NAME = { wood: "Wood", stones: "Stones", frags: "Metal Fragments", hqm: "HQM", gears: "Gears", cloth: "Cloth" };
const zero = () => Object.fromEntries(RES.map(r => [r, 0]));
const addTo = (acc, obj, k = 1) => { for (const r in obj) acc[r] += Math.ceil(obj[r] * k); };

// Bir parçanın maliyeti (blok + üstündeki kapı/kapak/parmaklık)
export function pieceCost(kind, p) {
  const block = zero(), extra = zero();
  addTo(block, FULL[p.tier], SHARE[kind === "f" ? "foundation" : p.t]);
  const it = p.t === "doorway" || p.t === "garage" ? "door:" + p.door : p.t === "hatch" ? "hatch:" + p.door : p.t === "window" ? "bars:" + p.door : null;
  if (it && ITEM[it]) addTo(extra, ITEM[it]);
  return { block, extra };
}

export function buildCost(b) {
  const c = zero(); let blocks = 0;
  const each = (kind, p) => { const { block, extra } = pieceCost(kind, p); addTo(c, block); addTo(c, extra); blocks++; };
  for (const k in b.f) each("f", b.f[k]);
  for (const k in b.e) each("e", b.e[k]);
  for (const k in b.c) each("c", b.c[k]);
  for (const k in b.d) addTo(c, ITEM[b.d[k].t] || {}, b.d[k].n || 1);
  return { ...c, blocks };
}

// Günlük upkeep: sadece yapı blokları; kademeli oran (ilk 15 blok %10, 50'ye kadar %15, 125'e kadar %20, sonrası %33,3)
export function upkeepRate(n) {
  if (!n) return 0;
  const seg = (a, b) => Math.max(0, Math.min(n, b) - a);
  return (seg(0, 15) * 0.1 + seg(15, 50) * 0.15 + seg(50, 125) * 0.2 + seg(125, Infinity) * 0.333) / n;
}
export function upkeep(b) {
  const c = zero(); let n = 0;
  const each = (kind, p) => { addTo(c, pieceCost(kind, p).block); n++; };
  for (const k in b.f) each("f", b.f[k]);
  for (const k in b.e) each("e", b.e[k]);
  for (const k in b.c) each("c", b.c[k]);
  const rate = upkeepRate(n), out = {};
  for (const r of RES) if (c[r]) out[r] = Math.ceil(c[r] * rate - 1e-9);
  return out;
}

/* ───────── Raid maliyeti ───────── */
const WALL_T = { wood: "wwall", stone: "stwall", metal: "smwall", hq: "awall" };
const DOOR_T = { wood: "wdoor", metal: "sdoor", hq: "adoor", garage: "gdoor" };
const HATCH_T = { metal: "hatch", hq: "ahatch" };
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

// Parçayı kırmanın en ucuz yolu: { sulfur, via: hedef kimliği | null, what }
export function pieceRaid(p) {
  const frame = p.tier === "twig" ? { sulfur: 0, via: null, what: "frame" } : { sulfur: targetCost(WALL_T[p.tier]), via: WALL_T[p.tier], what: "frame" };
  let alt = null;
  if (p.t === "doorway" || p.t === "garage") alt = DOOR_T[p.door] ? { sulfur: targetCost(DOOR_T[p.door]), via: DOOR_T[p.door], what: "door" } : { sulfur: 0, via: null, what: "open" };
  if (p.t === "hatch") alt = HATCH_T[p.door] ? { sulfur: targetCost(HATCH_T[p.door]), via: HATCH_T[p.door], what: "door" } : { sulfur: 0, via: null, what: "open" };
  return alt && alt.sulfur <= frame.sulfur ? alt : frame;
}
const PIECE_NAME = { foundation: ["Temel", "Foundation"], wall: ["Duvar", "Wall"], doorway: ["Kapı yeri", "Doorway"], window: ["Pencere", "Window"], garage: ["Garaj çerçevesi", "Wall frame"], floor: ["Kat", "Floor"], hatch: ["Kapaklı kat", "Floor + hatch"] };
export const TIER_NAME = { twig: ["Twig", "Twig"], wood: ["Ahşap", "Wood"], stone: ["Taş", "Stone"], metal: ["Metal", "Metal"], hq: ["HQ", "HQ"] };
export const DOOR_NAME = { none: ["Kapısız", "No door"], wood: ["Ahşap kapı", "Wooden door"], metal: ["Metal kapı", "Sheet metal door"], hq: ["HQ kapı", "Armored door"], garage: ["Garaj kapısı", "Garage door"] };
export const pieceName = p => L(...TIER_NAME[p.tier]) + " " + L(...PIECE_NAME[p.t]).toLowerCase();

/* ───────── En ucuz yol (Dijkstra) ───────── */
function bounds(b) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = 0;
  const see = (x, y, z = 0) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); };
  for (const k in b.f) { const [x, y] = k.split(",").map(Number); see(x, y); }
  for (const k in b.e) { const [o, x, y, z] = k.split(","); see(+x, +y, +z); if (o === "h") see(+x, +y - 1, +z); else see(+x - 1, +y, +z); }
  for (const k in b.c) { const [x, y, z] = k.split(",").map(Number); see(x, y, z); }
  for (const k in b.d) { const [x, y, z] = k.split(",").map(Number); see(x, y, z); }
  if (x0 === Infinity) return null;
  return { x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1, z1: z1 + 1 };
}

// Hücre grafiği: komşu hücreler arası geçiş = aradaki parçayı kırma maliyeti
function graph(b) {
  const B = bounds(b); if (!B) return null;
  const W = B.x1 - B.x0 + 1, D = B.y1 - B.y0 + 1, H = B.z1 + 1;
  const id = (x, y, z) => x < B.x0 || x > B.x1 || y < B.y0 || y > B.y1 || z < 0 || z > B.z1 ? -1 : ((z * D) + (y - B.y0)) * W + (x - B.x0);
  const xyz = n => [n % W + B.x0, Math.floor(n / W) % D + B.y0, Math.floor(n / (W * D))];
  const outside = [];
  for (let z = 0; z < H; z++) for (let y = B.y0; y <= B.y1; y++) for (let x = B.x0; x <= B.x1; x++)
    if (x === B.x0 || x === B.x1 || y === B.y0 || y === B.y1 || z === B.z1) outside.push(id(x, y, z));
  const cells = t => Object.keys(b.d).filter(k => b.d[k].t === t).map(k => id(...k.split(",").map(Number))).filter(n => n >= 0);
  return { B, N: W * D * H, id, xyz, outside, cells };
}
// Bir parçanın iki yanındaki hücreler
function sides(G, layer, key) {
  const q = key.split(","), [x, y, z] = layer === "e" ? q.slice(1).map(Number) : q.map(Number);
  if (layer === "c") return [G.id(x, y, z - 1), G.id(x, y, z)];
  return q[0] === "h" ? [G.id(x, y - 1, z), G.id(x, y, z)] : [G.id(x - 1, y, z), G.id(x, y, z)];
}
// Dijkstra: kaynaklardan tüm hücrelere en ucuz maliyet (stop: bu hücrelerden birine varınca dur)
function field(b, G, sources, stop) {
  const dist = new Float64Array(G.N).fill(Infinity), prev = new Int32Array(G.N).fill(-1), via = new Array(G.N), heap = [];
  const push = (d, n) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  for (const n of sources) { dist[n] = 0; push(0, n); }
  const cost = (layer, key) => { const p = b[layer][key]; return p ? pieceRaid(p).sulfur : 0; };
  let hit = -1;
  while (heap.length) {
    const [d, n] = pop();
    if (d > dist[n]) continue;
    if (stop && stop.has(n)) { hit = n; break; }
    const [x, y, z] = G.xyz(n);
    const go = (m, layer, key) => {
      if (m < 0) return;
      const nd = d + cost(layer, key);
      if (nd < dist[m]) { dist[m] = nd; prev[m] = n; via[m] = [layer, key]; push(nd, m); }
    };
    go(G.id(x + 1, y, z), "e", edgeKey("v", x + 1, y, z)); go(G.id(x - 1, y, z), "e", edgeKey("v", x, y, z));
    go(G.id(x, y + 1, z), "e", edgeKey("h", x, y + 1, z)); go(G.id(x, y - 1, z), "e", edgeKey("h", x, y, z));
    go(G.id(x, y, z + 1), "c", ceilKey(x, y, z + 1)); if (z > 0) go(G.id(x, y, z - 1), "c", ceilKey(x, y, z));
  }
  return { dist, prev, via, hit };
}

// Hedefe (tc ya da box) dışarıdan en ucuz yol. Yoksa null.
export function raidPath(b, target = "tc") {
  const G = graph(b); if (!G) return null;
  const goals = G.cells(target);
  if (!goals.length) return null;
  const { dist, prev, via, hit } = field(b, G, G.outside, new Set(goals));
  if (hit < 0) return null;
  const steps = [];
  for (let n = hit; prev[n] >= 0; n = prev[n]) {
    const [layer, key] = via[n], p = b[layer][key];
    if (!p) continue;
    const r = pieceRaid(p);
    steps.unshift({ layer, key, piece: p, sulfur: r.sulfur, what: r.what, method: r.via ? bestMethod(r.via) : null });
  }
  // Çizgi: dışarıdaki gereksiz baş kısmı at, base'e girmeden önceki son hücreden başlat
  const chain = []; for (let n = hit; n >= 0; n = prev[n]) chain.unshift(n);
  let s0 = 0; while (s0 < chain.length - 1 && dist[chain[s0 + 1]] === 0) s0++;
  return { sulfur: dist[hit], steps, cells: chain.slice(s0).map(G.xyz) };
}

// Yolun toplam patlayıcısı: { c4: 3, ammo: 120, ... }
export function pathExplosives(path) {
  const t = {};
  for (const s of path.steps) if (s.method) for (const k in s.method.parts) t[k] = (t[k] || 0) + s.method.parts[k];
  return t;
}

// Ana hedef: TC; TC yoksa kutular
export const mainTarget = b => Object.values(b.d).some(d => d.t === "tc") ? "tc" : "box";
const minRaid = b => { const t = raidPath(b, "tc"), x = raidPath(b, "box"); return Math.min(t ? t.sulfur : Infinity, x ? x.sulfur : Infinity); };

/* ───────── Öneriler ───────── */
const clone = b => JSON.parse(JSON.stringify(b));
function upgrades(p) {
  const out = [], i = TIERS.indexOf(p.tier);
  if (i < TIERS.length - 1) out.push({ ...p, tier: TIERS[i + 1] });
  if (p.t === "doorway") { const nx = { none: "metal", wood: "metal", metal: "hq" }[p.door]; if (nx) out.push({ ...p, door: nx }); }
  if (p.t === "hatch") { const nx = { none: "metal", metal: "hq" }[p.door]; if (nx) out.push({ ...p, door: nx }); }
  if (p.t === "garage" && p.door !== "garage") out.push({ ...p, door: "garage" });
  return out;
}
const costText = c => RES.filter(r => c[r]).map(r => `${fmt(c[r])} ${RES_NAME[r]}`).join(" + ");
const diff = (a, b) => { const d = zero(); for (const r of RES) d[r] = Math.max(0, b[r] - a[r]); return d; };
const changeText = (a, b) => a.tier !== b.tier ? `${L(...TIER_NAME[a.tier])} → ${L(...TIER_NAME[b.tier])}` : `${L(...DOOR_NAME[a.door] || ["", ""])} → ${L(...DOOR_NAME[b.door])}`;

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
    if (seen.has(s.key + s.layer)) continue; seen.add(s.key + s.layer);
    for (const np of upgrades(s.piece)) tryUp([{ layer: s.layer, key: s.key, piece: np }], `${pieceName(s.piece)}: ${changeText(s.piece, np)}`);
  }
  // 2) Toplu: aynı seviyedeki tüm duvar/tavanları ya da aynı türdeki tüm kapıları bir üst seviyeye çıkar
  //    (çoğu base'de dış parçalar aynı ucuzlukta olduğu için tek parça yükseltmek raid'i değiştirmez)
  for (const tier of TIERS.slice(0, -1)) {
    const ch = [];
    for (const layer of ["e", "c"]) for (const key in b[layer]) if (b[layer][key].tier === tier) ch.push({ layer, key, piece: { ...b[layer][key], tier: TIERS[TIERS.indexOf(tier) + 1] } });
    if (ch.length > 1) tryUp(ch, L(`Tüm ${L(...TIER_NAME[tier]).toLowerCase()} parçalar → ${L(...TIER_NAME[TIERS[TIERS.indexOf(tier) + 1]])} (${ch.length} parça)`, `All ${tier} pieces → ${TIERS[TIERS.indexOf(tier) + 1]} (${ch.length} pieces)`));
  }
  for (const [from, to] of [["wood", "metal"], ["metal", "hq"]]) {
    const ch = [];
    for (const layer of ["e", "c"]) for (const key in b[layer]) { const p = b[layer][key]; if ((p.t === "doorway" || p.t === "hatch") && p.door === from) ch.push({ layer, key, piece: { ...p, door: to } }); }
    if (ch.length > 1) tryUp(ch, L(`Tüm ${L(...DOOR_NAME[from]).toLowerCase()}lar ve kapaklar → ${L(...DOOR_NAME[to])} (${ch.length})`, `All ${from} doors/hatches → ${to} (${ch.length})`));
  }
  up.sort((x, y) => y.gain - x.gain || x.changes.length - y.changes.length);
  // Aynı yazılı ve aynı kazançlı tekrarları göster(me): ilkini tut
  const uniq = new Set(), upU = up.filter(u => { const k = u.text + u.gain; return uniq.has(k) ? false : uniq.add(k); })
    .filter(u => u.changes.length === 1 || !up.some(o => o.changes.length === 1 && o.gain >= u.gain)); // tek parça aynısını yapıyorsa topluyu gösterme
  // Ucuzlatma: bir parçayı bir seviye düşürmek en ucuz raid'i değiştirmiyorsa.
  // Hızlı: dışarıdan ve hedeflerden birer kez tüm hücrelere maliyet; tek parça değişince yeni en ucuz =
  // min(eski, dış[a] + yeni maliyet + hedef[b], dış[b] + yeni maliyet + hedef[a])
  const G = graph(b), out = field(b, G, G.outside).dist;
  const tg = ["tc", "box"].map(t => G.cells(t)).filter(c => c.length).map(c => field(b, G, c).dist);
  for (const layer of ["e", "c"]) for (const key in b[layer]) {
    const p = b[layer][key], i = TIERS.indexOf(p.tier);
    if (i < 3) continue; // sadece metal ve HQ
    const np = { ...p, tier: TIERS[i - 1] }, c = pieceRaid(np).sulfur, [u, v] = sides(G, layer, key);
    if (u < 0 || v < 0) continue;
    if (tg.some(d => out[u] + c + d[v] < base || out[v] + c + d[u] < base)) continue;
    down.push({ changes: [{ layer, key, piece: np }], text: `${pieceName(p)}: ${changeText(p, np)}`, save: costText(diff(sum(pieceCost(layer, np)), sum(pieceCost(layer, p)))), hq: p.tier === "hq" });
  }
  down.sort((x, y) => y.hq - x.hq);
  return { base, up: upU.slice(0, 4), down: down.slice(0, 5) };
}
function sum({ block, extra }) { const s = zero(); for (const r of RES) s[r] = block[r] + extra[r]; return s; }

/* ───────── 2-3 kişi kontrolü ───────── */
export function checks(b, people = 3) {
  const n = t => Object.values(b.d).filter(d => d.t === t).reduce((s, d) => s + (d.n || 1), 0);
  const out = [], tc = raidPath(b, "tc"), found = Object.keys(b.f).length;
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
  const room = people >= 3 ? 6 : 4;
  out.push(found >= room ? { ok: true, text: L(`${found} temel: yer yeterli`, `${found} foundations: enough room`) } : { ok: false, text: L(`${found} temel: ${people} kişi için en az ${room}`, `${found} foundations: at least ${room} for ${people}`) });
  return out;
}

/* ───────── Base kodu ───────── */
const b64e = s => typeof btoa === "function" ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, "utf8").toString("base64");
const b64d = s => typeof atob === "function" ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, "base64").toString("utf8");
export const encode = b => "RKB1:" + b64e(JSON.stringify({ v: 1, f: b.f, e: b.e, c: b.c, d: b.d }));
export function decode(str) {
  const s = String(str).trim();
  if (!s.startsWith("RKB1:")) throw new Error(L("Bu bir base kodu değil", "Not a base code"));
  let o; try { o = JSON.parse(b64d(s.slice(5))); } catch (e) { throw new Error(L("Base kodu bozuk", "Base code is broken")); }
  if (!o || o.v !== 1 || !["f", "e", "c", "d"].every(k => o[k] && typeof o[k] === "object")) throw new Error(L("Base kodu eksik", "Base code is incomplete"));
  const ok = p => p && TIERS.includes(p.tier);
  if (![...Object.values(o.f), ...Object.values(o.e), ...Object.values(o.c)].every(ok)) throw new Error(L("Base kodunda bilinmeyen parça var", "Unknown piece in base code"));
  return { f: o.f, e: o.e, c: o.c, d: o.d };
}
