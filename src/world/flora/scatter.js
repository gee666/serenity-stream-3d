// Deterministic placement of every plant in one river chunk.
// A chunk covers CH metres of world Z on both banks. Placement works in river
// coordinates (z, shore distance s, bank side) and is converted to world XZ with
// the same riverGeo functions the terrain uses, so plants sit on the ground.

export const CH = 24;

/** Reach (stretch of river) types: the journey passes through places. */
export const REACHES = ['willow', 'sakura', 'maple', 'bamboo', 'pine', 'mixed'];

const FLOWER_PAL = {
  iris: [[0.26, 0.08, 0.62], [0.17, 0.14, 0.72], [0.95, 0.95, 1.0], [0.14, 0.03, 0.36], [0.55, 0.4, 0.86], [0.95, 0.72, 0.06]],
  poppy: [[0.9, 0.035, 0.02], [1.0, 0.26, 0.02], [1.0, 0.36, 0.25], [0.95, 0.93, 0.9], [0.95, 0.3, 0.4]],
  daisy: [[1, 1, 1], [1, 0.96, 0.85], [1, 0.74, 0.8], [0.95, 0.95, 0.98]],
  lavender: [[0.34, 0.2, 0.75], [0.45, 0.3, 0.86], [0.6, 0.45, 0.92], [0.84, 0.8, 0.95]],
  buttercup: [[1.0, 0.7, 0.02], [1.0, 0.52, 0.0], [1, 0.88, 0.28]],
  cosmos: [[1.0, 0.38, 0.6], [0.8, 0.07, 0.4], [1, 0.97, 0.98], [1, 0.68, 0.8], [0.7, 0.03, 0.12]],
  azalea: [[0.85, 0.08, 0.45], [1, 0.42, 0.6], [1, 1, 1], [1, 0.3, 0.24], [0.8, 0.04, 0.1], [0.7, 0.44, 0.86]],
  lily: [[1, 1, 1], [1, 0.55, 0.7], [1, 0.92, 0.6], [0.92, 0.32, 0.52], [1, 0.85, 0.9]],
};
const MEADOW = ['poppy', 'daisy', 'lavender', 'buttercup', 'cosmos'];
const REACH_FLOWERS = {
  willow: [0.2, 0.25, 0.15, 0.3, 0.1], sakura: [0.1, 0.35, 0.1, 0.3, 0.15], maple: [0.15, 0.15, 0.2, 0.15, 0.35],
  bamboo: [0.1, 0.3, 0.1, 0.35, 0.15], pine: [0.25, 0.2, 0.3, 0.15, 0.1], mixed: [0.25, 0.2, 0.2, 0.15, 0.2],
};

/** Bank (specimen) species weights per reach; entries [species, variant, weight]. */
const BANK = {
  willow: [['willow', 0, 5], ['willow', 1, 3], ['broad', 0, 1], ['maple', 2, 1], ['sakura', 0, 0.6]],
  sakura: [['sakura', 0, 5], ['sakura', 1, 3], ['willow', 0, 1], ['pine', 0, 0.6], ['maple', 2, 0.5]],
  maple: [['maple', 0, 4], ['maple', 1, 3], ['maple', 2, 1.5], ['pine', 0, 1], ['willow', 0, 0.6]],
  bamboo: [['bamboo', 0, 6], ['willow', 0, 1], ['maple', 2, 1], ['broad', 0, 0.6]],
  pine: [['pine', 0, 5], ['pine', 1, 2], ['maple', 1, 1], ['broad', 1, 1], ['sakura', 1, 0.6]],
  mixed: [['willow', 0, 2], ['maple', 0, 1.2], ['maple', 2, 1], ['sakura', 0, 1.2], ['pine', 0, 1.5], ['broad', 0, 1.5], ['bamboo', 0, 0.8]],
};
/** Hillside forest mix per reach. */
const HILL = {
  willow: [['broad', 0, 4], ['broad', 1, 2], ['pine', 1, 2], ['maple', 2, 1]],
  sakura: [['broad', 0, 3], ['sakura', 0, 2], ['pine', 1, 2], ['broad', 1, 1]],
  maple: [['broad', 0, 2], ['maple', 0, 2], ['maple', 1, 2], ['pine', 1, 1.5], ['maple', 2, 1]],
  bamboo: [['bamboo', 0, 3], ['broad', 0, 2], ['pine', 1, 1.5]],
  pine: [['pine', 1, 4], ['pine', 0, 1], ['broad', 0, 2], ['maple', 1, 0.5]],
  mixed: [['broad', 0, 3], ['broad', 1, 1.5], ['pine', 1, 2], ['maple', 0, 0.7], ['maple', 1, 0.7], ['sakura', 0, 0.5]],
};

function pick(list, r) {
  let tot = 0;
  for (const e of list) tot += e[2];
  let x = r * tot;
  for (const e of list) { x -= e[2]; if (x <= 0) return e; }
  return list[list.length - 1];
}
function pickW(weights, r) {
  let tot = 0;
  for (const w of weights) tot += w;
  let x = r * tot;
  for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x <= 0) return i; }
  return weights.length - 1;
}

/**
 * Chunk output: lists[key] = number[] of [x, y, z, yaw, sxz, sy, r, g, b] per instance,
 * trees = number[] of [x, y, z, yaw, s, sy, r, g, b, speciesIndex, variant, zone] (zone 0 bank, 1 hill).
 */
export function createScatter(ctx, speciesIndex) {
  const { riverGeo, noise, river, S } = ctx;
  const { hash21, hash11, vnoise, fbm, rng } = noise;
  const density = ctx.quality.density;

  function reachIndex(z, side) {
    const q = -z / 320 + (vnoise(-z * 0.004 + 3.7, side * 3.1) - 0.5) * 0.9;
    return Math.floor(q);
  }
  // Every block of six reaches is a shuffled permutation of all types, so the
  // journey visits each kind of place regularly and never repeats one twice in a row.
  const perms = new Map();
  function permOf(block) {
    let p = perms.get(block);
    if (p) return p;
    p = [0, 1, 2, 3, 4, 5];
    for (let i = p.length - 1; i > 0; i--) {
      const j = Math.floor(hash21(block, i * 31 + 7) * (i + 1));
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    if (block > 0 && p[0] === permOf(block - 1)[5]) { const t = p[0]; p[0] = p[1]; p[1] = t; }
    perms.set(block, p);
    return p;
  }
  function reachType(idx) {
    const n = REACHES.length, block = Math.floor(idx / n);
    return REACHES[permOf(block)[idx - block * n]];
  }
  const reachAt = (z, side) => reachType(reachIndex(z, side));

  /** 0 free, 1 = no tall plants (bridge clearing), 2 = landing: only short grass. */
  function clearance(z, s, side) {
    const d = -z / S;
    const slot = Math.round((d - river.firstBridgeD) / river.bridgeSpacing);
    let c = 0;
    if (slot >= 0 && Math.abs(d - river.bridgeDistance(slot)) < 150 && s < 7) c = 1;
    const lvl = ctx.sim.level;
    if (lvl && side > 0 && d > lvl.length - 200 && d < lvl.length + 400 && s < 22) c = 2;
    return c;
  }

  function world(z, s, side) {
    return riverGeo.riverCenter(z) + side * (riverGeo.riverHalfWidth(z) + s);
  }

  function build(ci) {
    const lists = {};
    const trees = [];
    const add = (key, x, y, z, yaw, sxz, sy, c) => {
      (lists[key] ??= []).push(x, y, z, yaw, sxz, sy, c[0], c[1], c[2]);
    };
    const z0 = -ci * CH, z1 = -(ci + 1) * CH; // z0 upstream edge (larger z)
    const H = riverGeo.terrainHeight;
    const groundMin = (x, z, r) => Math.min(H(x, z), H(x + r, z), H(x - r, z), H(x, z + r), H(x, z - r));
    const col = (r, v = 0.08) => [1 - v + r() * 2 * v, 1 - v + r() * 2 * v, 1 - v + r() * 2 * v];

    for (const side of [-1, 1]) {
      const R = rng((ci * 2654435761 + (side > 0 ? 97 : 13)) >>> 0);
      const sideSeed = side > 0 ? 71.3 : -13.9;

      /* ---------- bank specimen trees ---------- */
      const spacing = 8.5 / Math.sqrt(density);
      for (let zz = z0 - R() * spacing; zz > z1; zz -= spacing * (0.7 + R() * 0.6)) {
        const reach = reachAt(zz, side);
        const e = pick(BANK[reach], R());
        const [sp, variant] = e;
        const clump = fbm(zz * 0.015, sideSeed, 2);
        if (R() > 0.35 + clump * 0.7) continue;
        let s = sp === 'willow' ? 1.6 + R() * 2.2 : sp === 'bamboo' ? 2.5 + R() * 5 : 1.8 + R() * 7;
        if (sp === 'pine' && R() < 0.5) s = 1.6 + R() * 1.5; // leaning pines right at the water
        if (clearance(zz, s - 4, side)) continue;
        const x = world(zz, s, side);
        const y = groundMin(x, zz, 0.6) - 0.06;
        if (y < 0.05) continue;
        const lean = sp === 'willow' || sp === 'pine' || sp === 'sakura';
        const yaw = lean ? Math.atan2(0, -side) + (R() - 0.5) * 0.9 : R() * 6.283;
        const sc = 0.85 + R() * 0.35;
        const c = col(R, 0.07);
        trees.push(x, y, zz, yaw, sc, sc * (0.92 + R() * 0.16), c[0], c[1], c[2], speciesIndex[sp], variant, 0);
        if (sp === 'bamboo') { // groves: a few more clumps behind the first
          for (let k = 0; k < 2; k++) {
            if (R() > 0.6) continue;
            const s2 = s + 2.5 + R() * 6, z2 = zz + (R() - 0.5) * 6;
            if (clearance(z2, s2 - 4, side)) continue;
            const x2 = world(z2, s2, side), y2 = groundMin(x2, z2, 0.6) - 0.06;
            const sc2 = 0.85 + R() * 0.35;
            trees.push(x2, y2, z2, R() * 6.283, sc2, sc2 * (0.9 + R() * 0.2), c[0], c[1], c[2], speciesIndex.bamboo, 0, 0);
          }
        }
        // companions at the foot of bank trees
        if (sp !== 'bamboo' && R() < 0.55) {
          const s2 = s + (R() - 0.3) * 2.5, z2 = zz + (R() - 0.5) * 3;
          if (s2 > 1.2 && !clearance(z2, s2, side)) {
            const x2 = world(z2, s2, side);
            const k2 = R() < 0.5 && reach !== 'pine' ? 'azalea' : 'shrub';
            add(k2, x2, H(x2, z2) - 0.08, z2, R() * 6.283, 0.8 + R() * 0.6, 0.8 + R() * 0.5,
              k2 === 'azalea' ? FLOWER_PAL.azalea[Math.floor(R() * 6)] : col(R, 0.12));
          }
        }
      }

      /* ---------- hillside forest ---------- */
      const hs = 7.2 / Math.sqrt(density);
      for (let zz = z0 - R() * hs; zz > z1; zz -= hs * (0.75 + R() * 0.5)) {
        for (let s = 9 + R() * hs; s < 135; s += hs * (0.7 + R() * 0.6) * (s > 60 ? 1.25 : 1)) {
          const reach = reachAt(zz, side);
          const forest = fbm(zz * 0.012 + 40, s * 0.025 + sideSeed, 3);
          const edge = Math.min(1, (s - 9) / 14);
          if (R() > (forest * 1.5 - 0.15) * (0.35 + 0.65 * edge)) continue;
          if (clearance(zz, s - 4, side)) continue;
          const zj = zz + (R() - 0.5) * hs * 0.5;
          const x = world(zj, s, side);
          const y = groundMin(x, zj, 0.8) - 0.1;
          if (y < 0.1) continue;
          let e = pick(HILL[reach], R());
          if (y > 40 && R() < 0.5) e = ['pine', 1, 1]; // ridge pines
          const sc = (0.9 + R() * 0.45) * (s > 60 ? 1.15 : 1);
          const c = col(R, 0.1);
          // bamboo groves near the river keep their real culms instead of far clusters
          const zone = e[0] === 'bamboo' && s < 40 ? 0 : 1;
          trees.push(x, y, zj, R() * 6.283, sc, sc * (0.9 + R() * 0.2), c[0], c[1], c[2], speciesIndex[e[0]], e[1], zone);
        }
      }

      /* ---------- shrubs and ferns at the forest edge / under trees ---------- */
      const nSh = Math.round(7 * density);
      for (let i = 0; i < nSh; i++) {
        const zz = z0 - R() * CH, s = 3 + Math.pow(R(), 0.8) * 20;
        if (clearance(zz, s, side)) continue;
        const x = world(zz, s, side);
        const reach = reachAt(zz, side);
        const az = (reach === 'sakura' || reach === 'maple' || reach === 'mixed') && R() < 0.45;
        add(az ? 'azalea' : 'shrub', x, H(x, zz) - 0.08, zz, R() * 6.283, 0.8 + R() * 0.7, 0.7 + R() * 0.6, az ? FLOWER_PAL.azalea[Math.floor(R() * 6)] : col(R, 0.12));
      }
      const nF = Math.round(16 * density);
      for (let i = 0; i < nF; i++) {
        const zz = z0 - R() * CH, s = 5 + R() * 20;
        if (fbm(zz * 0.05, s * 0.08 + sideSeed, 2) < 0.45) continue;
        if (clearance(zz, s, side) > 1) continue;
        const x = world(zz, s, side);
        add('fern', x, H(x, zz) - 0.04, zz, R() * 6.283, 0.7 + R() * 0.6, 0.7 + R() * 0.5, col(R, 0.1));
      }

      /* ---------- reeds, cattails, rushes on the waterline ---------- */
      const reedStep = 0.75 / Math.sqrt(density);
      for (let zz = z0 - R() * reedStep; zz > z1; zz -= reedStep * (0.6 + R() * 0.8)) {
        const bed = fbm(zz * 0.022 + 7, sideSeed * 2, 3);
        if (bed < 0.5) continue;
        const thick = Math.min(1, (bed - 0.5) * 4);
        const rows = 1 + Math.floor(thick * 2.5);
        for (let k = 0; k < rows; k++) {
          if (R() > 0.4 + thick * 0.6) continue;
          const s = -1.2 + R() * 2.2;
          if (clearance(zz, s, side)) continue;
          const zj = zz + (R() - 0.5) * reedStep;
          const x = world(zj, s, side);
          const y = H(x, zj);
          const cat = vnoise(zz * 0.05, side * 5) > 0.58;
          add(cat ? 'cattail' : 'reed', x, Math.max(y, -1.1), zj, R() * 6.283, 0.8 + R() * 0.5, 0.75 + R() * 0.45 + (y < 0 ? -y * 0.5 : 0), col(R, 0.1));
        }
      }

      /* ---------- lily pads in calm shallows ---------- */
      for (let zz = z0 - R() * 2.5; zz > z1; zz -= 1.8 + R() * 2.2) {
        const calm = fbm(zz * 0.018 + 91, sideSeed * 3, 3);
        if (calm < 0.56) continue;
        const s = -2.4 + R() * 2.1;
        if (clearance(zz, s, side)) continue;
        const x = world(zz, s, side);
        const sc = 0.75 + R() * 0.45;
        add('pads', x, 0, zz, R() * 6.283, sc, 1, [0.7 + R() * 0.2, 0.75 + R() * 0.2, 0.6 + R() * 0.2]);
        if (R() < 0.45) {
          const n = 1 + Math.floor(R() * 2);
          for (let k = 0; k < n; k++) {
            const a = R() * 6.283, r = R() * 0.7 * sc;
            const lx = x + Math.cos(a) * r, lz = zz + Math.sin(a) * r;
            if (riverGeo.shoreDistance(lx, lz) > -0.3) continue;
            add('lily', lx, 0, lz, R() * 6.283, 1.2 + R() * 0.5, 1.2, FLOWER_PAL.lily[Math.floor(R() * 5)]);
          }
        }
      }

      /* ---------- meadow grass on the terrace ---------- */
      const gs = 0.62 / Math.sqrt(density);
      for (let zz = z0 - R() * gs; zz > z1; zz -= gs * (0.7 + R() * 0.6)) {
        for (let s = 0.2 + R() * gs; s < 17; s += gs * (0.7 + R() * 0.6) * (s > 7 ? 1.4 + (s - 7) * 0.08 : 1)) {
          const meadow = fbm(zz * 0.04 + 13, s * 0.09 + sideSeed, 3);
          const p = 0.35 + meadow * 0.9 - (s > 10 ? 0.25 : 0);
          if (R() > p) continue;
          const c = clearance(zz, s, side);
          const zj = zz + (R() - 0.5) * gs * 0.8, sj = s + (R() - 0.5) * gs * 0.6;
          const x = world(zj, sj, side);
          const y = H(x, zj);
          if (y < 0.03) continue;
          const tall = meadow > 0.55 && R() < (meadow - 0.45) * 1.6 && c !== 2;
          const g = 0.85 + R() * 0.3;
          const dry = R() < 0.2 ? 1 : 0;
          // landing clearing: only short lawn (< 15 cm)
          const gh = c === 2 ? 0.2 + R() * 0.06 : (0.7 + R() * 0.6) * (0.75 + meadow * 0.5);
          add(tall ? 'tallgrass' : 'grass', x, y - 0.04, zj, R() * 6.283, 0.8 + R() * 0.5, gh,
            [g * (dry ? 1.25 : 0.95), g * (dry ? 1.08 : 1.02), g * (dry ? 0.7 : 0.9)]);
        }
      }

      /* ---------- wildflower drifts ---------- */
      const cellZ = 13;
      const c0 = Math.floor(-z0 / cellZ), c1 = Math.floor(-z1 / cellZ);
      for (let cz = c0; cz <= c1; cz++) {
        for (let band = 0; band < 3; band++) {
          const h = hash21(cz * 3 + band, side > 0 ? 7 : 3);
          if (h > (band === 0 ? 0.62 : 0.6) * Math.min(1.2, density + 0.2)) continue;
          const dz = -(cz + 0.2 + hash21(cz, band + 11) * 0.6) * cellZ;
          if (dz > z0 || dz <= z1) continue; // drift centre belongs to this chunk
          const reach = reachAt(dz, side);
          const type = band === 0 ? 'iris' : MEADOW[pickW(REACH_FLOWERS[reach], hash21(cz, band * 17 + (side > 0 ? 1 : 2)))];
          const pal = FLOWER_PAL[type];
          // two or three colours per drift
          const ca = Math.floor(hash21(cz, band + 31) * pal.length), cb = (ca + 1 + Math.floor(hash21(cz, band + 41) * (pal.length - 1))) % pal.length;
          const cc = (cb + 1) % pal.length;
          const sMid = band === 0 ? 0.55 : band === 1 ? 1.5 + hash21(cz, 5) * 4 : 5 + hash21(cz, 6) * 6;
          const rz = band === 0 ? 3 + hash21(cz, 7) * 5 : 3 + hash21(cz, 8) * 4.5;
          const rs = band === 0 ? 0.7 : 1.2 + hash21(cz, 9) * 1.8;
          const n = Math.round((band === 0 ? 15 : 14 + 22 * hash21(cz, 10)) * density * (type === 'cosmos' ? 0.7 : 1));
          for (let k = 0; k < n; k++) {
            const a = R() * 6.283, rr = Math.sqrt(R());
            const zz = dz + Math.cos(a) * rz * rr, s = sMid + Math.sin(a) * rs * rr;
            if (s < (type === 'iris' ? 0.05 : 0.4)) continue;
            const cl = clearance(zz, s, side);
            if (cl === 2 || (cl === 1 && (type === 'iris' || type === 'cosmos'))) continue;
            const x = world(zz, s, side);
            const y = H(x, zz);
            if (y < 0.03) continue;
            const rc = R();
            const cpick = rc < 0.55 ? pal[ca] : rc < 0.88 ? pal[cb] : pal[cc];
            const v = 0.92 + R() * 0.16;
            add(type, x, y - 0.03, zz, R() * 6.283, 0.85 + R() * 0.35, 0.85 + R() * 0.3, [cpick[0] * v, cpick[1] * v, cpick[2] * v]);
          }
        }
      }
    }
    return { ci, lists, trees };
  }

  return { build, reachAt, clearance };
}
