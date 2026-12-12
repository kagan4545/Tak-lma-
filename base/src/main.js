// Base Yapım: 3D kurma ekranı ve analiz paneli
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { L, fmt, EXP } from "./engine.gen.js";
import {
  TIERS, TIER_NAME, DOOR_NAME, RES_NAME, createBase, setPiece, cellKey, edgeKey, ceilKey,
  buildCost, upkeep, raidPath, suggestions, checks, encode, decode, pieceName, methodLabel, mainTarget,
  EXPLOSIVES, setExplosives, pathExplosives,
} from "./logic.js";

const $ = id => document.getElementById(id);
const S = 3, WALL_H = 3, T = 0.3, FOUND_H = 1, FLOOR_T = 0.2, MAXLVL = 4;
const lvlY = z => FOUND_H + z * WALL_H;

/* ───────── Durum ───────── */
const TOOLS = [
  { id: "foundation", name: ["Temel", "Foundation"], key: "1", layer: "f" },
  { id: "wall", name: ["Duvar", "Wall"], key: "2", layer: "e" },
  { id: "doorway", name: ["Kapı yeri", "Doorway"], key: "3", layer: "e", doors: ["none", "wood", "metal", "hq"] },
  { id: "window", name: ["Pencere", "Window"], key: "4", layer: "e", doors: ["none", "metal", "glass"] },
  { id: "garage", name: ["Garaj", "Garage frame"], key: "5", layer: "e", doors: ["none", "garage"] },
  { id: "floor", name: ["Tavan", "Ceiling"], key: "6", layer: "c" },
  { id: "hatch", name: ["Kapaklı tavan", "Hatch ceiling"], key: "7", layer: "c", doors: ["none", "metal", "hq"] },
  { id: "tc", name: ["TC", "TC"], key: "8", layer: "d" },
  { id: "box", name: ["Büyük kutu", "Large box"], key: "9", layer: "d" },
  { id: "bed", name: ["Yatak", "Bed"], key: "0", layer: "d" },
  { id: "erase", name: ["Sil", "Erase"], key: "X", layer: null },
];
const BAR_NAME = { none: ["Boş", "Empty"], metal: ["Metal parmaklık", "Metal bars"], glass: ["Takviyeli cam", "Reinforced glass"] };
const HATCH_NAME = { none: ["Kapaksız", "No hatch"], metal: ["Metal kapak", "Ladder hatch"], hq: ["HQ kapak", "HQ hatch"] };
const doorLabel = (tool, d) => L(...((tool === "window" ? BAR_NAME : tool === "hatch" ? HATCH_NAME : DOOR_NAME)[d]));

const SAVE = "raidkit-base1";
let base = createBase();
try { const s = localStorage.getItem(SAVE); if (s) base = decode(s); } catch (e) {}
const ui = { tool: "wall", tier: "stone", door: { doorway: "metal", window: "metal", garage: "garage", hatch: "metal" }, level: 0, people: 3, target: "tc", exp: ["c4", "rocket", "satchel", "ammo", "beancan", "hv"] };
try { Object.assign(ui, JSON.parse(localStorage.getItem(SAVE + "-ui")) || {}); } catch (e) {}
setExplosives(ui.exp);
const history = [], future = [];

/* ───────── 3D sahne ───────── */
const canvas = $("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new THREE.Scene();
scene.background = new THREE.Color("#171210");
scene.fog = new THREE.Fog("#171210", 80, 160);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
camera.position.set(18, 22, 26);
const controls = new OrbitControls(camera, canvas);
controls.target.set(3, 1, 3);
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
scene.add(new THREE.HemisphereLight("#fff3e8", "#3a2a22", 1.6));
const sun = new THREE.DirectionalLight("#ffffff", 1.6); sun.position.set(30, 50, 20); scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ color: "#3b4a2c", roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.01; scene.add(ground);
let grid = null;
const world = new THREE.Group(); scene.add(world);
const ghost = new THREE.Group(); scene.add(ghost);
const pathLine = new THREE.Group(); scene.add(pathLine);

const COLOR = { twig: "#d2b47a", wood: "#8f5f33", stone: "#a19c91", metal: "#7f878c", hq: "#454d53" };
const ITEM_COLOR = { wood: "#6b4423", metal: "#a7aeb3", hq: "#2c3236", garage: "#8b9296", glass: "#9fd0e6", tc: "#b8402f", box: "#7a5530", bed: "#3e6b9a" };
const mats = new Map();
function mat(color, { fade = false, hot = false, pv = false, ghost: g = false } = {}) {
  const k = color + fade + hot + pv + g;
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({
    color, roughness: 0.85, metalness: color === COLOR.metal || color === COLOR.hq ? 0.35 : 0,
    transparent: (fade && !pv) || g, opacity: g ? 0.55 : fade && !pv ? 0.13 : 1, depthWrite: !((fade && !pv) || g),
    emissive: pv ? "#ffc21a" : hot ? "#ff2a10" : "#000000", emissiveIntensity: pv ? 0.8 : hot ? 0.55 : 0,
  }));
  return mats.get(k);
}
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
function cube(group, color, opt, w, h, d, x, y, z, data) {
  const m = new THREE.Mesh(boxGeo, mat(color, opt));
  m.scale.set(w, h, d); m.position.set(x, y, z);
  if (data) m.userData = data;
  group.add(m); return m;
}

// Bir kenar parçası (duvar, kapı yeri, pencere, garaj) yerel eksende: genişlik S boyunca u, kalınlık T
function edgeMesh(group, o, x, y, z, p, opt, data) {
  const y0 = lvlY(z), c = COLOR[p.tier];
  const along = (u0, u1, h0, h1, color = c, thick = T) => {
    const u = (u0 + u1) / 2, w = u1 - u0, hh = h1 - h0, cy = y0 + h0 + hh / 2;
    if (o === "h") cube(group, color, opt, w, hh, thick, x * S + u, cy, y * S, data);
    else cube(group, color, opt, thick, hh, w, x * S, cy, y * S + u, data);
  };
  if (p.t === "wall") along(0, S, 0, WALL_H);
  else if (p.t === "doorway") {
    along(0, 0.9, 0, WALL_H); along(2.1, S, 0, WALL_H); along(0.9, 2.1, 2.2, WALL_H);
    if (p.door !== "none") along(0.92, 2.08, 0, 2.18, ITEM_COLOR[p.door], 0.12);
  } else if (p.t === "window") {
    along(0, 0.9, 0, WALL_H); along(2.1, S, 0, WALL_H); along(0.9, 2.1, 0, 1.1); along(0.9, 2.1, 2.1, WALL_H);
    if (p.door === "metal") for (let i = 0; i < 4; i++) along(1.0 + i * 0.3, 1.06 + i * 0.3, 1.1, 2.1, ITEM_COLOR.metal, 0.08);
    if (p.door === "glass") along(0.9, 2.1, 1.1, 2.1, ITEM_COLOR.glass, 0.06);
  } else if (p.t === "garage") {
    along(0, 0.3, 0, WALL_H); along(2.7, S, 0, WALL_H); along(0.3, 2.7, 2.7, WALL_H);
    if (p.door === "garage") along(0.3, 2.7, 0, 2.7, ITEM_COLOR.garage, 0.1);
  }
}
function ceilMesh(group, x, y, z, p, opt, data) {
  const yy = lvlY(z) - FLOOR_T / 2, cx = x * S + S / 2, cz = y * S + S / 2;
  if (p.t === "floor") cube(group, COLOR[p.tier], opt, S, FLOOR_T, S, cx, yy, cz, data);
  else { // kapaklı tavan: ortada 1,2 m delik
    const c = COLOR[p.tier], a = (S - 1.2) / 2;
    cube(group, c, opt, S, FLOOR_T, a, cx, yy, y * S + a / 2, data);
    cube(group, c, opt, S, FLOOR_T, a, cx, yy, y * S + S - a / 2, data);
    cube(group, c, opt, a, FLOOR_T, 1.2, x * S + a / 2, yy, cz, data);
    cube(group, c, opt, a, FLOOR_T, 1.2, x * S + S - a / 2, yy, cz, data);
    if (p.door !== "none") cube(group, ITEM_COLOR[p.door], opt, 1.18, 0.08, 1.18, cx, yy + 0.06, cz, data);
  }
}
function itemMesh(group, x, y, z, d, opt, data) {
  const y0 = lvlY(z), n = d.n || 1;
  for (let i = 0; i < n; i++) {
    const ox = x * S + 0.8 + (i % 2) * 1.4, oz = y * S + 0.8 + Math.floor(i / 2) * 1.4;
    if (d.t === "tc") cube(group, ITEM_COLOR.tc, opt, 0.9, 1.3, 0.5, x * S + S / 2, y0 + 0.65, y * S + S / 2, data);
    if (d.t === "box") cube(group, ITEM_COLOR.box, opt, 1.2, 0.75, 0.75, ox, y0 + 0.38, oz, data);
    if (d.t === "bed") cube(group, ITEM_COLOR.bed, opt, 0.9, 0.45, 1.9, x * S + 0.6 + i * 1.1, y0 + 0.23, y * S + S / 2, data);
  }
}

let hotKeys = new Set(), pvKeys = new Set();
function rebuild() {
  world.clear();
  const lv = ui.level;
  for (const k in base.f) { const [x, y] = k.split(",").map(Number); cube(world, COLOR[base.f[k].tier], {}, S, FOUND_H, S, x * S + S / 2, FOUND_H / 2, y * S + S / 2, { layer: "f", key: k }); }
  for (const k in base.e) { const [o, x, y, z] = k.split(","); edgeMesh(world, o, +x, +y, +z, base.e[k], { fade: +z > lv, hot: hotKeys.has("e" + k), pv: pvKeys.has("e" + k) }, { layer: "e", key: k, z: +z }); }
  for (const k in base.c) { const [x, y, z] = k.split(",").map(Number); ceilMesh(world, x, y, z, base.c[k], { fade: z > lv, hot: hotKeys.has("c" + k), pv: pvKeys.has("c" + k) }, { layer: "c", key: k, z }); }
  for (const k in base.d) { const [x, y, z] = k.split(",").map(Number); itemMesh(world, x, y, z, base.d[k], { fade: z > lv }, { layer: "d", key: k, z }); }
  if (grid) scene.remove(grid);
  grid = new THREE.GridHelper(20 * S, 20, "#e2513a", "#5a4038");
  grid.position.set(0, lvlY(lv) + 0.02, 0);
  grid.material.transparent = true; grid.material.opacity = 0.5;
  scene.add(grid);
}

/* ───────── Seçim (fare) ───────── */
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let hover = null;
function slotAt(ev) {
  const r = canvas.getBoundingClientRect();
  mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const tool = TOOLS.find(t => t.id === ui.tool);
  if (!tool.layer || ev.shiftKey) { // silme: görünen parçaya bak
    const hit = ray.intersectObjects(world.children).find(h => !(h.object.userData.z > ui.level));
    return hit ? { erase: true, ...hit.object.userData } : null;
  }
  plane.constant = -(tool.layer === "f" ? FOUND_H : lvlY(ui.level));
  const pt = ray.ray.intersectPlane(plane, new THREE.Vector3());
  if (!pt) return null;
  const cx = Math.floor(pt.x / S), cy = Math.floor(pt.z / S), u = pt.x / S - cx, v = pt.z / S - cy;
  if (Math.abs(cx) > 30 || Math.abs(cy) > 30) return null;
  if (tool.layer === "f") return ui.level === 0 ? { layer: "f", key: cellKey(cx, cy) } : { bad: L("Temel sadece 1. katta", "Foundations only on level 1") };
  if (tool.layer === "c") return ui.level + 1 <= MAXLVL ? { layer: "c", key: ceilKey(cx, cy, ui.level + 1) } : null;
  if (tool.layer === "d") return { layer: "d", key: cellKey(cx, cy, ui.level) };
  const m = Math.min(u, 1 - u, v, 1 - v);
  const key = m === u ? edgeKey("v", cx, cy, ui.level) : m === 1 - u ? edgeKey("v", cx + 1, cy, ui.level) : m === v ? edgeKey("h", cx, cy, ui.level) : edgeKey("h", cx, cy + 1, ui.level);
  return { layer: "e", key };
}
function newPiece() {
  const t = ui.tool;
  if (t === "foundation") return { tier: ui.tier };
  if (["tc", "box", "bed"].includes(t)) return { t };
  const p = { t, tier: ui.tier };
  if (TOOLS.find(x => x.id === t).doors) p.door = ui.door[t];
  return p;
}
function showGhost(s) {
  ghost.clear(); $("tip").hidden = true;
  if (!s) return;
  if (s.bad) { $("tip").hidden = false; $("tip").textContent = s.bad; return; }
  if (s.erase) {
    const src = world.children.filter(m => m.userData.key === s.key && m.userData.layer === s.layer);
    src.forEach(m => { const g = new THREE.Mesh(boxGeo, mat("#ff3b2f", { ghost: true })); g.scale.copy(m.scale).multiplyScalar(1.02); g.position.copy(m.position); ghost.add(g); });
    return;
  }
  const p = newPiece(), opt = { ghost: true };
  if (s.layer === "f") { const [x, y] = s.key.split(",").map(Number); cube(ghost, "#7fe07a", opt, S, FOUND_H, S, x * S + S / 2, FOUND_H / 2, y * S + S / 2); }
  if (s.layer === "e") { const [o, x, y, z] = s.key.split(","); edgeMesh(ghost, o, +x, +y, +z, p, opt); ghost.children.forEach(m => m.material = mat("#7fe07a", opt)); }
  if (s.layer === "c") { const [x, y, z] = s.key.split(",").map(Number); ceilMesh(ghost, x, y, z, p, opt); ghost.children.forEach(m => m.material = mat("#7fe07a", opt)); }
  if (s.layer === "d") { const [x, y, z] = s.key.split(",").map(Number); itemMesh(ghost, x, y, z, p, opt); }
}
function snapshot() { history.push(encode(base)); if (history.length > 100) history.shift(); future.length = 0; }
function apply(s) {
  if (!s || s.bad) return false;
  if (s.erase) { snapshot(); setPiece(base, s.layer, s.key, null); return true; }
  const p = newPiece(), cur = base[s.layer][s.key];
  if (s.layer === "d") {
    if (p.t === "tc") for (const k in base.d) if (base.d[k].t === "tc" && k !== s.key) { toast(L("Base'de tek TC olur: eskisi taşındı", "Only one TC: moved it")); delete base.d[k]; }
    if (cur && cur.t === p.t) { if (p.t === "tc" || (cur.n || 1) >= 4) return false; snapshot(); cur.n = (cur.n || 1) + 1; return true; }
  } else if (cur && JSON.stringify(cur) === JSON.stringify(p)) return false;
  snapshot(); setPiece(base, s.layer, s.key, p); return true;
}
let painting = false, lastKey = null;
canvas.addEventListener("pointermove", ev => {
  hover = slotAt(ev); showGhost(hover);
  if (painting && hover && hover.key !== lastKey) { lastKey = hover.key; if (apply(hover)) changed(); }
});
canvas.addEventListener("pointerdown", ev => {
  if (ev.button !== 0) return;
  hover = slotAt(ev); painting = true; lastKey = hover && hover.key;
  if (apply(hover)) changed();
  showGhost(slotAt(ev));
});
addEventListener("pointerup", () => { painting = false; if (timer) { clearTimeout(timer); timer = setTimeout(analyze, 30); } });
canvas.addEventListener("contextmenu", e => e.preventDefault());
canvas.addEventListener("pointerleave", () => ghost.clear());

/* ───────── Sol panel ───────── */
function leftPanel() {
  $("tools").innerHTML = TOOLS.map(t => `<button class="btn${ui.tool === t.id ? " on" : ""}" data-t="${t.id}">${L(...t.name)}<kbd>${t.key}</kbd></button>`).join("");
  $("tools").querySelectorAll("button").forEach(b => b.onclick = () => { ui.tool = b.dataset.t; refreshUI(); });
  const tool = TOOLS.find(t => t.id === ui.tool);
  $("sec-tier").hidden = !["f", "e", "c"].includes(tool.layer);
  $("tiers").innerHTML = TIERS.map((t, i) => `<button class="btn${ui.tier === t ? " on" : ""}" data-v="${t}" title="Shift+${i + 1}"><span class="sw" style="background:${COLOR[t]}"></span>${L(...TIER_NAME[t])}</button>`).join("");
  $("tiers").querySelectorAll("button").forEach(b => b.onclick = () => { ui.tier = b.dataset.v; refreshUI(); });
  $("sec-door").hidden = !tool.doors;
  if (tool.doors) {
    $("t-door").textContent = ui.tool === "window" ? L("Pencere", "Window") : ui.tool === "hatch" ? L("Kapak", "Hatch") : L("Kapı", "Door");
    $("doors").innerHTML = tool.doors.map(d => `<button class="btn${ui.door[ui.tool] === d ? " on" : ""}" data-v="${d}">${doorLabel(ui.tool, d)}</button>`).join("");
    $("doors").querySelectorAll("button").forEach(b => b.onclick = () => { ui.door[ui.tool] = b.dataset.v; refreshUI(); });
  }
  $("levels").innerHTML = Array.from({ length: MAXLVL }, (_, i) => `<button class="btn${ui.level === i ? " on" : ""}" data-v="${i}">${i + 1}</button>`).join("");
  $("levels").querySelectorAll("button").forEach(b => b.onclick = () => { ui.level = +b.dataset.v; refreshUI(); rebuild(); });
  $("hud").innerHTML = L(`<b>Sol tık</b> koy (sürükle: çok koy) · <b>Shift+tık</b> sil · <b>Sağ sürükle</b> döndür · <b>Tekerlek</b> yakınlaş · <b>Q/E</b> kat · <b>Ctrl+Z</b> geri al · Kat <b>${ui.level + 1}</b>`,
    `<b>Left click</b> place (drag: many) · <b>Shift+click</b> erase · <b>Right drag</b> rotate · <b>Wheel</b> zoom · <b>Q/E</b> level · <b>Ctrl+Z</b> undo · Level <b>${ui.level + 1}</b>`);
}
function refreshUI() { leftPanel(); try { localStorage.setItem(SAVE + "-ui", JSON.stringify(ui)); } catch (e) {} if (hover) showGhost(hover); }
function actions() {
  $("actions").innerHTML = `<button class="btn" id="a-undo">${L("Geri al", "Undo")}</button><button class="btn" id="a-ex">${L("Örnek base", "Example base")}</button><button class="btn" id="a-clr">${L("Temizle", "Clear")}</button>`;
  $("a-undo").onclick = undo;
  $("a-ex").onclick = () => { snapshot(); base = example(); changed(); frame(); };
  $("a-clr").onclick = e => { // iki tıkla: ilk tık sorar
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = L("Emin misin? Tekrar bas", "Sure? Click again"); setTimeout(() => { delete b.dataset.sure; b.textContent = L("Temizle", "Clear"); }, 2500); return; }
    delete b.dataset.sure; b.textContent = L("Temizle", "Clear"); snapshot(); base = createBase(); changed(); toast(L("Silindi · Ctrl+Z geri getirir", "Cleared · Ctrl+Z restores"));
  };
  $("t-help").textContent = L("Tavan aracı bulunduğun katın tavanını koyar. Üst katlar soluk görünür. Rakamlar: RaidKit'in hasar hesabı (dıştan, bomba atarsız). Yapı maliyetleri yaklaşıktır.",
    "The ceiling tool places the roof of the current level. Upper levels are faded. Numbers use RaidKit's damage engine (from outside, no grenade launcher). Build costs are approximate.");
  $("t-sub").textContent = L("Base Yapım", "Base Builder");
  $("t-tools").textContent = L("Parça", "Piece"); $("t-tier").textContent = L("Seviye", "Tier"); $("t-lvl").textContent = L("Kat", "Level");
}
function undo() { if (!history.length) return; future.push(encode(base)); base = decode(history.pop()); changed(); }
function redo() { if (!future.length) return; history.push(encode(base)); base = decode(future.pop()); changed(); }
addEventListener("keydown", e => {
  if (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT") return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
  const k = e.key.toUpperCase();
  if (e.shiftKey && /^Digit[1-5]$/.test(e.code)) { ui.tier = TIERS[+e.code.slice(5) - 1]; refreshUI(); return; }
  const t = TOOLS.find(x => x.key === k); if (t && !e.shiftKey) { ui.tool = t.id; refreshUI(); return; }
  if (k === "Q" && ui.level > 0) { ui.level--; ghost.clear(); refreshUI(); rebuild(); }
  if (k === "E" && ui.level < MAXLVL - 1) { ui.level++; ghost.clear(); refreshUI(); rebuild(); }
});

/* ───────── Sağ panel: analiz ───────── */
let timer = 0;
function changed() {
  try { localStorage.setItem(SAVE, encode(base)); } catch (e) {}
  rebuild(); clearTimeout(timer); timer = setTimeout(analyze, painting ? 400 : 80);
}
function stepWhere(s) {
  const z = +s.key.split(",")[s.layer === "e" ? 3 : 2];
  return s.layer === "c" ? L(`${z}. kat tavanı`, `Level ${z} ceiling`) : L(`${z + 1}. kat`, `Level ${z + 1}`);
}
const resList = c => Object.keys(RES_NAME).filter(r => c[r]).map(r => `<div class="res"><span>${RES_NAME[r]}</span><b>${fmt(c[r])}</b></div>`).join("") || `<p class="muted">—</p>`;
function analyze() {
  timer = 0;
  const P = $("panel");
  const has = t => Object.values(base.d).some(d => d.t === t);
  if (ui.target === "box" && !has("box")) ui.target = "tc";
  const path = raidPath(base, ui.target);
  const hk = new Set(path ? path.steps.map(s => s.layer + s.key) : []);
  if ([...hk].join() !== [...hotKeys].join()) { hotKeys = hk; rebuild(); }
  drawPath(path);
  let raidHtml;
  if (!Object.keys(base.f).length) raidHtml = `<p class="muted">${L("Başlamak için Temel aracıyla zemine tıkla ya da “Örnek base”e bas.", "Click the ground with the Foundation tool, or press “Example base”.")}</p>`;
  else if (!path) raidHtml = `<p class="muted">${ui.target === "tc" ? L("TC koy: analiz TC'ye en ucuz yolu bulur.", "Place a TC: the analysis finds the cheapest way to it.") : L("Kutu koy.", "Place a box.")}</p>`;
  else raidHtml = `
    <div class="big">${fmt(path.sulfur)}<small>${L("sülfür", "sulfur")}</small></div>
    <p class="muted" style="margin:4px 0 8px">${path.sulfur === 0 ? L("Hiçbir şey kırmadan girilir!", "No need to break anything!") : L(`Dışarıdan ${ui.target === "tc" ? "TC'ye" : "loot'a"} en ucuz yol (kırmızı)`, `Cheapest way in from outside (red)`)}</p>
    ${totalLine(path)}
    ${path.steps.filter(s => s.sulfur > 0 || s.what === "open").map((s, i) => `<div class="step"><i>${i + 1}</i><div>${pieceName(s.piece)}${s.what === "door" ? ` · ${L("kapıyı kır", "break the door")}` : s.what === "open" ? ` · ${L("açık", "open")}` : ""}<br><small>${stepWhere(s)}${s.method ? " · " + methodLabel(s.method) : ""}</small></div><b>${fmt(s.sulfur)}</b></div>`).join("")}`;
  const sg = path ? suggestions(base) : { up: [], down: [] };
  const cost = buildCost(base), up = upkeep(base), ch = Object.keys(base.f).length ? checks(base, ui.people) : [];
  P.innerHTML = `
    <section class="card">
      <div class="tabs"><button class="btn${ui.target === "tc" ? " on" : ""}" data-tg="tc">${L("TC'ye raid", "Raid to TC")}</button><button class="btn${ui.target === "box" ? " on" : ""}" data-tg="box"${has("box") ? "" : " disabled"}>${L("Loot'a raid", "Raid to loot")}</button></div>
      ${raidHtml}
      <p class="muted" style="margin:10px 0 4px">${L("Raider'ın kullanabileceği patlayıcılar", "Explosives the raider can use")}</p>
      <div class="row">${EXPLOSIVES.map(k => `<button class="btn${ui.exp.includes(k) ? " on" : ""}" data-ex="${k}" style="padding:3px 7px;font-size:.76rem">${EXP[k].name}</button>`).join("")}</div>
    </section>
    ${sg.up.length ? `<section class="card"><h2>${L("Güçlendir", "Strengthen")}</h2>${sg.up.map((s, i) => `<div class="sug"><div>${s.text}<br><span class="plus">+${fmt(s.gain)} ${L("sülfür raid", "sulfur to raid")}</span> <span class="muted">· ${s.cost || L("bedava", "free")}</span></div><button data-up="${i}">${L("Uygula", "Apply")}</button></div>`).join("")}</section>` : ""}
    ${sg.down.length ? `<section class="card"><h2>${L("Ucuzlat (raid değişmez)", "Save (raid unchanged)")}</h2>${sg.down.map((s, i) => `<div class="sug"><div>${s.text}<br><span class="muted">${L("Tasarruf", "Saves")}: ${s.save}</span></div><button data-down="${i}">${L("Uygula", "Apply")}</button></div>`).join("")}<p class="note">${L("Her öneri tek başına denendi. Üstüne gelince parça sarı yanar.", "Each suggestion was tested on its own. Hover to highlight the piece.")}</p></section>` : ""}
    <section class="card"><h2>${L("Kaç kişi?", "Players")}</h2>
      <div class="tabs">${[1, 2, 3, 4].map(n => `<button class="btn${ui.people === n ? " on" : ""}" data-pp="${n}">${n}</button>`).join("")}</div>
      ${ch.map(c => `<div class="chk ${c.ok ? "ok" : "no"}"><i>${c.ok ? "✓" : "!"}</i><span>${c.text}</span></div>`).join("") || `<p class="muted">—</p>`}
    </section>
    <section class="card"><h2>${L("Yapı maliyeti", "Build cost")} <span class="muted">· ${cost.blocks} ${L("blok", "blocks")}</span></h2>${resList(cost)}</section>
    <section class="card"><h2>${L("Upkeep (24 saat)", "Upkeep (24 h)")}</h2>${resList(up)}<p class="note">${L("Kapı ve eşyalar hariç, sadece yapı blokları.", "Building blocks only, doors and items excluded.")}</p></section>
    <section class="card"><h2>${L("Base kodu", "Base code")}</h2>
      <textarea id="code" spellcheck="false">${encode(base)}</textarea>
      <div class="row" style="margin-top:6px"><button class="btn" id="b-copy">${L("Kopyala", "Copy")}</button><button class="btn" id="b-load">${L("Yapıştırılanı yükle", "Load pasted")}</button></div>
      <p class="note" style="margin-top:6px">${L("Kodu Claude'a gönder, inceleyip geliştirsin; ya da Claude'un verdiği kodu buraya yapıştır.", "Send the code to Claude for a review, or paste a code Claude gave you.")}</p>
    </section>`;
  P.querySelectorAll("[data-tg]").forEach(b => b.onclick = () => { ui.target = b.dataset.tg; refreshUI(); analyze(); });
  P.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => {
    const k = b.dataset.ex, on = ui.exp.includes(k) ? ui.exp.filter(x => x !== k) : [...ui.exp, k];
    if (!on.length) return toast(L("En az bir patlayıcı seçili kalmalı", "Keep at least one explosive"));
    ui.exp = on; setExplosives(on); refreshUI(); analyze();
  });
  P.querySelectorAll("[data-pp]").forEach(b => b.onclick = () => { ui.people = +b.dataset.pp; refreshUI(); analyze(); });
  P.querySelectorAll("[data-up]").forEach(b => b.onclick = () => { const s = sg.up[+b.dataset.up]; pvKeys = new Set(); snapshot(); for (const c of s.changes) base[c.layer][c.key] = c.piece; changed(); });
  P.querySelectorAll("[data-down]").forEach(b => b.onclick = () => { const s = sg.down[+b.dataset.down]; pvKeys = new Set(); snapshot(); for (const c of s.changes) base[c.layer][c.key] = c.piece; changed(); });
  const preview = (list, el) => { el.onmouseenter = () => { pvKeys = new Set(list.changes.map(c => c.layer + c.key)); rebuild(); }; el.onmouseleave = () => { pvKeys = new Set(); rebuild(); }; };
  P.querySelectorAll("[data-up]").forEach(b => preview(sg.up[+b.dataset.up], b.parentElement));
  P.querySelectorAll("[data-down]").forEach(b => preview(sg.down[+b.dataset.down], b.parentElement));
  $("b-copy").onclick = async () => { const ta = $("code"); try { await navigator.clipboard.writeText(ta.value); toast(L("Kopyalandı", "Copied")); } catch (e) { ta.select(); toast(L("Seçildi: Ctrl+C", "Selected: Ctrl+C")); } };
  $("b-load").onclick = () => { try { const nb = decode($("code").value); snapshot(); base = nb; changed(); frame(); toast(L("Base yüklendi", "Base loaded")); } catch (e) { toast(e.message); } };
}
function totalLine(path) {
  const t = pathExplosives(path), ks = Object.keys(EXP).filter(k => t[k]);
  return ks.length > 1 || path.steps.filter(s => s.method).length > 1 ? `<p style="margin:0 0 6px;font-size:.84rem">${L("Toplam", "Total")}: <b>${ks.map(k => `${fmt(t[k])} ${EXP[k].name}`).join(" + ")}</b></p>` : "";
}
function drawPath(path) {
  pathLine.clear();
  if (!path || path.cells.length < 2) return;
  const pts = path.cells.map(([x, y, z]) => new THREE.Vector3(x * S + S / 2, lvlY(z) + 1.3, y * S + S / 2));
  const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.1);
  pathLine.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 8, 0.12, 6), new THREE.MeshBasicMaterial({ color: "#ff3b2f" })));
  const end = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({ color: "#ff3b2f" }));
  end.position.copy(pts[pts.length - 1]); pathLine.add(end);
}
let toastT = 0;
function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 2200); }

// Kamerayı base'e çevir
function frame() {
  const ks = Object.keys(base.f).map(k => k.split(",").map(Number));
  if (!ks.length) return;
  const xs = ks.map(k => k[0]), ys = ks.map(k => k[1]);
  const cx = (Math.min(...xs) + Math.max(...xs) + 1) / 2 * S, cz = (Math.min(...ys) + Math.max(...ys) + 1) / 2 * S;
  const r = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * S + 12;
  controls.target.set(cx, 2, cz); camera.position.set(cx + r * 0.8, r * 0.9, cz + r * 1.0);
}

/* ───────── Örnek: 2×2 taş base, airlock'lu giriş, TC iç odada ───────── */
function example() {
  const b = createBase(), st = "stone";
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { setPiece(b, "f", cellKey(x, y), { tier: st }); setPiece(b, "c", ceilKey(x, y, 1), { t: "floor", tier: st }); }
  const W = (o, x, y, p) => setPiece(b, "e", edgeKey(o, x, y, 0), { tier: st, ...p });
  W("h", 0, 0, { t: "wall" }); W("h", 1, 0, { t: "wall" });
  W("h", 0, 2, { t: "doorway", door: "metal" }); W("h", 1, 2, { t: "wall" });
  W("v", 0, 0, { t: "wall" }); W("v", 0, 1, { t: "wall" });
  W("v", 2, 0, { t: "window", door: "metal" }); W("v", 2, 1, { t: "wall" });
  W("h", 0, 1, { t: "doorway", door: "metal" }); // airlock → iç oda
  W("v", 1, 0, { t: "doorway", door: "metal" }); // iç oda → TC odası
  W("v", 1, 1, { t: "wall" }); W("h", 1, 1, { t: "doorway", door: "wood" });
  setPiece(b, "d", cellKey(1, 0, 0), { t: "tc" });
  setPiece(b, "d", cellKey(1, 1, 0), { t: "box", n: 3 });
  setPiece(b, "d", cellKey(0, 0, 0), { t: "bed", n: 2 });
  return b;
}

/* ───────── Başlat ───────── */
$("narrow").innerHTML = L("<h2>Base Yapım bilgisayar için</h2><p>Bu sayfayı geniş bir ekranda (bilgisayarda) aç. Telefonda RaidKit'in raid hesabını kullanabilirsin.</p><p><a href='https://kagan4545.github.io/Tak-lma-/'>‹ RaidKit</a></p>",
  "<h2>Base Builder is for desktop</h2><p>Open this page on a wide screen. On phones use RaidKit's raid calculator.</p><p><a href='https://kagan4545.github.io/Tak-lma-/'>‹ RaidKit</a></p>");
document.documentElement.lang = L("tr", "en");
if (!Object.keys(base.f).length) base = example();
function resize() { const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); }
addEventListener("resize", resize);
actions(); leftPanel(); resize(); rebuild(); frame(); analyze();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
