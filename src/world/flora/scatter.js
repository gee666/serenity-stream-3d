// Deterministic placement of every plant in one river chunk.
// A chunk covers CH metres of world Z on both banks. Placement works in river
// coordinates (z, shore distance s, bank side) and is converted to world XZ with
// the same riverGeo functions the terrain uses, so plants sit on the ground.
//
// Plants come in stands: a group of one species with its own understorey
// (moss, ferns, hostas and logs under maples and cedars, azaleas under cherries,
// irises under willows), separated by open meadow. Seasons drift slowly along
// the river (spring blossom, summer green, autumn maples and ginkgo).
import { seasonAt as seasonForZ, SEASON_MUL, MAPLE_COL, GINKGO_COL, FLOWER_PAL, MEADOW, REACH_FLOWERS, FLOWER_SEASON, BANK, HILL, STAND, UNDER } from './palette.js';

export const CH = 24;
export const REACHES = ['willow', 'sakura', 'maple', 'bamboo', 'pine', 'mixed'];

function pickW(weights, r) {
  let tot = 0;
  for (const w of weights) tot += w;
  let x = r * tot;
  for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x <= 0) return i; }
  return weights.length - 1;
}
function pickSp(list, season, r) {
  let tot = 0;
  for (const e of list) tot += e[2] * (SEASON_MUL[e[0]]?.[season] ?? 1);
  let x = r * tot;
  for (const e of list) { x -= e[2] * (SEASON_MUL[e[0]]?.[season] ?? 1); if (x <= 0) return e; }
  return list[list.length - 1];
}

/**
 * Chunk output: lists[key] = number[] of [x, y, z, yaw, sxz, sy, r, g, b] per instance,
 * trees = number[] of [x, y, z, yaw, s, sy, r, g, b, variantId, zone] (zone 0 bank, 1 hill).
 */
export function createScatter(ctx, variantId, landmarkClearance = null) {
  const { riverGeo, noise, river, S } = ctx;
  const { hash21, vnoise, fbm, rng } = noise;
  const density = ctx.quality.density;
  // debug: ?florasp=pine:1 grows only that tree variant
  const force = ctx.params.florasp ? String(ctx.params.florasp).split(':') : null;

  // Sample the downstream biome in Endless, but place every plant in
  // local coordinates so bank heights and landmark clearance stay aligned.
  const reachOffset = () => ctx.sim.level ? 0 : river.riverParams.dOffset;
  const seasonAt = z => seasonForZ(z - reachOffset() * S);
  function reachIndex(z, side) {
    z -= reachOffset() * S;
    const q = -z / 320 + (vnoise(-z * 0.004 + 3.7, side * 3.1) - 0.5) * 0.9;
    return Math.floor(q);
  }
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
    // riverside landmarks (torii, shrines, huts, mill, jetties): nothing tall grows inside them
    if (c < 1 && landmarkClearance && landmarkClearance(z, s, side, lvl?.length ?? 0) >= 1) c = 1;
    return c;
  }

  const world = (z, s, side) => riverGeo.riverCenter(z) + side * (riverGeo.riverHalfWidth(z) + s);

  function build(ci) {
    const lists = {};
    const trees = [];
    // footpath and rice paddies (terrain module) stay free of every plant
    const terr = ctx.mods?.terrain;
    const blocked = typeof terr?.isClear === 'function' ? (x, z) => !!terr.isClear(x, z) : () => false;
    const add = (key, x, y, z, yaw, sxz, sy, c) => {
      if (blocked(x, z)) return;
      (lists[key] ??= []).push(x, y, z, yaw, sxz, sy, c[0], c[1], c[2]);
    };
    const z0 = -ci * CH, z1 = -(ci + 1) * CH;
    const H = riverGeo.terrainHeight;
    const groundMin = (x, z, r) => Math.min(H(x, z), H(x + r, z), H(x - r, z), H(x, z + r), H(x, z - r));
    const col = (r, v = 0.08) => [1 - v + r() * 2 * v, 1 - v + r() * 2 * v, 1 - v + r() * 2 * v];
    const mul = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
    const seasonPick = (R, z) => Math.floor(Math.max(0, seasonAt(z) + (R() - 0.5) * 0.12)) % 3;

    function treeColour(sp, R, z) {
      const se = seasonPick(R, z);
      if (sp === 'maple') { const p = MAPLE_COL[se]; return mul(p[Math.floor(R() * p.length)], col(R, 0.06)); }
      if (sp === 'ginkgo') { const p = GINKGO_COL[se]; return mul(p[Math.floor(R() * p.length)], col(R, 0.05)); }
      return col(R, 0.07);
    }
    function addTree(sp, v, x, y, z, yaw, sc, R, zone) {
      if (blocked(x, z)) return;
      if (force) { sp = force[0]; v = +(force[1] ?? 0); }
      const c = treeColour(sp, R, z);
      trees.push(x, y, z, yaw, sc, sc * (0.92 + R() * 0.16), c[0], c[1], c[2], variantId(sp, v), zone);
    }

    /** Understorey for a stand: a few groups of plants around (zc, sc). */
    function understorey(kind, zc, sc, rad, side, R) {
      const spec = UNDER[kind];
      if (!spec) return;
      for (const [key, n, rr] of spec) {
        const cnt = Math.round(n * (0.6 + R() * 0.8) * Math.min(1.2, density + 0.2));
        // each kind grows in one or two patches, not scattered evenly
        const pz = zc + (R() - 0.5) * rad * 1.4, ps = sc + (R() - 0.4) * rad;
        for (let k = 0; k < cnt; k++) {
          const a = R() * 6.283, r = Math.sqrt(R()) * rad * rr;
          const zz = pz + Math.cos(a) * r, s = ps + Math.sin(a) * r * 0.7;
          if (s < (key === 'iris' ? 0.05 : 0.6) || clearance(zz, s, side) > 1) continue;
          const x = world(zz, s, side), y = H(x, zz);
          if (y < 0.03) continue;
          placeSmall(key, x, y, zz, R);
        }
      }
    }
    function placeSmall(key, x, y, z, R) {
      if (key === 'log') return placeLog(x, z, R);
      const big = key === 'azalea' || key === 'shrub';
      const c = key === 'azalea' ? FLOWER_PAL.azalea[Math.floor(R() * FLOWER_PAL.azalea.length)]
        : key === 'iris' ? FLOWER_PAL.iris[Math.floor(R() * 3)] : col(R, key === 'moss' ? 0.14 : 0.1);
      const s = big ? 0.8 + R() * 0.6 : key === 'moss' ? 0.7 + R() * 0.9 : 0.75 + R() * 0.5;
      add(key, x, y - (key === 'moss' ? 0.02 : 0.05), z, R() * 6.283, s, big ? 0.8 + R() * 0.5 : key === 'moss' ? 0.6 + R() * 0.7 : 0.8 + R() * 0.4, c);
    }
    function placeLog(x, z, R) {
      const e = 0.6, gx = H(x + e, z) - H(x - e, z), gz = H(x, z + e) - H(x, z - e);
      if (Math.hypot(gx, gz) / (2 * e) > 0.35) return; // too steep for a log to rest
      // lie along the contour
      const dx = -gz, dz = gx, l = Math.hypot(dx, dz) || 1;
      const yaw = l > 1e-3 ? Math.atan2(-dz / l, dx / l) : R() * 6.283;
      const y = Math.min(H(x, z), H(x + dx / l * 2, z + dz / l * 2), H(x - dx / l * 2, z - dz / l * 2)) - 0.04;
      if (y < 0.05) return;
      add('log', x, y, z, yaw, 0.85 + R() * 0.3, 0.85 + R() * 0.3, col(R, 0.08));
    }

    for (const side of [-1, 1]) {
      const R = rng((ci * 2654435761 + reachOffset() + (side > 0 ? 97 : 13)) >>> 0);
      const sideSeed = side > 0 ? 71.3 : -13.9;

      /* ---------- bank stands ---------- */
      const standGap = 15 / Math.sqrt(density);
      for (let zz = z0 - R() * standGap; zz > z1; zz -= standGap * (0.7 + R() * 0.7)) {
        const reach = reachAt(zz, side);
        const season = seasonPick(R, zz);
        const [sp, variant] = pickSp(BANK[reach], season, R());
        const clump = fbm(zz * 0.013, sideSeed, 2);
        if (R() > 0.45 + clump * 0.75) continue;
        const st = STAND[sp];
        const n = st.n[0] + Math.floor(R() * (st.n[1] - st.n[0] + 1));
        const s0 = st.s[0] + R() * (st.s[1] - st.s[0]);
        const rad = st.r;
        let placed = 0;
        for (let k = 0; k < n; k++) {
          const z = zz + (k ? (R() - 0.5) * rad * 2 : 0), s = Math.max(st.s[0], s0 + (k ? (R() - 0.35) * rad : 0));
          if ((clearance(z, s - 4, side) || clearance(z, s, side))) continue;
          const x = world(z, s, side);
          const y = groundMin(x, z, 0.6) - 0.06;
          if (y < 0.05) continue;
          const v = st.mix ? (R() < 0.5 ? 0 : 1) : variant;
          const lean = sp === 'willow' || sp === 'pine' || sp === 'sakura';
          // leaning trees lean towards the water (local +x points at the river)
          const yaw = lean && s < 6 ? Math.atan2(0, -side) + (R() - 0.5) * 0.9 : R() * 6.283;
          addTree(sp, v, x, y, z, yaw, (0.85 + R() * 0.35) * (st.scale ?? 1), R, 0);
          placed++;
        }
        if (placed) understorey(sp, zz, s0, rad + 2, side, R);
      }

      /* ---------- bamboo groves ---------- */
      if (reachAt(z0 - CH / 2, side) === 'bamboo' || (reachAt(z0 - CH / 2, side) === 'mixed' && hash21(ci, side * 7) < 0.25)) {
        const grove = fbm(z0 * 0.02 + 5, sideSeed + 2, 2);
        if (grove > 0.38) {
          const zc = z0 - CH * (0.2 + R() * 0.6), sc = 4 + R() * 8;
          const m = Math.round((6 + R() * 7) * Math.min(1, density + 0.15));
          for (let k = 0; k < m; k++) {
            const z = zc + (R() - 0.5) * 16, s = sc + (R() - 0.3) * 12;
            if (s < 1.8 || (clearance(z, s - 4, side) || clearance(z, s, side))) continue;
            const x = world(z, s, side), y = groundMin(x, z, 0.6) - 0.06;
            if (y < 0.05) continue;
            addTree('bamboo', 0, x, y, z, R() * 6.283, 0.85 + R() * 0.35, R, 0);
          }
          understorey('bamboo', zc, sc, 8, side, R);
        }
      }

      /* ---------- hillside forest: species patches, cedar plantations, ridge pines ---------- */
      const hs = 7.2 / Math.sqrt(density);
      for (let zz = z0 - R() * hs; zz > z1; zz -= hs * (0.75 + R() * 0.5)) {
        for (let s = 9 + R() * hs; s < 135; s += hs * (0.7 + R() * 0.6) * (s > 60 ? 1.25 : 1)) {
          const reach = reachAt(zz, side);
          const forest = fbm(zz * 0.012 + 40, s * 0.025 + sideSeed, 3);
          const edge = Math.min(1, (s - 9) / 14);
          if (R() > (forest * 1.5 - 0.15) * (0.35 + 0.65 * edge)) continue;
          if (clearance(zz, s - 4, side) || clearance(zz, s, side)) continue;
          const zj = zz + (R() - 0.5) * hs * 0.5;
          const x = world(zj, s, side);
          const y = groundMin(x, zj, 0.8) - 0.1;
          if (y < 0.1) continue;
          // one species per 22 m patch so the hills read as stands, not confetti
          const cz = Math.floor(zj / 22), cs = Math.floor(s / 22);
          const hp = hash21(cz * 7 + cs, side * 13 + 5);
          const season = Math.floor(seasonAt(zj) + 3) % 3;
          let e = pickSp(HILL[reach], season, hp);
          if (fbm(zj * 0.006 + 9, s * 0.012 + sideSeed, 2) > 0.6) e = ['cedar', 0, 1]; // plantation
          if (y > 38 && R() < 0.55) e = ['pine', 1, 1];
          if (hash21(cz * 3 + cs * 5, side + 41) < 0.12) e = pickSp(HILL[reach], season, R()); // a few strays
          const sc = (0.9 + R() * 0.45) * (s > 60 ? 1.15 : 1) * (e[0] === 'cedar' ? 1.1 : 1);
          addTree(e[0], e[1], x, y, zj, R() * 6.283, sc, R, e[0] === 'bamboo' && s < 40 ? 0 : 1);
          if (s < 40 && R() < 0.12) understorey(e[0], zj, s, 4, side, R);
        }
      }

      /* ---------- scattered ferns and moss along shady banks ---------- */
      const nF = Math.round(10 * density);
      for (let i = 0; i < nF; i++) {
        const zz = z0 - R() * CH, s = 4 + R() * 20;
        if (fbm(zz * 0.05, s * 0.08 + sideSeed, 2) < 0.5) continue;
        if (clearance(zz, s, side) > 1) continue;
        const x = world(zz, s, side), y = H(x, zz);
        if (y < 0.05) continue;
        placeSmall(R() < 0.6 ? 'fern' : 'moss', x, y, zz, R);
      }
      // moss on the wet bank lip in shady reaches
      const reachMid = reachAt(z0 - CH / 2, side);
      if (reachMid === 'maple' || reachMid === 'pine' || reachMid === 'bamboo') {
        for (let i = 0; i < Math.round(6 * density); i++) {
          const zz = z0 - R() * CH, s = 0.3 + R() * 2.5;
          if (clearance(zz, s, side)) continue;
          const x = world(zz, s, side), y = H(x, zz);
          if (y < 0.04) continue;
          placeSmall('moss', x, y, zz, R);
        }
      }

      /* ---------- reeds, cattails, rushes on the waterline ---------- */
      const reedStep = 0.75 / Math.sqrt(density);
      for (let zz = z0 - R() * reedStep; zz > z1; zz -= reedStep * (0.6 + R() * 0.8)) {
        const bed = fbm(zz * 0.022 + 7, sideSeed * 2, 3);
        if (bed < 0.52) continue;
        const thick = Math.min(1, (bed - 0.52) * 4);
        const rows = 1 + Math.floor(thick * 2.5);
        for (let k = 0; k < rows; k++) {
          if (R() > 0.4 + thick * 0.6) continue;
          const s = -1.2 + R() * 2.2;
          if (clearance(zz, s, side)) continue;
          const zj = zz + (R() - 0.5) * reedStep;
          const x = world(zj, s, side);
          const y = H(x, zj);
          const cat = vnoise(zz * 0.05, side * 5) > 0.58;
          add(cat ? 'cattail' : 'reed', x, Math.max(y, -1.1), zj, R() * 6.283, 0.68 + R() * 0.68, 0.42 + R() * 0.72 + (y < 0 ? -y * 0.5 : 0), col(R, 0.1));
        }
      }

      /* ---------- lily pads and lotus in calm shallows ---------- */
      for (let zz = z0 - R() * 2.5; zz > z1; zz -= 1.8 + R() * 2.2) {
        const calm = fbm(zz * 0.018 + 91, sideSeed * 3, 3);
        if (calm < 0.56) continue;
        const lotusBed = vnoise(zz * 0.01 + 17, side * 3.3) > 0.55;
        const s = (lotusBed ? -3.2 : -2.4) + R() * 2.1;
        if (clearance(zz, s, side)) continue;
        const x = world(zz, s, side);
        const sc = 0.75 + R() * 0.45;
        if (lotusBed) { add('lotus', x, 0, zz, R() * 6.283, sc + 0.2, sc + 0.2, col(R, 0.08)); continue; }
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
        const autumn = Math.max(0, Math.min(1, (seasonAt(zz) - 1.6) * 2)) * (seasonAt(zz) < 2.9 ? 1 : 0);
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
          const dry = R() < 0.2 + autumn * 0.35 ? 1 : 0;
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
          if (dz > z0 || dz <= z1) continue;
          const reach = reachAt(dz, side);
          const se = Math.floor(seasonAt(dz) + 3) % 3;
          const w = REACH_FLOWERS[reach].map((v, i) => v * FLOWER_SEASON[se][i]);
          const type = band === 0 ? 'iris' : MEADOW[pickW(w, hash21(cz, band * 17 + (side > 0 ? 1 : 2)))];
          const pal = FLOWER_PAL[type];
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

  return { build, reachAt, clearance, seasonAt };
}
