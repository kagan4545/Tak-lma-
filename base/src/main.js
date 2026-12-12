// Base Yapım: oyuncu gözünden (ya da yukarıdan) Rust tarzı base kurma ve analiz paneli
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { L, fmt, EXP } from "./engine.gen.js";
import {
  S, TIERS, TIER_NAME, RES_NAME, createBase, setPiece, footprints, polyEdges, polyKey, midKey, lk, geo, outward, inside, overlaps, verts,
  buildCost, upkeep, raidPath, suggestions, checks, encode, decode, pieceName, methodLabel, EXPLOSIVES, setExplosives, pathExplosives,
  FH_MIN, FH_MAX, FH_DEFAULT,
} from "./logic.js";
import { step as designStep, newSearch, describe as describeDesign, build as buildDesign } from "./designer.js";

const $ = id => document.getElementById(id);
const WALL_H = 3, FLOOR_T = 0.2, T = 0.3, EYE = 1.6, REACH = 8;
const fh = () => base.fh ?? FH_DEFAULT;                 // temel yüksekliği (Rust'taki serbest yerleştirme yüksekliği)
const lvlY = z => fh() + z * WALL_H;

/* ───────── Yapı kağıdı, eşyalar, çekiç ───────── */
const PLAN = [
  { id: "found", layer: "found", s: "sq", n: ["Temel", "Foundation"] },
  { id: "tfound", layer: "found", s: "tri", n: ["Üçgen temel", "Triangle foundation"] },
  { id: "block", layer: "block", s: "sq", n: ["Yüksek temel", "Stacked foundation"] },
  { id: "tblock", layer: "block", s: "tri", n: ["Yüksek üçgen temel", "Stacked triangle foundation"] },
  { id: "steps", layer: "stair", t: "steps", n: ["Temel basamağı", "Foundation steps"] },
  { id: "wall", layer: "edge", t: "wall", n: ["Duvar", "Wall"] },
  { id: "doorway", layer: "edge", t: "doorway", n: ["Kapı yeri", "Doorway"] },
  { id: "window", layer: "edge", t: "window", n: ["Pencere", "Window"] },
  { id: "wframe", layer: "edge", t: "frame", n: ["Duvar çerçevesi", "Wall frame"] },
  { id: "half", layer: "edge", t: "half", n: ["Yarım duvar", "Half wall"] },
  { id: "low", layer: "edge", t: "low", n: ["Alçak duvar", "Low wall"] },
  { id: "floor", layer: "floor", t: "floor", s: "sq", n: ["Kat", "Floor"] },
  { id: "tfloor", layer: "floor", t: "floor", s: "tri", n: ["Üçgen kat", "Triangle floor"] },
  { id: "fframe", layer: "floor", t: "frame", s: "sq", n: ["Kat çerçevesi", "Floor frame"] },
  { id: "tfframe", layer: "floor", t: "frame", s: "tri", n: ["Üçgen kat çerçevesi", "Triangle floor frame"] },
  { id: "ustair", layer: "stair", t: "u", s: "sq", n: ["U merdiven", "U-shaped stairs"] },
  { id: "lstair", layer: "stair", t: "l", s: "sq", n: ["L merdiven", "L-shaped stairs"] },
  { id: "spiral", layer: "stair", t: "spiral", s: "sq", n: ["Döner merdiven", "Spiral stairs"] },
  { id: "tspiral", layer: "stair", t: "spiral", s: "tri", n: ["Üçgen döner merdiven", "Spiral triangle stairs"] },
  { id: "roof", layer: "floor", t: "roof", s: "sq", n: ["Çatı", "Roof"] },
  { id: "troof", layer: "floor", t: "roof", s: "tri", n: ["Üçgen çatı", "Triangle roof"] },
  { id: "ramp", layer: "stair", t: "ramp", s: "sq", n: ["Rampa", "Ramp"] },
];
const DEPLOY = [
  { id: "d-wood", on: "doorway", door: "wood", n: ["Ahşap kapı", "Wooden door"] },
  { id: "d-metal", on: "doorway", door: "metal", n: ["Metal kapı", "Sheet metal door"] },
  { id: "d-hq", on: "doorway", door: "hq", n: ["HQ kapı", "Armored door"] },
  { id: "d-garage", on: "frame", door: "garage", n: ["Garaj kapısı", "Garage door"] },
  { id: "d-dwood", on: "frame", door: "dwood", n: ["Ahşap çift kapı", "Wood double door"] },
  { id: "d-dmetal", on: "frame", door: "dmetal", n: ["Metal çift kapı", "Sheet metal double door"] },
  { id: "d-dhq", on: "frame", door: "dhq", n: ["HQ çift kapı", "Armored double door"] },
  { id: "h-metal", on: "hatch", door: "metal", n: ["Merdiven kapağı", "Ladder hatch"] },
  { id: "h-hq", on: "hatch", door: "hq", n: ["HQ merdiven kapağı", "Armored ladder hatch"] },
  { id: "b-metal", on: "window", door: "metal", n: ["Metal parmaklık", "Metal window bars"] },
  { id: "b-glass", on: "window", door: "glass", n: ["Takviyeli cam", "Reinforced glass window"] },
  { id: "tc", item: "tc", n: ["Alet dolabı (TC)", "Tool Cupboard"] },
  { id: "box", item: "box", n: ["Büyük kutu", "Large wood box"] },
  { id: "bed", item: "bed", n: ["Yatak", "Bed"] },
];
const HAMMER = [
  { id: "wood", n: ["Ahşap", "Wood"] }, { id: "stone", n: ["Taş", "Stone"] }, { id: "metal", n: ["Metal", "Metal"] }, { id: "hq", n: ["HQ", "Armored"] },
  { id: "rotate", n: ["Döndür", "Rotate"] }, { id: "remove", n: ["Yık", "Demolish"] }, { id: "open", n: ["Kapıyı aç/kapa", "Open/close"] }, { id: "twig", n: ["Twig", "Twig"] },
];
const SLOTS = [{ id: "plan", n: ["Yapı kağıdı", "Building plan"] }, { id: "hammer", n: ["Çekiç", "Hammer"] }, { id: "deploy", n: ["Kapı ve eşya", "Doors & items"] }];
const nm = o => L(...o.n);

/* ───────── Durum ───────── */
const SAVE = "raidkit-base1";
let base = createBase();
try { const s = localStorage.getItem(SAVE); if (s) base = decode(s); } catch (e) {}
const ui = { slot: "plan", plan: "found", deploy: "d-metal", hammer: "stone", tier: "twig", people: 3, target: "tc", exp: ["c4", "rocket", "satchel", "ammo", "beancan", "hv"], mode: "fps", show: 99, rot: 0 };
try { const s = JSON.parse(localStorage.getItem(SAVE + "-ui2")); if (s) Object.assign(ui, s); } catch (e) {}
setExplosives(ui.exp);
const history = [], future = [], openDoors = new Set();
const saveUI = () => { try { localStorage.setItem(SAVE + "-ui2", JSON.stringify(ui)); } catch (e) {} };

/* ───────── Sahne ───────── */
const canvas = $("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color("#c9d4d9");
scene.fog = new THREE.Fog("#c9d4d9", 70, 230);
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 500);
camera.rotation.order = "YXZ";
const orbit = new OrbitControls(camera, canvas);
orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
orbit.enableDamping = true; orbit.maxPolarAngle = Math.PI * 0.49;
/* ───────── Dokular (resim dosyası yok, tuvalde çizilir) ───────── */
const rnd = (a, b) => a + Math.random() * (b - a);
function canvasTex(draw, size = 256) {
  const c = document.createElement("canvas"); c.width = c.height = size; draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function speckle(g, s, n, colors, size = 2) { for (let i = 0; i < n; i++) { g.fillStyle = colors[i % colors.length]; g.fillRect(rnd(0, s), rnd(0, s), rnd(1, size), rnd(1, size)); } }
const DRAW = {
  twig(g, s) {
    g.fillStyle = "#4a3b26"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 26; i++) { // çapraz çubuklar
      g.strokeStyle = ["#d8bd84", "#c9a96c", "#e3cc98"][i % 3]; g.lineWidth = rnd(5, 9); g.lineCap = "round";
      const x = rnd(-s / 2, s), y = rnd(0, s), a = (i % 2 ? 1 : -1) * rnd(0.5, 1.1), L = rnd(s * 0.6, s * 1.2);
      for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) { g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + Math.cos(a) * L, y + dy + Math.sin(a) * L); g.stroke(); }
    }
    speckle(g, s, 500, ["#0002", "#fff2"]);
  },
  wood(g, s) {
    const n = 4, w = s / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = ["#8a5a31", "#7c4f2a", "#93633a", "#80542d"][i]; g.fillRect(i * w, 0, w, s);
      g.strokeStyle = "#5a361a66"; g.lineWidth = 1.2;
      for (let k = 0; k < 7; k++) { g.beginPath(); const x = i * w + rnd(4, w - 4); g.moveTo(x, 0); g.bezierCurveTo(x + rnd(-6, 6), s / 3, x + rnd(-6, 6), s * 2 / 3, x, s); g.stroke(); }
      g.fillStyle = "#2b1a0c"; g.fillRect(i * w, 0, 3, s);
      g.fillStyle = "#3a3a3a"; for (const y of [s * 0.12, s * 0.88]) { g.beginPath(); g.arc(i * w + w / 2, y, 3, 0, 7); g.fill(); }
    }
    g.fillStyle = "#4a2c14"; g.fillRect(0, s * 0.1 - 6, s, 12); g.fillRect(0, s * 0.9 - 6, s, 12); // yatay kuşak
    speckle(g, s, 600, ["#0002", "#ffffff14"]);
  },
  stone(g, s) {
    g.fillStyle = "#6f6a62"; g.fillRect(0, 0, s, s);
    const rows = 4, h = s / rows;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? s / 4 : 0;
      for (let c = -1; c < 2; c++) {
        const x = c * s / 2 + off, v = rnd(-14, 14) | 0;
        g.fillStyle = `rgb(${165 + v},${159 + v},${149 + v})`; g.fillRect(x + 3, r * h + 3, s / 2 - 6, h - 6);
        g.fillStyle = "#ffffff22"; g.fillRect(x + 3, r * h + 3, s / 2 - 6, 3);
        g.fillStyle = "#00000030"; g.fillRect(x + 3, r * h + h - 6, s / 2 - 6, 3);
      }
    }
    speckle(g, s, 2500, ["#0000001c", "#ffffff18", "#5a554d22"], 3);
  },
  metal(g, s) {
    for (let y = 0; y < s; y += 16) { const gr = g.createLinearGradient(0, y, 0, y + 16); gr.addColorStop(0, "#9aa2a7"); gr.addColorStop(0.5, "#6f777c"); gr.addColorStop(1, "#8a9297"); g.fillStyle = gr; g.fillRect(0, y, s, 16); }
    g.fillStyle = "#3d4347"; g.fillRect(0, 0, s, 4); g.fillRect(0, s / 2 - 2, s, 4); g.fillRect(0, 0, 4, s);
    g.fillStyle = "#d0d6d9"; for (let x = 12; x < s; x += 32) for (const y of [8, s / 2 + 8]) { g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
    for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${rnd(120, 160) | 0},${rnd(60, 80) | 0},30,${rnd(0.08, 0.22)})`; g.beginPath(); g.ellipse(rnd(0, s), rnd(0, s), rnd(6, 26), rnd(4, 14), rnd(0, 3), 0, 7); g.fill(); }
    speckle(g, s, 800, ["#0002", "#fff1"]);
  },
  hq(g, s) {
    g.fillStyle = "#2c3236"; g.fillRect(0, 0, s, s);
    for (const [x, y] of [[0, 0], [s / 2, 0], [0, s / 2], [s / 2, s / 2]]) {
      const v = rnd(-8, 8) | 0; g.fillStyle = `rgb(${76 + v},${84 + v},${90 + v})`; g.fillRect(x + 4, y + 4, s / 2 - 8, s / 2 - 8);
      g.fillStyle = "#ffffff26"; g.fillRect(x + 4, y + 4, s / 2 - 8, 3); g.fillRect(x + 4, y + 4, 3, s / 2 - 8);
      g.fillStyle = "#00000044"; g.fillRect(x + 4, y + s / 2 - 7, s / 2 - 8, 3);
      g.fillStyle = "#a9b2b8"; for (const [bx, by] of [[14, 14], [s / 2 - 14, 14], [14, s / 2 - 14], [s / 2 - 14, s / 2 - 14]]) { g.beginPath(); g.arc(x + bx, y + by, 3.5, 0, 7); g.fill(); }
    }
    speckle(g, s, 700, ["#0003", "#fff1"]);
  },
  grass(g, s) {
    g.fillStyle = "#56653a"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) { g.fillStyle = ["#4c5a31", "#61703f", "#6b6a3c", "#4f5f35"][i % 4] + "88"; g.beginPath(); g.ellipse(rnd(0, s), rnd(0, s), rnd(8, 30), rnd(6, 20), 0, 0, 7); g.fill(); }
    for (let i = 0; i < 3000; i++) { g.strokeStyle = ["#7a8a4a", "#3e4b26", "#8b8a55", "#5d7038"][i % 4]; g.lineWidth = 1; const x = rnd(0, s), y = rnd(0, s); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-2, 2), y - rnd(2, 6)); g.stroke(); }
  },
  plan(g, s) {
    g.fillStyle = "#2d5f9a"; g.fillRect(0, 0, s, s); g.strokeStyle = "#ffffff40"; g.lineWidth = 1;
    for (let i = 0; i <= s; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.moveTo(0, i); g.lineTo(s, i); g.stroke(); }
    g.strokeStyle = "#ffffffcc"; g.lineWidth = 4; g.strokeRect(48, 64, 96, 96); g.strokeRect(144, 64, 64, 64);
    g.beginPath(); g.moveTo(144, 160); g.lineTo(208, 128); g.stroke(); g.strokeRect(10, 10, s - 20, s - 20);
  },
};
const TEX = {}, tex = k => TEX[k] || (TEX[k] = canvasTex(DRAW[k], k === "grass" ? 512 : 256));
// Dünya koordinatına göre doku (triplanar): parça ne boyutta olursa olsun doku esnemez
function triplanar(m, scale) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uTri = { value: scale };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform float uTri;")
      .replace("#include <map_fragment>", `vec3 bw = pow(abs(normalize(vWN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec4 tx = texture2D(map, vWP.zy * uTri) * bw.x + texture2D(map, vWP.xz * uTri) * bw.y + texture2D(map, vWP.xy * uTri) * bw.z;
        diffuseColor *= tx;`);
  };
  m.customProgramCacheKey = () => "tri" + scale;
  return m;
}
scene.add(new THREE.HemisphereLight("#eaf2ff", "#6b5a44", 1.4));
const sun = new THREE.DirectionalLight("#fff0d6", 2.6); sun.position.set(30, 50, 20); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 140 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), triplanar(new THREE.MeshStandardMaterial({ map: tex("grass"), roughness: 1 }), 1 / 6));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.userData = { ground: true }; scene.add(ground);
const grid = new THREE.GridHelper(120, 40, "#3e4a26", "#4f5c31"); grid.position.y = 0.02; grid.material.transparent = true; grid.material.opacity = 0.35; scene.add(grid);
{ // gökyüzü kubbesi
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, map: canvasTex((g, s) => {
    const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, "#4f7fb0"); gr.addColorStop(0.42, "#9dbbd4"); gr.addColorStop(0.5, "#c9d4d9"); gr.addColorStop(1, "#c9d4d9"); g.fillStyle = gr; g.fillRect(0, 0, s, s);
  }, 128) }));
  sky.renderOrder = -1; scene.add(sky);
}
const world = new THREE.Group(), ghost = new THREE.Group(), pathLine = new THREE.Group();
scene.add(world, ghost, pathLine);

const COLOR = { twig: "#d4b77e", wood: "#8f5f33", stone: "#a6a197", metal: "#868d92", hq: "#4a5258" };
const ITEM_COLOR = { wood: "#6b4423", metal: "#a9b0b5", hq: "#30363a", garage: "#8d9498", dwood: "#6b4423", dmetal: "#a9b0b5", dhq: "#30363a", glass: "#a8d8ec", tc: "#b8402f", box: "#7a5530", bed: "#3e6b9a" };
const TEX_OF = { [COLOR.twig]: "twig", [COLOR.wood]: "wood", [COLOR.stone]: "stone", [COLOR.metal]: "metal", [COLOR.hq]: "hq", [ITEM_COLOR.wood]: "wood", [ITEM_COLOR.metal]: "metal", [ITEM_COLOR.garage]: "metal", [ITEM_COLOR.hq]: "hq", [ITEM_COLOR.box]: "wood" };
const mats = new Map();
function mat(color, o = {}) {
  const k = color + (o.fade ? 1 : 0) + (o.ghost ? 2 : 0) + (o.hot ? 4 : 0) + (o.pv ? 8 : 0);
  if (!mats.has(k)) {
    const tr = o.fade || o.ghost, tk = !tr && TEX_OF[color];
    if (tk) { const m = new THREE.MeshStandardMaterial({ map: tex(tk), roughness: tk === "metal" || tk === "hq" ? 0.55 : 0.9, metalness: tk === "metal" || tk === "hq" ? 0.35 : 0,
      emissive: o.pv ? "#ffc21a" : o.hot ? "#ff2a10" : "#000000", emissiveIntensity: o.pv ? 0.6 : o.hot ? 0.35 : 0 }); mats.set(k, triplanar(m, tk === "stone" ? 1 / 2.2 : 1 / 1.5)); return m; }
    mats.set(k, new THREE.MeshStandardMaterial({
      color, roughness: 0.85, metalness: color === COLOR.metal || color === COLOR.hq ? 0.3 : 0,
      transparent: !!tr, opacity: o.ghost ? 0.5 : o.fade ? 0.12 : 1, depthWrite: !tr,
      emissive: o.pv ? "#ffc21a" : o.hot ? "#ff2a10" : "#000000", emissiveIntensity: o.pv ? 0.8 : o.hot ? 0.5 : 0,
    }));
  }
  return mats.get(k);
}
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
function cube(parent, color, o, w, h, d, x, y, z, data) {
  const m = new THREE.Mesh(boxGeo, mat(color, o));
  m.scale.set(w, h, d); m.position.set(x, y, z); if (data) m.userData = data;
  parent.add(m); return m;
}
// Çokgen prizması (yerel, dönüşsüz), yukarı doğru h kalınlığında; hole: ortada delik
const prismCache = new Map();
function prismGeo(s, h, hole = 0) {
  const k = s + h + "|" + hole;
  if (!prismCache.has(k)) {
    const v = verts({ s, x: 0, z: 0, r: 0 }), sh = new THREE.Shape(v.map(p => new THREE.Vector2(p.x, -p.z)));
    if (hole) sh.holes.push(new THREE.Path(v.map(p => new THREE.Vector2(p.x * hole, -p.z * hole)).reverse()));
    const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
    prismCache.set(k, g);
  }
  return prismCache.get(k);
}
function prism(parent, p, h, y0, color, o, data, hole = 0) {
  const m = new THREE.Mesh(prismGeo(p.s, h, hole), mat(color, o));
  m.position.set(p.x, y0, p.z); m.rotation.y = -p.r; if (data) m.userData = data;
  parent.add(m); return m;
}
// Çokgenin yerel çerçevesi (merkez, dönüş): merdiven ve eşyalar için
function local(parent, p, y0, extraRot = 0) { const g = new THREE.Group(); g.position.set(p.x, y0, p.z); g.rotation.y = -(p.r + extraRot); parent.add(g); return g; }

/* ───────── Parça çizimleri ───────── */
function drawEdge(parent, key, p, o, data) {
  const g = new THREE.Group();
  g.position.set((p.ax + p.bx) / 2, lvlY(p.lv), (p.az + p.bz) / 2); g.rotation.y = -Math.atan2(p.bz - p.az, p.bx - p.ax);
  parent.add(g);
  const c = COLOR[p.tier];
  const along = (u0, u1, h0, h1, color = c, th = T, d = data, into = g) => cube(into, color, o, u1 - u0, h1 - h0, th, (u0 + u1) / 2, (h0 + h1) / 2, 0, d);
  const door = (u0, u1, h1, color, left = true) => { // menteşeli kapı kanadı; açıkken 90° döner
    const pv = new THREE.Group(); pv.position.x = left ? u0 : u1; g.add(pv);
    if (openDoors.has(key)) pv.rotation.y = left ? -Math.PI / 2 : Math.PI / 2;
    const w = u1 - u0; cube(pv, color, o, w, h1, 0.1, left ? w / 2 : -w / 2, h1 / 2, 0, data && { ...data, door: true });
  };
  if (p.t === "wall") along(-1.5, 1.5, 0, WALL_H);
  else if (p.t === "half") along(-1.5, 1.5, 0, 1.5);
  else if (p.t === "low") along(-1.5, 1.5, 0, 1.0);
  else if (p.t === "doorway") { along(-1.5, -0.6, 0, WALL_H); along(0.6, 1.5, 0, WALL_H); along(-0.6, 0.6, 2.2, WALL_H); if (p.door && p.door !== "none") door(-0.58, 0.58, 2.18, ITEM_COLOR[p.door]); }
  else if (p.t === "window") {
    along(-1.5, -0.6, 0, WALL_H); along(0.6, 1.5, 0, WALL_H); along(-0.6, 0.6, 0, 1.1); along(-0.6, 0.6, 2.1, WALL_H);
    if (p.door === "metal") for (let i = 0; i < 4; i++) along(-0.5 + i * 0.32, -0.44 + i * 0.32, 1.1, 2.1, ITEM_COLOR.metal, 0.08);
    if (p.door === "glass") along(-0.6, 0.6, 1.1, 2.1, ITEM_COLOR.glass, 0.06);
  } else if (p.t === "frame") {
    along(-1.5, -1.2, 0, WALL_H); along(1.2, 1.5, 0, WALL_H); along(-1.2, 1.2, 2.7, WALL_H);
    if (p.door === "garage") { if (!openDoors.has(key)) along(-1.2, 1.2, 0, 2.7, ITEM_COLOR.garage, 0.12); else along(-1.2, 1.2, 2.3, 2.7, ITEM_COLOR.garage, 0.4); }
    else if (p.door && p.door !== "none") { door(-1.2, 0, 2.68, ITEM_COLOR[p.door], true); door(0, 1.2, 2.68, ITEM_COLOR[p.door], false); }
  }
}
function drawFloor(parent, key, p, o, data) {
  const y = lvlY(p.lv) - FLOOR_T, c = COLOR[p.tier];
  if (p.t === "floor") prism(parent, p, FLOOR_T, y, c, o, data);
  else if (p.t === "frame") {
    prism(parent, p, FLOOR_T, y, c, o, data, p.s === "sq" ? 0.42 : 0.5);
    if (p.door && p.door !== "none") {
      const g = local(parent, p, y + FLOOR_T + 0.02), w = p.s === "sq" ? 1.25 : 0.9;
      const lid = cube(g, ITEM_COLOR[p.door], o, w, 0.08, w, 0, 0.04, 0, data);
      if (openDoors.has(key)) { lid.rotation.z = Math.PI / 2; lid.position.set(-w / 2, w / 2, 0); }
    }
  } else { // çatı: ince taban + alçak piramit
    prism(parent, p, FLOOR_T, y, c, o, data);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(p.s === "sq" ? S / Math.SQRT2 : S / Math.sqrt(3), 1.2, p.s === "sq" ? 4 : 3), mat(c, o));
    cone.position.set(p.x, y + FLOOR_T + 0.6, p.z); cone.rotation.y = -p.r + (p.s === "sq" ? Math.PI / 4 : Math.PI); if (data) cone.userData = data; parent.add(cone);
  }
}
function drawStair(parent, p, o, data) {
  const c = COLOR[p.tier], d = data && { ...data, walk: true };
  if (p.t === "steps") { // temel basamağı: temelin dışında, kenara dik
    const g = local(parent, p, 0);
    const h = fh(); for (let i = 0; i < 3; i++) cube(g, c, o, 0.5, (3 - i) / 3 * h, 3, 0.25 + i * 0.5, (3 - i) / 6 * h, 0, d);
    return;
  }
  const g = local(parent, p, lvlY(p.lv), (p.rot || 0) * Math.PI / 2);
  const step = (x0, x1, z0, z1, top) => cube(g, c, o, x1 - x0, 0.25, z1 - z0, (x0 + x1) / 2, top - 0.125, (z0 + z1) / 2, d);
  if (p.t === "u") {
    for (let i = 0; i < 4; i++) step(-1.5 + i * 0.45, -1.05 + i * 0.45, -1.5, 0, (i + 1) * 0.375);
    step(0.3, 1.5, -1.5, 1.5, 1.5);
    for (let i = 0; i < 4; i++) step(-0.15 - i * 0.45, 0.3 - i * 0.45, 0, 1.5, 1.5 + (i + 1) * 0.375);
  } else if (p.t === "l") {
    for (let i = 0; i < 4; i++) step(-1.5 + i * 0.375, -1.125 + i * 0.375, -1.5, 0, (i + 1) * 0.375);
    step(0, 1.5, -1.5, 0, 1.5);
    for (let i = 0; i < 4; i++) step(0, 1.5, i * 0.375, 0.375 + i * 0.375, 1.5 + (i + 1) * 0.375);
  } else if (p.t === "spiral") {
    const r = p.s === "sq" ? 0.75 : 0.45, w = p.s === "sq" ? 1.3 : 0.75;
    cube(g, c, o, 0.25, WALL_H, 0.25, 0, WALL_H / 2, 0, data);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, s = new THREE.Mesh(boxGeo, mat(c, o)); s.scale.set(w, 0.2, 0.6); s.position.set(Math.cos(a) * r, (i + 1) * 0.375 - 0.1, -Math.sin(a) * r); s.rotation.y = a; if (d) s.userData = d; g.add(s); }
  } else if (p.t === "ramp") {
    const s = new THREE.Mesh(boxGeo, mat(c, o)); s.scale.set(Math.hypot(3, 1.5), 0.2, 3); s.position.set(0, 0.75, 0); s.rotation.z = Math.atan2(1.5, 3); if (d) s.userData = d; g.add(s);
  }
}
function drawItem(parent, p, o, data) {
  const g = local(parent, p, lvlY(p.lv)), n = p.n || 1;
  for (let i = 0; i < n; i++) {
    if (p.t === "tc") cube(g, ITEM_COLOR.tc, o, 0.9, 1.3, 0.5, 0, 0.65, 0, data);
    if (p.t === "box") cube(g, ITEM_COLOR.box, o, 1.2, 0.75, 0.75, -0.6 + (i % 2) * 1.3, 0.38, -0.5 + Math.floor(i / 2) * 1.0, data);
    if (p.t === "bed") cube(g, ITEM_COLOR.bed, o, 0.9, 0.45, 1.9, -0.6 + i * 1.1, 0.23, 0, data);
  }
}
let hotKeys = new Set(), pvKeys = new Set(), solids = [], walkers = [];
function rebuild() {
  world.clear();
  const sty = (layer, key, lv) => ({ fade: lv > ui.show && ui.mode === "top", hot: hotKeys.has(layer + key), pv: pvKeys.has(layer + key) });
  for (const k in base.found) { const p = base.found[k]; prism(world, p, fh() + 0.5, -0.5, COLOR[p.tier], sty("found", k, 0), { layer: "found", key: k, lv: 0, top: 0 }); }
  for (const k in base.block) { const p = base.block[k]; prism(world, p, WALL_H, lvlY(p.lv), COLOR[p.tier], sty("block", k, p.lv), { layer: "block", key: k, lv: p.lv, top: p.lv + 1 }); }
  for (const k in base.floor) { const p = base.floor[k]; drawFloor(world, k, p, sty("floor", k, p.lv), { layer: "floor", key: k, lv: p.lv, top: p.lv }); }
  for (const k in base.edge) { const p = base.edge[k]; drawEdge(world, k, p, sty("edge", k, p.lv), { layer: "edge", key: k, lv: p.lv, ...(["half", "low"].includes(p.t) ? {} : { top: p.lv + 1 }) }); }
  for (const k in base.stair) { const p = base.stair[k]; drawStair(world, p, sty("stair", k, p.lv), { layer: "stair", key: k, lv: p.lv, top: p.lv }); }
  for (const k in base.item) { const p = base.item[k]; drawItem(world, p, sty("item", k, p.lv), { layer: "item", key: k, lv: p.lv, top: p.lv }); }
  solids = []; walkers = [ground];
  const F = [...footprints(base).values()], cx = F.length ? F.reduce((a, p) => a + p.x, 0) / F.length : 0, cz = F.length ? F.reduce((a, p) => a + p.z, 0) / F.length : 0;
  sun.target.position.set(cx, 0, cz); sun.position.set(cx + 30, 50, cz + 20);
  world.updateMatrixWorld(true);
  world.traverse(m => { if (!m.isMesh) return; m.castShadow = !m.material.transparent; m.receiveShadow = true; if (m.material.transparent) return; walkers.push(m); if (!m.userData.walk && m.userData.layer !== "item") solids.push(m); });
}

/* ───────── Nişan: oyuncunun baktığı yerde ne koyulur ───────── */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const supports = (pk, lv) => lv === 0 ? !!base.found[pk] : !!(base.floor[lk(pk, lv)] || base.block[lk(pk, lv - 1)]);
function aimHit(ev) {
  if (ui.mode === "fps") ndc.set(0, 0);
  else { const r = canvas.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); }
  ray.setFromCamera(ndc, camera); ray.far = ui.mode === "fps" ? REACH : 400;
  return ray.intersectObjects([...world.children, ground], true).find(h => h.object.isMesh && !h.object.material.transparent) || null;
}
// Bakılan yerin katı ve noktası
function aimInfo(h) {
  if (!h) return null;
  const d = h.object.userData, ny = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).y : 1;
  const top = ny > 0.7, lv = d.ground ? 0 : top && d.top !== undefined ? d.top : (d.lv ?? 0);
  return { point: h.point, lv, data: d, top };
}
const nearest = (list, pt, max, f) => { let best = null, bd = max; for (const c of list) { const q = f(c), dd = Math.hypot(q.x - pt.x, q.z - pt.z); if (dd < bd) { bd = dd; best = c; } } return best; };
// Seçili araca göre aday: { layer, key, piece } | { act, layer, key } | { bad }
function candidate(ev) {
  const A = aimInfo(aimHit(ev));
  if (!A) return null;
  if (ui.slot === "hammer") return A.data.layer ? { act: ui.hammer, layer: A.data.layer, key: A.data.key } : null;
  if (ui.slot === "deploy") {
    const it = DEPLOY.find(d => d.id === ui.deploy);
    if (it.item) return polyFor(A, (pk, p) => ({ layer: "item", key: lk(pk, A.lv), piece: { ...geo(p), lv: A.lv, t: it.item } }));
    const d = A.data, p = d.layer && base[d.layer][d.key];
    const fits = p && ((it.on === "hatch" && d.layer === "floor" && p.t === "frame") || (d.layer === "edge" && p.t === it.on));
    if (!fits) return { bad: L({ doorway: "Bu kapı, kapı yerine takılır", frame: "Bu kapı duvar çerçevesine takılır", hatch: "Kapak kat çerçevesine takılır", window: "Pencereye takılır" }[it.on], { doorway: "Goes in a doorway", frame: "Goes in a wall frame", hatch: "Goes in a floor frame", window: "Goes in a window" }[it.on]) };
    return { layer: d.layer, key: d.key, piece: { ...p, door: it.door } };
  }
  const t = PLAN.find(x => x.id === ui.plan), tier = ui.tier, pt = A.point, F = footprints(base), Fv = [...F.values()];
  if (t.layer === "found") {
    const fs = Object.values(base.found), cands = [];
    for (const f of fs) for (const [a, c] of polyEdges(f)) { const q = outward(f, a, c, t.s); if (!fs.some(o => overlaps(o, q))) cands.push(q); }
    let q = nearest(cands, pt, 2.2, c => c);
    if (!q) {
      if (!A.data.ground) return { bad: L("Temel yere ya da başka bir temelin kenarına konur", "Place on the ground or next to a foundation") };
      q = { s: t.s, x: pt.x, z: pt.z, r: -camera.rotation.y - Math.PI / 2 + ui.rot * Math.PI / 12 };
      if (fs.some(o => overlaps(o, q))) return { bad: L("Başka temelle çakışıyor", "Overlaps another foundation") };
    }
    return { layer: "found", key: polyKey(q), piece: { ...geo(q), tier } };
  }
  if (t.layer === "block") {
    const lv = A.lv, cands = [];
    for (const [pk, p] of F) if (p.s === t.s && (lv === 0 ? base.found[pk] : base.block[lk(pk, lv - 1)]) && !base.block[lk(pk, lv)]) cands.push(p);
    const q = nearest(cands, pt, 2.2, c => c);
    if (!q) return { bad: L("Yüksek temel, temelin ya da başka yüksek temelin üstüne konur", "Stack on a foundation or another stacked foundation") };
    return { layer: "block", key: lk(polyKey(q), lv), piece: { ...geo(q), lv, tier } };
  }
  if (t.layer === "edge") {
    const lv = A.lv, cands = [];
    for (const [pk, p] of F) for (const [a, c] of polyEdges(p)) { const mk = midKey(a, c); if (supports(pk, lv) || base.edge[lk(mk, lv - 1)]) cands.push({ a, c, mk }); }
    const e = nearest(cands, pt, 2.0, c => ({ x: (c.a.x + c.c.x) / 2, z: (c.a.z + c.c.z) / 2 }));
    if (!e) return { bad: L("Duvar temelin ya da katın kenarına konur", "Walls go on a foundation or floor edge") };
    const old = base.edge[lk(e.mk, lv)], same = old && old.t === t.t;
    return { layer: "edge", key: lk(e.mk, lv), piece: { ax: e.a.x, az: e.a.z, bx: e.c.x, bz: e.c.z, lv, t: t.t, tier: same ? old.tier : tier, ...(["doorway", "frame", "window"].includes(t.t) ? { door: same ? old.door : "none" } : {}) } };
  }
  if (t.layer === "floor") {
    // Duvarın tepesine bakıyorsan bir üst kat; katın üstüne bakıyorsan aynı katta dışa doğru genişlet
    const lv = A.data.layer === "edge" ? A.data.lv + 1 : A.data.layer === "floor" && A.top ? A.data.lv : A.top ? Math.max(1, A.lv) : (A.data.lv ?? 0) + 1;
    const cands = [];
    for (const [pk, p] of F) {
      if (p.s === t.s && !base.floor[lk(pk, lv)] && !base.block[lk(pk, lv - 1)]) cands.push(p);
      if (base.floor[lk(pk, lv)] || base.block[lk(pk, lv - 1)]) for (const [a, c] of polyEdges(p)) { const q = outward(p, a, c, t.s); if (!Fv.some(o => overlaps(o, q))) cands.push(q); }
    }
    const hp = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -lvlY(lv)), new THREE.Vector3()) || pt;
    const q = nearest(cands, hp, 2.4, c => c);
    if (!q) return { bad: L("Kat duvarların üstüne ya da başka katın kenarına konur", "Floors go on top of walls or next to a floor") };
    return { layer: "floor", key: lk(polyKey(q), lv), piece: { ...geo(q), lv, t: t.t, tier, ...(t.t === "frame" ? { door: "none" } : {}) } };
  }
  if (t.id === "steps") {
    const fs = Object.values(base.found), cands = [];
    for (const f of fs) for (const [a, c] of polyEdges(f)) {
      if (fs.some(o => overlaps(o, outward(f, a, c, "sq")))) continue;
      const mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2; cands.push({ s: "sq", x: mx, z: mz, r: Math.atan2(mz - f.z, mx - f.x), mk: midKey(a, c) });
    }
    const q = nearest(cands, pt, 2.0, c => c);
    if (!q) return { bad: L("Temel basamağı temelin dış kenarına konur", "Foundation steps go on an outer foundation edge") };
    return { layer: "stair", key: "steps:" + q.mk, piece: { ...geo(q), lv: 0, t: "steps", tier } };
  }
  // merdiven, rampa
  return polyFor(A, (pk, p) => p.s !== t.s ? { bad: t.s === "sq" ? L("Bu kare parçaya konur", "Needs a square") : L("Bu üçgen parçaya konur", "Needs a triangle") } : { layer: "stair", key: lk(pk, A.lv), piece: { ...geo(p), lv: A.lv, t: t.t, tier, rot: ui.rot % 4 } });
}
function polyFor(A, make) {
  for (const [pk, p] of footprints(base)) if (inside(p, A.point.x, A.point.z)) return supports(pk, A.lv) ? make(pk, p) : { bad: L("Altında temel ya da kat yok", "Needs a foundation or floor below") };
  return { bad: L("Temelin ya da katın üstüne bak", "Look at a foundation or floor") };
}

/* ───────── Uygulama ───────── */
function snapshot() { history.push(encode(base)); if (history.length > 150) history.shift(); future.length = 0; }
function apply(c) {
  if (!c || c.bad) { if (c && c.bad) toast(c.bad); return false; }
  if (c.act) {
    const p = base[c.layer][c.key]; if (!p) return false;
    if (c.act === "remove") { snapshot(); setPiece(base, c.layer, c.key, null); return true; }
    if (c.act === "open") return toggleDoor(c.layer, c.key);
    if (c.act === "rotate") { if (c.layer !== "stair") { toast(L("Sadece merdiven döner", "Only stairs rotate")); return false; } snapshot(); p.rot = ((p.rot || 0) + 1) % 4; return true; }
    if (c.layer === "item" || p.tier === c.act) return false;
    snapshot(); p.tier = c.act; return true;
  }
  if (c.layer === "item") {
    const cur = base.item[c.key];
    if (c.piece.t === "tc") for (const k in base.item) if (base.item[k].t === "tc" && k !== c.key) { delete base.item[k]; toast(L("Base'de tek TC olur: eskisi taşındı", "Only one TC: moved it")); }
    if (cur && cur.t === c.piece.t) { if (cur.t === "tc" || (cur.n || 1) >= 4) return false; snapshot(); cur.n = (cur.n || 1) + 1; return true; }
  }
  const cur = base[c.layer][c.key];
  if (cur && JSON.stringify(cur) === JSON.stringify(c.piece)) return false;
  snapshot(); setPiece(base, c.layer, c.key, c.piece); return true;
}
function toggleDoor(layer, key) {
  const p = base[layer]?.[key];
  if (!p || !p.door || p.door === "none" || (layer === "edge" && p.t === "window")) return false;
  openDoors.has(key) ? openDoors.delete(key) : openDoors.add(key); rebuild(); return false;
}

/* ───────── Hayalet (yerleştirme önizlemesi) ───────── */
function showGhost(c) {
  ghost.clear(); const tip = $("tip");
  tip.hidden = !(c && c.bad); if (c && c.bad) tip.textContent = c.bad;
  if (!c || c.bad) return;
  if (c.act) {
    const col = c.act === "remove" ? "#ff3b2f" : "#ffd23a";
    world.traverse(m => { if (m.isMesh && m.userData.key === c.key && m.userData.layer === c.layer) { const g = new THREE.Mesh(m.geometry, mat(col, { ghost: true })); g.applyMatrix4(m.matrixWorld); ghost.add(g); } });
    return;
  }
  const o = { ghost: true }, p = c.piece;
  if (c.layer === "found") prism(ghost, p, fh() + 0.5, -0.5, "#7fe07a", o);
  else if (c.layer === "block") prism(ghost, p, WALL_H, lvlY(p.lv), "#7fe07a", o);
  else if (c.layer === "floor") drawFloor(ghost, c.key, p, o);
  else if (c.layer === "edge") drawEdge(ghost, c.key, p, o);
  else if (c.layer === "stair") drawStair(ghost, p, o);
  else if (c.layer === "item") drawItem(ghost, p, o);
  ghost.traverse(m => { if (m.isMesh) m.material = mat("#7fe07a", o); });
}

/* ───────── Oyuncu (birinci şahıs) ───────── */
const player = { pos: new THREE.Vector3(0, 0, 14), vy: 0, yaw: 0, pitch: -0.15, ground: true, fly: false };
const keys = new Set();
function spawn() {
  const F = [...footprints(base).values()];
  const cx = F.length ? F.reduce((s, p) => s + p.x, 0) / F.length : 0, cz = F.length ? F.reduce((s, p) => s + p.z, 0) / F.length : 0;
  const far = F.length ? Math.max(...F.map(p => Math.hypot(p.x - cx, p.z - cz))) + 8 : 10;
  player.pos.set(cx, 0, cz + far); player.yaw = 0; player.pitch = -0.12; player.vy = 0;
}
const down = new THREE.Raycaster(), side = new THREE.Raycaster(), V_DOWN = new THREE.Vector3(0, -1, 0);
function groundAt(x, y, z) { down.set(new THREE.Vector3(x, y + 0.6, z), V_DOWN); down.far = 80; const h = down.intersectObjects(walkers, false)[0]; return h ? h.point.y : 0; }
function blocked(from, dir, dist) {
  for (const hgt of [0.55, 1.2, 1.75]) { side.set(new THREE.Vector3(from.x, from.y + hgt, from.z), dir); side.far = dist + 0.35; if (side.intersectObjects(solids, false).length) return true; }
  return false;
}
function stepPlayer(dt) {
  if (document.pointerLockElement !== canvas) { camera.position.set(player.pos.x, player.pos.y + EYE, player.pos.z); camera.rotation.set(player.pitch, player.yaw, 0); return; }
  const sp = player.fly ? 12 : keys.has("ShiftLeft") ? 8 : 4.5;
  const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const mv = new THREE.Vector3();
  if (keys.has("KeyW")) mv.add(fwd); if (keys.has("KeyS")) mv.sub(fwd); if (keys.has("KeyD")) mv.add(right); if (keys.has("KeyA")) mv.sub(right);
  stepHand(dt, mv.lengthSq() > 0 && player.ground);
  if (mv.lengthSq()) mv.normalize().multiplyScalar(sp * dt);
  if (player.fly) {
    player.pos.add(mv);
    if (keys.has("Space")) player.pos.y += sp * dt; if (keys.has("KeyC")) player.pos.y = Math.max(0, player.pos.y - sp * dt);
  } else {
    for (const ax of ["x", "z"]) {
      const d = mv[ax]; if (!d) continue;
      const dir = new THREE.Vector3(ax === "x" ? Math.sign(d) : 0, 0, ax === "z" ? Math.sign(d) : 0);
      if (!blocked(player.pos, dir, Math.abs(d))) player.pos[ax] += d;
    }
    player.vy -= 22 * dt; player.pos.y += player.vy * dt;
    const g = groundAt(player.pos.x, player.pos.y, player.pos.z);
    if (player.pos.y <= g + 0.02) { player.pos.y = g; player.vy = 0; player.ground = true; } else player.ground = false;
    if (keys.has("Space") && player.ground) { player.vy = 7; player.ground = false; }
    if (player.pos.y < -5) spawn();
  }
  camera.position.set(player.pos.x, player.pos.y + EYE, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
}

/* ───────── Eldeki alet (yapı kağıdı, çekiç, eşya) ───────── */
scene.add(camera);
const hand = new THREE.Group(); camera.add(hand);
const vm = (geo, m) => { m.depthTest = false; m.depthWrite = false; const x = new THREE.Mesh(geo, m); x.renderOrder = 10; return x; };
const HANDS = {
  plan: (() => { const g = new THREE.Group(), p = vm(new THREE.PlaneGeometry(0.34, 0.24), new THREE.MeshBasicMaterial({ map: tex("plan"), side: THREE.DoubleSide })); p.rotation.set(-0.9, 0.25, 0.1); g.add(p); return g; })(),
  hammer: (() => { const g = new THREE.Group(), h = vm(new THREE.BoxGeometry(0.035, 0.36, 0.035), new THREE.MeshLambertMaterial({ color: "#7a4d27" })), hd = vm(new THREE.BoxGeometry(0.16, 0.06, 0.06), new THREE.MeshLambertMaterial({ color: "#8f969b" }));
    hd.position.y = 0.17; g.add(h, hd); g.rotation.set(0.3, 0, 0.5); return g; })(),
  deploy: (() => { const g = new THREE.Group(), b = vm(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshLambertMaterial({ color: "#8a5a31" })); g.add(b); g.rotation.set(0.3, 0.6, 0); return g; })(),
};
for (const k in HANDS) hand.add(HANDS[k]);
hand.position.set(0.32, -0.3, -0.62); hand.scale.setScalar(0.8);
let swing = 0, bobT = 0;
function stepHand(dt, moving) {
  for (const k in HANDS) HANDS[k].visible = ui.slot === k;
  bobT += moving ? dt * 9 : 0; swing = Math.max(0, swing - dt * 5);
  hand.position.set(0.32 + Math.cos(bobT) * 0.012, -0.3 + Math.abs(Math.sin(bobT)) * 0.015 - swing * 0.05, -0.62 + swing * 0.06);
  hand.rotation.x = -swing * 0.6;
}

/* ───────── Daire menü (Rust'taki gibi sağ tık basılı) ───────── */
const radial = { open: false, items: [], sel: -1, dx: 0, dy: 0, cx: 0, cy: 0 };
const listOf = slot => slot === "plan" ? PLAN : slot === "hammer" ? HAMMER : DEPLOY;
function openRadial(ev) {
  radial.open = true; radial.items = listOf(ui.slot).map(p => ({ id: p.id, label: nm(p) })); radial.sel = -1; radial.dx = radial.dy = 0;
  const r = canvas.getBoundingClientRect(), free = ev && !document.pointerLockElement && ui.mode === "top";
  radial.cx = (free ? ev.clientX : r.left + r.width / 2) - r.left; radial.cy = (free ? ev.clientY : r.top + r.height / 2) - r.top;
  drawRadial();
}
function moveRadial(ev) {
  if (document.pointerLockElement) { radial.dx += ev.movementX; radial.dy += ev.movementY; } else { const r = canvas.getBoundingClientRect(); radial.dx = ev.clientX - r.left - radial.cx; radial.dy = ev.clientY - r.top - radial.cy; }
  const r = Math.hypot(radial.dx, radial.dy);
  if (r > 30) { const k = Math.min(1, 160 / r); radial.dx *= k; radial.dy *= k; const n = radial.items.length, a = (Math.atan2(radial.dx, -radial.dy) + 2 * Math.PI) % (2 * Math.PI); radial.sel = Math.round(a / (2 * Math.PI / n)) % n; }
  drawRadial();
}
function closeRadial() {
  if (!radial.open) return; radial.open = false; $("radial").hidden = true;
  const it = radial.items[radial.sel]; if (!it) return;
  if (ui.slot === "plan") ui.plan = it.id;
  else if (ui.slot === "deploy") ui.deploy = it.id;
  else { ui.hammer = it.id; const c = candidate(lastEv); if (c && c.act && apply(c)) changed(); } // çekiç: oyundaki gibi baktığın parçaya hemen uygular
  refreshUI();
}
function drawRadial() {
  const el = $("radial"), n = radial.items.length, ch = canvas.clientHeight, Ry = Math.min(ch / 2 - 40, 90 + n * 7), Rx = Math.min(canvas.clientWidth / 2 - 60, Ry * 1.45);
  el.hidden = false;
  el.innerHTML = `<div class="ring" style="width:${Rx * 2 + 120}px;height:${Ry * 2 + 70}px;left:${radial.cx}px;top:${radial.cy}px">` +
    radial.items.map((it, i) => { const a = i * 2 * Math.PI / n; return `<div class="ri${i === radial.sel ? " on" : ""}" style="left:${Rx + 60 + Math.sin(a) * Rx}px;top:${Ry + 35 - Math.cos(a) * Ry}px">${it.label}</div>`; }).join("") +
    `<div class="rc">${radial.sel >= 0 ? radial.items[radial.sel].label : L("Fareyle seç, bırak", "Move and release")}</div></div>`;
}

/* ───────── Girdi ───────── */
let lastEv = { clientX: innerWidth / 2, clientY: innerHeight / 2 }, painting = false, lastKey = null;
canvas.addEventListener("click", () => { if (ui.mode === "fps" && !document.pointerLockElement && !radial.open) canvas.requestPointerLock?.(); });
canvas.addEventListener("pointerdown", ev => {
  lastEv = ev;
  if (ev.button === 2 && ui.mode === "fps" && document.pointerLockElement) { openRadial(ev); return; }
  if (ev.button !== 0) return;
  if (ui.mode === "fps" && !document.pointerLockElement) return;
  const c = candidate(ev); painting = ui.mode === "top"; lastKey = c && c.key; swing = 1;
  if (apply(c)) changed();
});
addEventListener("pointerup", ev => { painting = false; if (ev.button === 2) closeRadial(); if (timer) { clearTimeout(timer); timer = setTimeout(analyze, 30); } });
document.addEventListener("mousemove", ev => {
  lastEv = ev;
  if (radial.open) { moveRadial(ev); return; }
  if (ui.mode === "fps" && document.pointerLockElement === canvas) {
    if (performance.now() - lockedAt < 150 || Math.abs(ev.movementX) > 250 || Math.abs(ev.movementY) > 250) return; // kilit anındaki fare sıçramasını yok say
    player.yaw -= ev.movementX * 0.0022; player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - ev.movementY * 0.0022));
  } else if (ui.mode === "top" && painting && ev.target === canvas) { const c = candidate(ev); if (c && c.key !== lastKey) { lastKey = c.key; if (apply(c)) changed(); } }
});
canvas.addEventListener("contextmenu", e => e.preventDefault());
canvas.addEventListener("wheel", e => {
  if (ui.mode !== "fps") return; e.preventDefault();
  if (e.shiftKey) return setFH(fh() + (e.deltaY < 0 ? 0.25 : -0.25));
  const list = listOf(ui.slot), i = (list.findIndex(x => x.id === ui[ui.slot]) + (e.deltaY > 0 ? 1 : -1) + list.length) % list.length;
  ui[ui.slot] = list[i].id; refreshUI();
}, { passive: false });
let lockedAt = 0;
document.addEventListener("pointerlockchange", () => { lockedAt = performance.now(); $("lock").hidden = !!document.pointerLockElement || ui.mode !== "fps"; keys.clear(); if (radial.open) { radial.open = false; $("radial").hidden = true; } });
addEventListener("keydown", e => {
  if (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT") return;
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyY") { e.preventDefault(); redo(); return; }
  keys.add(e.code);
  if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
  if (e.repeat) return;
  if (["Digit1", "Digit2", "Digit3"].includes(e.code)) { ui.slot = SLOTS[+e.code.slice(5) - 1].id; refreshUI(); }
  if (e.code === "KeyQ") openRadial(lastEv);
  if (e.code === "KeyR") { ui.rot = (ui.rot + 1) % 24; saveUI(); }
  if (e.code === "KeyE") { const h = aimInfo(aimHit(lastEv)); if (h && h.data.layer) toggleDoor(h.data.layer, h.data.key); }
  if (e.code === "KeyF" && ui.mode === "fps") { player.fly = !player.fly; player.vy = 0; toast(player.fly ? L("Uçma açık (Space yukarı, C aşağı)", "Fly on (Space up, C down)") : L("Uçma kapalı", "Fly off")); }
  if (e.code === "PageUp" || e.code === "PageDown") { e.preventDefault(); setFH(fh() + (e.code === "PageUp" ? 0.25 : -0.25)); }
  if (e.code === "KeyV") setMode(ui.mode === "fps" ? "top" : "fps");
  if (e.code === "KeyT") { ui.tier = TIERS[(TIERS.indexOf(ui.tier) + 1) % TIERS.length]; refreshUI(); toast(L("Koyma seviyesi: ", "Place tier: ") + L(...TIER_NAME[ui.tier])); }
});
addEventListener("keyup", e => { keys.delete(e.code); if (e.code === "KeyQ") closeRadial(); });
function setMode(m) {
  ui.mode = m; saveUI();
  if (m === "top") { document.exitPointerLock?.(); orbit.enabled = true; frame(); } else orbit.enabled = false;
  $("lock").hidden = m !== "fps" || !!document.pointerLockElement;
  $("cross").hidden = m !== "fps"; grid.visible = m === "top"; hand.visible = m === "fps";
  rebuild(); refreshUI();
}
function setFH(v) {
  v = Math.round(Math.min(FH_MAX, Math.max(FH_MIN, v)) * 4) / 4;
  if (v === fh()) return toast(L(`Temel yüksekliği ${FH_MIN}–${FH_MAX} m arası`, `Foundation height is ${FH_MIN}–${FH_MAX} m`));
  snapshot(); base.fh = v; changed(); refreshUI(); toast(L(`Temel yüksekliği: ${v} m`, `Foundation height: ${v} m`));
}
function undo() { if (!history.length) return; future.push(encode(base)); base = decode(history.pop()); changed(); }
function redo() { if (!future.length) return; history.push(encode(base)); base = decode(future.pop()); changed(); }

/* ───────── Sol panel ───────── */
const GROUPS = [
  { n: ["Temeller", "Foundations"], ids: ["found", "tfound", "block", "tblock", "steps"] },
  { n: ["Duvarlar", "Walls"], ids: ["wall", "doorway", "window", "wframe", "half", "low"] },
  { n: ["Katlar", "Floors"], ids: ["floor", "tfloor", "fframe", "tfframe"] },
  { n: ["Merdiven ve çatı", "Stairs and roofs"], ids: ["ustair", "lstair", "spiral", "tspiral", "ramp", "roof", "troof"] },
];
function leftPanel() {
  const sel = (slot, id) => ui.slot === slot && ui[slot] === id ? " on" : "";
  const el = $("left");
  el.innerHTML = `
    <h1>Raid<b>Kit</b><small>${L("Base Yapım", "Base Builder")}</small></h1>
    <div class="row mode"><button class="btn${ui.mode === "fps" ? " on" : ""}" data-mode="fps">${L("Oyuncu", "Player")}</button><button class="btn${ui.mode === "top" ? " on" : ""}" data-mode="top">${L("Yukarıdan", "Top view")}</button></div>
    <h2>${L("Yapı kağıdı", "Building plan")} <kbd>1</kbd></h2>
    ${GROUPS.map(g => `<section><h3>${L(...g.n)}</h3><div class="grid">${g.ids.map(id => `<button class="btn${sel("plan", id)}" data-plan="${id}">${nm(PLAN.find(p => p.id === id))}</button>`).join("")}</div></section>`).join("")}
    <section><h3>${L("Temel yüksekliği", "Foundation height")} <kbd>PgUp/PgDn</kbd></h3><div class="row tier"><button class="btn" data-fh="-1">−</button><button class="btn" disabled>${fh().toFixed(2).replace(/0$/, "")} m</button><button class="btn" data-fh="1">+</button></div>
      <p class="note">${L("Rust'ta temeli serbest koyarken biraz yukarı ya da aşağı koyabilirsin; eteği yere kadar uzar. Bütün base'i yükseltir.", "In Rust a freehand foundation can sit a bit higher or lower; its skirt reaches the ground. Raises the whole base.")}</p></section>
    <section><h3>${L("Koyarken seviye", "Place as")} <kbd>T</kbd></h3><div class="row tier">${TIERS.map(t => `<button class="btn${ui.tier === t ? " on" : ""}" data-tier="${t}"><span class="sw" style="background:${COLOR[t]}"></span>${L(...TIER_NAME[t])}</button>`).join("")}</div>
      <p class="note">${L("Oyundaki gibi Twig koy, sonra çekiçle yükselt; istersen buradan doğrudan seç.", "Place twig like in game and upgrade with the hammer, or pick a tier here.")}</p></section>
    <h2>${L("Çekiç", "Hammer")} <kbd>2</kbd></h2><div class="grid">${HAMMER.map(h => `<button class="btn${sel("hammer", h.id)}" data-hammer="${h.id}">${nm(h)}</button>`).join("")}</div>
    <h2>${L("Kapı ve eşya", "Doors & items")} <kbd>3</kbd></h2><div class="grid">${DEPLOY.map(d => `<button class="btn${sel("deploy", d.id)}" data-deploy="${d.id}">${nm(d)}</button>`).join("")}</div>
    ${ui.mode === "top" ? `<section><h3>${L("Gösterilen kat", "Show levels")}</h3><div class="row tier">${[99, 0, 1, 2, 3].map(v => `<button class="btn${ui.show === v ? " on" : ""}" data-show="${v}">${v === 99 ? L("Hepsi", "All") : v + 1}</button>`).join("")}</div></section>` : ""}
    <section class="row"><button class="btn" id="a-undo">${L("Geri al", "Undo")}</button><button class="btn" id="a-ex">${L("Örnek base", "Example")}</button><button class="btn" id="a-clr">${L("Temizle", "Clear")}</button></section>
    <p class="note">${L("Rakamlar RaidKit'in hasar hesabı (dıştan, bomba atarsız). Yapı ve eşya maliyetleri Rust wiki (rustclash) güncel değerleri. Yüksek temel bir kat yüksekliğinde içi dolu blok sayılır; canı aynı seviyedeki duvarla aynı.", "Numbers use RaidKit's damage engine (from outside, no grenade launcher). Build and item costs follow the current Rust wiki (rustclash). A stacked foundation is a solid block one level tall with wall HP.")}</p>
    <p class="note"><a href="https://kagan4545.github.io/Tak-lma-/">‹ RaidKit</a></p>`;
  el.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => setMode(b.dataset.mode));
  for (const s of ["plan", "hammer", "deploy"]) el.querySelectorAll(`[data-${s}]`).forEach(b => b.onclick = () => { ui.slot = s; ui[s] = b.dataset[s]; refreshUI(); });
  el.querySelectorAll("[data-fh]").forEach(b => b.onclick = () => setFH(fh() + 0.25 * +b.dataset.fh));
  el.querySelectorAll("[data-tier]").forEach(b => b.onclick = () => { ui.tier = b.dataset.tier; refreshUI(); });
  el.querySelectorAll("[data-show]").forEach(b => b.onclick = () => { ui.show = +b.dataset.show; refreshUI(); rebuild(); });
  $("a-undo").onclick = undo;
  $("a-ex").onclick = () => { snapshot(); base = example(); changed(); frame(); spawn(); };
  $("a-clr").onclick = e => {
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = L("Emin misin? Tekrar bas", "Sure? Click again"); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = L("Temizle", "Clear"); } }, 2500); return; }
    snapshot(); base = createBase(); changed(); toast(L("Silindi · Ctrl+Z geri getirir", "Cleared · Ctrl+Z restores"));
  };
}
function hud() {
  const cur = ui.slot === "plan" ? nm(PLAN.find(p => p.id === ui.plan)) + ` · ${L(...TIER_NAME[ui.tier])}` : ui.slot === "hammer" ? L("Çekiç", "Hammer") + ": " + nm(HAMMER.find(h => h.id === ui.hammer)) : nm(DEPLOY.find(d => d.id === ui.deploy));
  $("belt").innerHTML = `<div class="cur">${cur}</div>` + SLOTS.map((s, i) => `<button class="slot${ui.slot === s.id ? " on" : ""}" data-slot="${s.id}"><kbd>${i + 1}</kbd>${nm(s)}</button>`).join("");
  $("belt").querySelectorAll("[data-slot]").forEach(b => b.onclick = () => { ui.slot = b.dataset.slot; refreshUI(); });
  $("hud").innerHTML = ui.mode === "fps"
    ? L("<b>WASD</b> yürü · <b>Shift</b> koş · <b>Space</b> zıpla · <b>F</b> uç · <b>Sol tık</b> koy · <b>Sağ tık basılı</b> menü · <b>Tekerlek</b> parça · <b>E</b> kapı · <b>R</b> döndür · <b>T</b> seviye · <b>V</b> yukarıdan · <b>Esc</b> fare", "<b>WASD</b> move · <b>Shift</b> run · <b>Space</b> jump · <b>F</b> fly · <b>Left</b> place · <b>Hold right</b> menu · <b>Wheel</b> piece · <b>E</b> door · <b>R</b> rotate · <b>T</b> tier · <b>V</b> top view · <b>Esc</b> mouse")
    : L("<b>Sol tık</b> koy · <b>Sağ sürükle</b> döndür · <b>Tekerlek</b> yakınlaş · <b>Q basılı</b> menü · <b>V</b> oyuncu · <b>Ctrl+Z</b> geri al", "<b>Left</b> place · <b>Right drag</b> rotate · <b>Wheel</b> zoom · <b>Hold Q</b> menu · <b>V</b> player · <b>Ctrl+Z</b> undo");
}
function refreshUI() { leftPanel(); hud(); saveUI(); }

/* ───────── Sağ panel: analiz ───────── */
let timer = 0;
function changed() {
  try { localStorage.setItem(SAVE, encode(base)); } catch (e) {}
  rebuild(); clearTimeout(timer); timer = setTimeout(analyze, painting ? 400 : 80);
}
function stepWhere(s) { const lv = s.piece.lv || 0; return s.layer === "floor" ? L(`${lv}. kat tavanı`, `Level ${lv} ceiling`) : L(`${lv + 1}. kat`, `Level ${lv + 1}`); }
const resList = c => Object.keys(RES_NAME).filter(r => c[r]).map(r => `<div class="res"><span>${RES_NAME[r]}</span><b>${fmt(c[r])}</b></div>`).join("") || `<p class="muted">—</p>`;
function totalLine(path) {
  const t = pathExplosives(path), ks = Object.keys(EXP).filter(k => t[k]);
  return path.steps.filter(s => s.method).length > 1 ? `<p style="margin:0 0 6px;font-size:.84rem">${L("Toplam", "Total")}: <b>${ks.map(k => `${fmt(t[k])} ${EXP[k].name}`).join(" + ")}</b></p>` : "";
}
function analyze() {
  timer = 0;
  const P = $("panel"), has = t => Object.values(base.item).some(d => d.t === t);
  if (ui.target === "box" && !has("box")) ui.target = "tc";
  const path = raidPath(base, ui.target);
  const hk = new Set(path ? path.steps.map(s => s.layer + s.key) : []);
  if ([...hk].join() !== [...hotKeys].join()) { hotKeys = hk; rebuild(); }
  drawPath(path);
  let raidHtml;
  if (!Object.keys(base.found).length) raidHtml = `<p class="muted">${L("Yapı kağıdıyla (1) yere temel koy ya da “Örnek base”e bas.", "Place a foundation with the building plan (1), or press “Example”.")}</p>`;
  else if (!path) raidHtml = `<p class="muted">${ui.target === "tc" ? L("TC koy (3 → Alet dolabı): analiz TC'ye en ucuz yolu bulur.", "Place a TC (3 → Tool Cupboard).") : L("Kutu koy.", "Place a box.")}</p>`;
  else raidHtml = `
    <div class="big">${fmt(path.sulfur)}<small>${L("sülfür", "sulfur")}</small></div>
    <p class="muted" style="margin:4px 0 8px">${path.sulfur === 0 ? L("Hiçbir şey kırmadan girilir!", "No need to break anything!") : L(`Dışarıdan ${ui.target === "tc" ? "TC'ye" : "loot'a"} en ucuz yol (kırmızı)`, `Cheapest way in from outside (red)`)}</p>
    ${totalLine(path)}
    ${path.steps.filter(s => s.sulfur > 0 || s.what === "open").map((s, i) => `<div class="step"><i>${i + 1}</i><div>${pieceName(s.layer, s.piece)}${s.what === "door" ? ` · ${L("kapıyı kır", "break the door")}` : s.what === "open" ? ` · ${L("açık", "open")}` : ""}<br><small>${stepWhere(s)}${s.method ? " · " + methodLabel(s.method) : ""}</small></div><b>${fmt(s.sulfur)}</b></div>`).join("")}`;
  const sg = path ? suggestions(base) : { up: [], down: [] };
  const cost = buildCost(base), up = upkeep(base), ch = Object.keys(base.found).length ? checks(base, ui.people) : [];
  P.innerHTML = `
    <section class="card" id="designer"></section>
    <section class="card">
      <div class="tabs"><button class="btn${ui.target === "tc" ? " on" : ""}" data-tg="tc">${L("TC'ye raid", "Raid to TC")}</button><button class="btn${ui.target === "box" ? " on" : ""}" data-tg="box"${has("box") ? "" : " disabled"}>${L("Loot'a raid", "Raid to loot")}</button></div>
      ${raidHtml}
      <p class="muted" style="margin:10px 0 4px">${L("Raider'ın kullanabileceği patlayıcılar", "Explosives the raider can use")}</p>
      <div class="row">${EXPLOSIVES.map(k => `<button class="btn chip${ui.exp.includes(k) ? " on" : ""}" data-ex="${k}">${EXP[k].name}</button>`).join("")}</div>
    </section>
    ${sg.up.length ? `<section class="card"><h2>${L("Güçlendir", "Strengthen")}</h2>${sg.up.map((s, i) => `<div class="sug"><div>${s.text}<br><span class="plus">+${fmt(s.gain)} ${L("sülfür raid", "sulfur to raid")}</span> <span class="muted">· ${s.cost || L("bedava", "free")}</span></div><button data-up="${i}">${L("Uygula", "Apply")}</button></div>`).join("")}</section>` : ""}
    ${sg.down.length ? `<section class="card"><h2>${L("Ucuzlat (raid değişmez)", "Save (raid unchanged)")}</h2>${sg.down.map((s, i) => `<div class="sug"><div>${s.text}<br><span class="muted">${L("Tasarruf", "Saves")}: ${s.save}</span></div><button data-down="${i}">${L("Uygula", "Apply")}</button></div>`).join("")}<p class="note">${L("Her öneri tek başına denendi. Üstüne gelince parça sarı yanar.", "Each suggestion was tested on its own. Hover to highlight.")}</p></section>` : ""}
    <section class="card"><h2>${L("Kaç kişi?", "Players")}</h2>
      <div class="tabs">${[1, 2, 3, 4].map(n => `<button class="btn${ui.people === n ? " on" : ""}" data-pp="${n}">${n}</button>`).join("")}</div>
      ${ch.map(c => `<div class="chk ${c.ok ? "ok" : "no"}"><i>${c.ok ? "✓" : "!"}</i><span>${c.text}</span></div>`).join("") || `<p class="muted">—</p>`}
    </section>
    <section class="card"><h2>${L("Yapı maliyeti", "Build cost")} <span class="muted">· ${cost.blocks} ${L("blok", "blocks")}</span></h2>${resList(cost)}<p class="note">${L("Twig koyma odunu dahil (oyunda önce twig konur, sonra yükseltilir).", "Includes the twig wood paid when placing, before upgrading.")}</p></section>
    <section class="card"><h2>${L("Upkeep (24 saat)", "Upkeep (24 h)")}</h2>${resList(up)}<p class="note">${L("Yapı blokları + kapı, kapak ve pencere parçaları (oyundaki gibi). Kutu, yatak ve TC sayılmaz.", "Building blocks + doors, hatches and window parts, like in game. Boxes, beds and the TC do not count.")}</p></section>
    <section class="card"><h2>${L("Base kodu (isteğe bağlı)", "Base code (optional)")}</h2>
      <p class="note">${L("Sadece base'i Claude'a göstermek için: Kopyala, sohbete yapıştır.", "Only to show the base to Claude: copy and paste it in the chat.")}</p>
      <textarea id="code" spellcheck="false">${encode(base)}</textarea>
      <div class="row" style="margin-top:6px"><button class="btn" id="b-copy">${L("Kopyala", "Copy")}</button><button class="btn" id="b-load">${L("Yapıştırılanı yükle", "Load pasted")}</button></div>
    </section>`;
  renderDesigner(true);
  P.querySelectorAll("[data-tg]").forEach(b => b.onclick = () => { ui.target = b.dataset.tg; saveUI(); analyze(); });
  P.querySelectorAll("[data-pp]").forEach(b => b.onclick = () => { ui.people = +b.dataset.pp; saveUI(); analyze(); });
  P.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => {
    const k = b.dataset.ex, on = ui.exp.includes(k) ? ui.exp.filter(x => x !== k) : [...ui.exp, k];
    if (!on.length) return toast(L("En az bir patlayıcı seçili kalmalı", "Keep at least one explosive"));
    ui.exp = on; setExplosives(on); saveUI(); analyze();
  });
  const applyS = s => { pvKeys = new Set(); snapshot(); for (const c of s.changes) base[c.layer][c.key] = c.piece; changed(); };
  const preview = (s, el) => { el.onmouseenter = () => { pvKeys = new Set(s.changes.map(c => c.layer + c.key)); rebuild(); }; el.onmouseleave = () => { pvKeys = new Set(); rebuild(); }; };
  P.querySelectorAll("[data-up]").forEach(b => { b.onclick = () => applyS(sg.up[+b.dataset.up]); preview(sg.up[+b.dataset.up], b.parentElement); });
  P.querySelectorAll("[data-down]").forEach(b => { b.onclick = () => applyS(sg.down[+b.dataset.down]); preview(sg.down[+b.dataset.down], b.parentElement); });
  $("b-copy").onclick = async () => { const ta = $("code"); try { await navigator.clipboard.writeText(ta.value); toast(L("Kopyalandı", "Copied")); } catch (e) { ta.select(); toast(L("Seçildi: Ctrl+C", "Selected: Ctrl+C")); } };
  $("b-load").onclick = () => { try { const nb = decode($("code").value); snapshot(); base = nb; changed(); frame(); spawn(); toast(L("Base yüklendi", "Base loaded")); } catch (e) { toast(e.message); } };
}
/* ───────── Base tasarlayıcı: sürekli yeni model dener, en güçlüleri tutar ───────── */
const des = { on: false, st: newSearch(), key: "", shown: 0 };
const BUDGET_NAME = { cheap: ["Ucuz", "Cheap"], mid: ["Orta", "Medium"], rich: ["Pahalı", "Rich"] };
function renderDesigner(force) {
  const el = $("designer"); if (!el) return;
  const now = performance.now(); if (!force && now - des.shown < 350) return; des.shown = now;
  const b = ui.budget || "mid", st = des.st;
  el.innerHTML = `<h2>${L("Base tasarla", "Design a base")}</h2>
    <p class="note" style="margin-bottom:6px">${L(`Oyuncuların kullandığı kalıplardan (kare çekirdek, üçgen/kare petek, üçgen airlock, yüksek temelli TC bunker, katlı ev) sürekli yeni model dener; ${ui.people} kişi ve upkeep bütçesine göre en zor raid yiyenleri tutar.`, `Keeps trying new models from common player layouts (core, honeycomb, triangle airlock, stacked-foundation TC bunker) and keeps the hardest to raid for ${ui.people} players within the upkeep budget.`)}</p>
    <div class="tabs">${Object.keys(BUDGET_NAME).map(k => `<button class="btn${b === k ? " on" : ""}" data-bd="${k}">${L(...BUDGET_NAME[k])}</button>`).join("")}</div>
    <div class="row"><button class="btn${des.on ? " on" : ""}" id="d-run">${des.on ? L("Durdur", "Stop") : st.tried ? L("Devam et", "Continue") : L("Tasarlamaya başla", "Start designing")}</button>
      ${st.tried ? `<span class="muted" style="align-self:center">${L("Denenen", "Tried")}: ${fmt(st.tried)}</span>` : ""}</div>
    ${st.top.map((t, i) => `<div class="sug"><div><b>${fmt(Math.min(t.s.raid, t.s.loot))}</b> <span class="muted">${L("sülfür", "sulfur")}</span> · ${describeDesign(t.P, L)}<br>
      <span class="muted">TC ${fmt(t.s.raid)} · loot ${fmt(t.s.loot)} · upkeep ≈ ${fmt(t.s.uv)} / ${fmt(t.s.limit)} ${L("taş değeri", "stone value")}${t.s.bad ? " · " + L(`${t.s.bad} uyarı`, `${t.s.bad} warnings`) : ""}</span></div><button data-load="${i}">${L("Yükle", "Load")}</button></div>`).join("")}
    ${st.top.length ? `<p class="note">${L("Upkeep taş değeri yaklaşık: odun 0,5 · taş 1 · metal 2 · HQM 60.", "Upkeep stone value is rough: wood 0.5 · stone 1 · metal 2 · HQM 60.")}</p>` : ""}`;
  el.querySelectorAll("[data-bd]").forEach(x => x.onclick = () => { ui.budget = x.dataset.bd; saveUI(); des.st = newSearch(); renderDesigner(true); });
  $("d-run").onclick = () => { des.on = !des.on; renderDesigner(true); if (des.on) runDesigner(); };
  el.querySelectorAll("[data-load]").forEach(x => x.onclick = () => { const t = des.st.top[+x.dataset.load]; snapshot(); base = buildDesign(t.P, ui.people); openDoors.clear(); changed(); frame(); spawn(); toast(L("Model yüklendi · Ctrl+Z geri alır", "Model loaded · Ctrl+Z undoes")); });
}
function runDesigner() {
  if (!des.on) return;
  const key = ui.people + "|" + (ui.budget || "mid");
  if (key !== des.key) { des.key = key; des.st = newSearch(); }
  const t = performance.now();
  while (performance.now() - t < 25) designStep(des.st, ui.people, ui.budget || "mid");
  if (des.st.tried >= 5000) des.on = false;
  renderDesigner(!des.on);
  if (des.on) setTimeout(runDesigner, 20);
}
function drawPath(path) {
  pathLine.clear();
  if (!path || !path.nodes.length) return;
  const pts = path.nodes.map(n => new THREE.Vector3(n.x, lvlY(n.lv) + 1.3, n.z));
  if (pts.length === 1) pts.unshift(pts[0].clone().add(new THREE.Vector3(0, 3, 0)));
  const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.1);
  pathLine.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 8, 0.1, 6), new THREE.MeshBasicMaterial({ color: "#ff3b2f", transparent: true, opacity: 0.85, depthTest: false })));
  const end = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: "#ff3b2f" }));
  end.position.copy(pts[pts.length - 1]); pathLine.add(end);
}
let toastT = 0;
function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 2200); }
function frame() {
  const F = [...footprints(base).values()]; if (!F.length) return;
  const xs = F.map(p => p.x), zs = F.map(p => p.z), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const r = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 14;
  orbit.target.set(cx, 2, cz); camera.position.set(cx + r * 0.7, r * 0.8, cz + r * 0.9); camera.lookAt(cx, 2, cz);
}

/* ───────── Örnek: 2×2 taş base + üçgen airlock, TC iç odada ───────── */
function example() {
  const b = createBase(), st = "stone", sq = (x, z) => ({ s: "sq", x, z, r: 0 });
  const rooms = [sq(1.5, 1.5), sq(4.5, 1.5), sq(1.5, 4.5), sq(4.5, 4.5)];
  const E = (a, c, o) => { b.edge[lk(midKey(a, c), 0)] = { ax: a.x, az: a.z, bx: c.x, bz: c.z, lv: 0, t: "wall", tier: st, ...o }; };
  for (const p of rooms) { b.found[polyKey(p)] = { ...p, tier: st }; for (const [a, c] of polyEdges(p)) E(a, c); b.floor[lk(polyKey(p), 1)] = { ...p, lv: 1, t: "floor", tier: st }; }
  const pt = (x, z) => ({ x, z });
  E(pt(0, 6), pt(3, 6), { t: "doorway", door: "metal" });   // giriş → üçgen airlock'a açılır
  E(pt(0, 3), pt(3, 3), { t: "doorway", door: "metal" });   // iç kapı
  E(pt(3, 0), pt(3, 3), { t: "doorway", door: "metal" });   // TC odasına
  E(pt(3, 3), pt(6, 3), { t: "doorway", door: "wood" });    // loot odası
  E(pt(6, 0), pt(6, 3), { t: "window", door: "metal" });
  const tri = outward(rooms[2], pt(0, 6), pt(3, 6), "tri");  // üçgen airlock
  b.found[polyKey(tri)] = { ...tri, tier: st }; b.floor[lk(polyKey(tri), 1)] = { ...tri, lv: 1, t: "floor", tier: st };
  polyEdges(tri).forEach(([a, c], i) => { if (!b.edge[lk(midKey(a, c), 0)]) E(a, c, i === 1 ? { t: "doorway", door: "metal" } : {}); });
  b.item[lk(polyKey(rooms[1]), 0)] = { ...rooms[1], lv: 0, t: "tc" };
  b.item[lk(polyKey(rooms[3]), 0)] = { ...rooms[3], lv: 0, t: "box", n: 3 };
  b.item[lk(polyKey(rooms[0]), 0)] = { ...rooms[0], lv: 0, t: "bed", n: 2 };
  return b;
}

/* ───────── Başlat ───────── */
document.documentElement.lang = L("tr", "en");
$("narrow").innerHTML = L("<h2>Base Yapım bilgisayar için</h2><p>Bu sayfayı geniş bir ekranda aç.</p>", "<h2>Base Builder is for desktop</h2><p>Open this page on a wide screen.</p>");
$("lock").innerHTML = "<div>" + L("<b>Oyuna girmek için tıkla</b><br>WASD yürü · fareyle bak · sol tık koy<br>Sağ tık basılı tut: yapı kağıdı menüsü · 1/2/3: yapı kağıdı, çekiç, kapı-eşya<br>Esc: fareyi bırak (paneli kullanmak için)", "<b>Click to play</b><br>WASD move · mouse look · left click place<br>Hold right click: building plan menu · 1/2/3: plan, hammer, doors<br>Esc: release the mouse") + "</div>";
if (!Object.keys(base.found).length && !Object.keys(base.block).length) base = example();
function resize() { const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); }
addEventListener("resize", resize);
resize(); rebuild(); spawn(); setMode(ui.mode); analyze();
window.__rk = { player, camera, ui };
let last = performance.now(), aimT = 0;
renderer.setAnimationLoop(now => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (ui.mode === "fps") stepPlayer(dt); else orbit.update();
  if ((aimT += dt) > 0.06 && !radial.open) { aimT = 0; if (ui.mode === "top" || document.pointerLockElement) showGhost(candidate(lastEv)); else ghost.clear(); }
  renderer.render(scene, camera);
});
