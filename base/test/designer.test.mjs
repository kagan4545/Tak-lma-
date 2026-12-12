import { test } from "node:test";
import assert from "node:assert/strict";
import { build, randomParams, score, step, newSearch, OPTIONS } from "../src/designer.js";
import { raidPath, decode, encode } from "../src/logic.js";

// Basit tekrarlanabilir rastgele
const rng = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(42);

test("her model kapalı, TC'li, eşyası tam ve koda dönüşür", () => {
  for (let i = 0; i < 60; i++) {
    const P = randomParams(rng), b = build(P, 3), p = raidPath(b, "tc");
    assert.ok(p && p.sulfur > 0, "kapalı değil: " + JSON.stringify(P));
    const n = t => Object.values(b.item).filter(d => d.t === t).reduce((s, d) => s + (d.n || 1), 0);
    assert.equal(n("tc"), 1); if (P.w * P.d >= 4 && P.floors >= 2) assert.ok(n("box") >= 6 && n("bed") >= 3);
    decode(encode(b));
  }
});

test("petek ve HQ dış duvar raid'i artırır", () => {
  const base = { ...randomParams(rng), w: 2, d: 2, floors: 2, hc: 0, outTier: "stone", inTier: "stone", door: "metal", inner: "all", bunker: false, tcTop: false, hcTier: "stone", floorTier: "stone" };
  const s0 = score(build(base, 2), 2), s1 = score(build({ ...base, hc: 1 }, 2), 2), s2 = score(build({ ...base, outTier: "hq" }, 2), 2);
  assert.ok(s1.raid > s0.raid, `${s1.raid} > ${s0.raid}`);
  assert.ok(s2.raid > s0.raid);
});

test("arama en iyileri sıralı tutar", () => {
  const st = newSearch();
  for (let i = 0; i < 40; i++) step(st, 2, "mid", rng);
  assert.ok(st.top.length > 0 && st.top.length <= 5);
  for (let i = 1; i < st.top.length; i++) assert.ok(st.top[i - 1].s.value >= st.top[i].s.value);
});
