// Flora: all vegetation of the river valley. Trees (willow, maple, sakura, pine,
// broadleaf, bamboo), shrubs and azaleas, ferns, reeds and cattails, meadow
// grass, wildflower drifts, lily pads and water lilies.
//
// Everything is an InstancedMesh, streamed in CH-metre chunks along the river.
// Chunk contents are deterministic (hashes of chunk index and bank side) and are
// rebuilt on reset(). Trees switch between three LODs by camera distance.
import * as THREE from 'three';
import { createAtlas, T } from './flora/atlas.js';
import { createFloraMaterial } from './flora/material.js';
import { buildTree, buildFar } from './flora/treeGen.js';
import { SPECIES, buildBamboo } from './flora/species.js';
import * as plants from './flora/plants.js';
import { createScatter, CH } from './flora/scatter.js';

const SPECIES_ORDER = ['willow', 'maple', 'sakura', 'pine', 'broad', 'bamboo'];
const SPECIES_INDEX = Object.fromEntries(SPECIES_ORDER.map((s, i) => [s, i]));
/** Far-cluster colour per species / variant (multiplies the neutral canopy tile). */
const FAR_COL = [
  [[0.42, 0.62, 0.17], [0.4, 0.6, 0.16]],
  [[0.95, 0.1, 0.05], [1.05, 0.45, 0.08], [0.3, 0.52, 0.11]],
  [[1.1, 0.74, 0.82], [1.1, 0.7, 0.8]],
  [[1.25, 1.25, 1.15], [1.2, 1.25, 1.15]],
  [[0.24, 0.42, 0.1], [0.27, 0.45, 0.11]],
  [[0.36, 0.56, 0.14]],
];
const BEHIND = 60;
const SHRUB_LOD = 45;
const BAMBOO = 5;

export async function create(ctx) {
  const { scene, quality, env, LAYERS, riverGeo, river } = ctx;
  const atlas = createAtlas(quality);
  const shared = { tint: { value: new THREE.Color(1, 1, 1) }, hull: { value: new THREE.Vector4(0, 1e5, 0, 1e5) } };

  /* ---------------- materials ---------------- */
  const M = {
    tree: createFloraMaterial(ctx, atlas, shared, { name: 'floraTree', wind: { k: [0.014, 0.16, 0.045, 0.011], f: [0.55, 1.35, 6.5, 0.05] },
      transmit: 1, roughness: 0.8, bump: 0.8, envMapIntensity: 0.45 }),
    shrub: createFloraMaterial(ctx, atlas, shared, { name: 'floraShrub', wind: { k: [0.05, 0.18, 0.04, 0.03], f: [0.9, 1.9, 7.5, 0.12] },
      transmit: 1, roughness: 0.75, envMapIntensity: 0.5 }),
    grass: createFloraMaterial(ctx, atlas, shared, { name: 'floraGrass', wind: { k: [0.42, 0.3, 0.05, 0.045], f: [1.7, 2.6, 8.5, 0.32] },
      fade: [24, 80], transmit: 0.75, roughness: 0.82, gustSheen: 0.22 }),
    reed: createFloraMaterial(ctx, atlas, shared, { name: 'floraReed', wind: { k: [0.16, 0.4, 0.05, 0.035], f: [1.2, 2.1, 7, 0.25] },
      fade: [80, 175], transmit: 0.8, roughness: 0.6, gustSheen: 0.12, hull: 'instance' }),
    flower: createFloraMaterial(ctx, atlas, shared, { name: 'floraFlower', wind: { k: [0.32, 0.5, 0.05, 0.04], f: [1.5, 2.8, 8, 0.3] },
      fade: [32, 92], transmit: 1.1, roughness: 0.55 }),
    water: createFloraMaterial(ctx, atlas, shared, { name: 'floraWater', wind: { k: [0, 0, 0.02, 0.05], f: [1, 1, 3, 0.1] },
      fade: [60, 140], transmit: 0.9, roughness: 0.38, envMapIntensity: 1, hull: 'vertex' }),
  };

  /* ---------------- geometry ---------------- */
  const entries = new Map(); // key -> { key, geo, mat, layer, cast, cap, mesh, n, range, tris }
  function addEntry(key, geo, mat, layer, cast, range, cap, tris) {
    entries.set(key, { key, geo, mat, layer, cast, range, cap, mesh: null, n: 0, tris });
  }
  const treeKeys = []; // [sp][v][lod] -> key
  const farScale = [];
  SPECIES_ORDER.forEach((sp, si) => {
    treeKeys[si] = []; farScale[si] = [];
    const variants = sp === 'bamboo' ? [null] : SPECIES[sp];
    variants.forEach((spec, v) => {
      const t = sp === 'bamboo' ? buildBamboo(4242) : buildTree(spec, 1000 + si * 131 + v * 17);
      const k0 = `t.${sp}.${v}.0`, k1 = `t.${sp}.${v}.1`;
      addEntry(k0, t.geo0, M.tree, LAYERS.DEFAULT, true, 1e9, 64, t.tris0);
      addEntry(k1, t.geo1, M.tree, LAYERS.DEFAULT, false, 1e9, 128, t.tris1);
      treeKeys[si][v] = [k0, k1];
      if (sp === 'bamboo') farScale[si][v] = [0.5, 1.15];
      else {
        const R = t.crown.R;
        farScale[si][v] = [Math.max(0.5, (R.x + R.z) / 7.2), Math.max(0.55, (t.crown.c.y + R.y) / 9.6)];
      }
    });
  });
  const farRound = buildFar('round', T.CANOPY, 77), farCon = buildFar('conifer', T.PINE, 78);
  addEntry('far.round', farRound.geo, M.tree, LAYERS.DEFAULT, false, 1e9, 2048, farRound.tris);
  addEntry('far.conifer', farCon.geo, M.tree, LAYERS.DEFAULT, false, 1e9, 1024, farCon.tris);

  const shrub = buildTree(SPECIES.shrub[0], 555), azalea = buildTree(SPECIES.azalea[0], 777);
  addEntry('shrub', shrub.geo0, M.shrub, LAYERS.DEFAULT, true, 220, 256, shrub.tris0);
  addEntry('azalea', azalea.geo0, M.shrub, LAYERS.DEFAULT, true, 220, 256, azalea.tris0);
  addEntry('shrub.1', shrub.geo1, M.shrub, LAYERS.DEFAULT, false, 220, 256, shrub.tris1);
  addEntry('azalea.1', azalea.geo1, M.shrub, LAYERS.DEFAULT, false, 220, 256, azalea.tris1);
  entries.get('shrub').lod = entries.get('shrub.1'); entries.get('azalea').lod = entries.get('azalea.1');
  const P = (fn, seed) => fn(seed);
  const reed = P(plants.reedClump, 11), cat = P(plants.cattailClump, 12);
  addEntry('reed', reed.geo, M.reed, LAYERS.DEFAULT, false, 180, 1024, reed.tris);
  addEntry('cattail', cat.geo, M.reed, LAYERS.DEFAULT, false, 180, 512, cat.tris);
  const g0 = plants.grassTuft(false), g1 = plants.grassTuft(true);
  addEntry('grass', g0.geo, M.grass, LAYERS.DETAIL, false, 80, 8192, g0.tris);
  addEntry('tallgrass', g1.geo, M.grass, LAYERS.DETAIL, false, 80, 2048, g1.tris);
  const fern = plants.fernClump(21);
  addEntry('fern', fern.geo, M.flower, LAYERS.DETAIL, false, 95, 512, fern.tris);
  for (const [k, fn, seed] of [['iris', plants.iris, 31], ['poppy', plants.poppy, 32], ['daisy', plants.daisy, 33],
    ['lavender', plants.lavender, 34], ['buttercup', plants.buttercup, 35], ['cosmos', plants.cosmos, 36]]) {
    const r = fn(seed);
    addEntry(k, r.geo, M.flower, LAYERS.DETAIL, false, 95, 512, r.tris);
  }
  const pads = plants.lilyPads(41), lily = plants.waterLily(42);
  addEntry('pads', pads.geo, M.water, LAYERS.DETAIL, false, 140, 512, pads.tris);
  addEntry('lily', lily.geo, M.water, LAYERS.DETAIL, false, 140, 256, lily.tris);

  const padEntry = entries.get('pads'), lilyEntry = entries.get('lily');
  const FLOWER_KEYS = ['poppy', 'daisy', 'lavender', 'buttercup', 'cosmos', 'iris', 'azalea', 'lily'];

  function makeMesh(e, cap) {
    const m = new THREE.InstancedMesh(e.geo, e.mat.mat, cap);
    m.name = 'flora.' + e.key;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.visible = false;
    m.frustumCulled = false;
    m.castShadow = e.cast;
    m.receiveShadow = true;
    m.customDepthMaterial = e.mat.depth;
    m.layers.set(e.layer);
    m.matrixAutoUpdate = false;
    scene.add(m);
    return m;
  }
  for (const e of entries.values()) e.mesh = makeMesh(e, e.cap);

  function grow(e) {
    const cap = Math.ceil(e.cap * 1.6);
    const old = e.mesh, m = makeMesh(e, cap);
    m.instanceMatrix.array.set(old.instanceMatrix.array);
    m.instanceColor.array.set(old.instanceColor.array);
    scene.remove(old); old.dispose();
    e.mesh = m; e.cap = cap;
  }

  function put(e, x, y, z, yaw, sxz, sy, r, g, b) {
    if (e.n >= e.cap) grow(e);
    const i = e.n++;
    const a = e.mesh.instanceMatrix.array, o = i * 16;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    a[o] = c * sxz; a[o + 1] = 0; a[o + 2] = -s * sxz; a[o + 3] = 0;
    a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0;
    a[o + 8] = s * sxz; a[o + 9] = 0; a[o + 10] = c * sxz; a[o + 11] = 0;
    a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
    const ca = e.mesh.instanceColor.array, oc = i * 3;
    ca[oc] = r; ca[oc + 1] = g; ca[oc + 2] = b;
  }

  /* ---------------- streaming ---------------- */
  const scatter = createScatter(ctx, SPECIES_INDEX);
  const chunks = new Map(); // ci -> chunk
  let boatCi = null, version = -1, dirty = true, lastFill = new THREE.Vector3(1e9, 0, 0);
  const camPos = new THREE.Vector3();
  const L0D = 72, L1D = 250, HILL_L1 = 55;
  const ahead = quality.drawDistance;
  let padTimer = 0;

  let pending = true; // chunks missing from the wanted range

  function stream(budget) {
    const a = boatCi - Math.ceil(BEHIND / CH), b = boatCi + Math.ceil(ahead / CH);
    for (const ci of chunks.keys()) if (ci < a || ci > b) { chunks.delete(ci); dirty = true; }
    // build nearest missing chunks first (downstream before upstream)
    pending = false;
    for (let k = 0; k <= b - a; k++) {
      for (let sgn = 1; sgn >= -1; sgn -= 2) {
        const ci = boatCi + sgn * k;
        if (ci < a || ci > b || chunks.has(ci)) continue;
        if (budget <= 0) { pending = true; return; }
        chunks.set(ci, scatter.build(ci));
        budget--; dirty = true;
      }
    }
  }

  function fill(boatZ) {
    for (const e of entries.values()) e.n = 0;
    const cx = camPos.x, cz = camPos.z;
    const boatD = -boatZ;
    for (const ch of chunks.values()) {
      const near = ch.ci * CH - boatD; // metres downstream from the boat to the chunk's upstream edge
      for (const key in ch.lists) {
        const e = entries.get(key);
        if (!e || near > e.range || near + CH < -(e.layer === LAYERS.DETAIL ? 30 : BEHIND)) continue;
        const L = ch.lists[key];
        if (e.lod) {
          for (let i = 0; i < L.length; i += 9) {
            const far = Math.hypot(L[i] - cx, L[i + 2] - cz) > SHRUB_LOD;
            put(far ? e.lod : e, L[i], L[i + 1], L[i + 2], L[i + 3], L[i + 4], L[i + 5], L[i + 6], L[i + 7], L[i + 8]);
          }
        } else for (let i = 0; i < L.length; i += 9) put(e, L[i], L[i + 1], L[i + 2], L[i + 3], L[i + 4], L[i + 5], L[i + 6], L[i + 7], L[i + 8]);
      }
      const t = ch.trees;
      for (let i = 0; i < t.length; i += 12) {
        const x = t[i], z = t[i + 2], si = t[i + 9], v = t[i + 10], zone = t[i + 11];
        const d = Math.hypot(x - cx, z - cz);
        const lod = zone === 0 ? (d < (si === BAMBOO ? 42 : L0D) ? 0 : d < L1D ? 1 : 2) : (d < HILL_L1 ? 1 : 2);
        if (lod < 2) {
          put(entries.get(treeKeys[si][v][lod]), x, t[i + 1], z, t[i + 3], t[i + 4], t[i + 5], t[i + 6], t[i + 7], t[i + 8]);
        } else {
          const fs = farScale[si][v], fc = FAR_COL[si][v];
          const e = entries.get(si === SPECIES_INDEX.pine ? 'far.conifer' : 'far.round');
          put(e, x, t[i + 1], z, t[i + 3], t[i + 4] * fs[0], t[i + 5] * fs[1], fc[0] * t[i + 6], fc[1] * t[i + 7], fc[2] * t[i + 8]);
        }
      }
    }
    for (const e of entries.values()) {
      const m = e.mesh;
      m.count = e.n; m.visible = e.n > 0;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
    lastFill.copy(camPos);
    dirty = false;
  }

  /** Lily pads and flowers ride the waves near the camera. */
  function bobPads() {
    for (let q = 0; q < 2; q++) {
      const e = q ? lilyEntry : padEntry;
      const a = e.mesh.instanceMatrix.array;
      let any = false;
      for (let i = 0; i < e.n; i++) {
        const o = i * 16, x = a[o + 12], z = a[o + 14];
        const dx = x - camPos.x, dz = z - camPos.z;
        if (dx * dx + dz * dz > 2200) continue;
        a[o + 13] = ctx.water.heightAt(x, z) + 0.004;
        any = true;
      }
      if (any) e.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function rebuildAll() {
    chunks.clear();
    dirty = true; pending = true;
    version = river.riverParams.version;
  }

  const tintCol = new THREE.Color();
  function updateTint() {
    const a = env.pal.folA, b = env.pal.folB;
    tintCol.setRGB((a.r + b.r) * 0.5, (a.g + b.g) * 0.5, (a.b + b.b) * 0.5);
    const l = 0.2126 * tintCol.r + 0.7152 * tintCol.g + 0.0722 * tintCol.b;
    if (l > 1e-4) tintCol.multiplyScalar(1 / l);
    const k = 0.16;
    const t = shared.tint.value;
    t.setRGB(1 + (Math.min(1.6, tintCol.r) - 1) * k, 1 + (Math.min(1.6, tintCol.g) - 1) * k, 1 + (Math.min(1.6, tintCol.b) - 1) * k);
  }

  /* ---------------- debug ground (only while the terrain module is a stub) ---------------- */
  let debugGround = null;
  if (ctx.params.floraground) {
    const { createDebugGround } = await import('./flora/debugGround.js');
    debugGround = createDebugGround(ctx);
  }

  /* ---------------- debug view: ?floraview=side,s,h,dz,ts,th,fov ----------------
   * camera on bank `side` (-1/1) at shore distance s, h metres above ground, looking
   * dz metres downstream at shore distance ts, th above ground. */
  if (ctx.params.floraview) {
    const [side, s, h, dz, ts, th, fov = 50] = String(ctx.params.floraview).split(',').map(Number);
    const rig = ctx.cameraRig, orig = rig.update.bind(rig);
    const at = (z, sd) => riverGeo.riverCenter(z) + side * (riverGeo.riverHalfWidth(z) + sd);
    rig.update = (...a) => {
      orig(...a);
      const cam = ctx.camera, z0 = ctx.boat.position.z, z1 = z0 - dz;
      const x0 = at(z0, s), x1 = at(z1, ts);
      cam.position.set(x0, Math.max(riverGeo.terrainHeight(x0, z0), 0) + h, z0);
      cam.up.set(0, 1, 0);
      cam.lookAt(x1, Math.max(riverGeo.terrainHeight(x1, z1), 0) + th, z1);
      cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    };
  }

  const api = {
    update(frame) {
      if (river.riverParams.version !== version) rebuildAll();
      camPos.copy(frame.camera.position);
      const bz = ctx.boat.position.z;
      const ci = Math.floor(-bz / CH);
      const first = boatCi === null || chunks.size === 0;
      if (ci !== boatCi) { boatCi = ci; dirty = true; pending = true; }
      if (pending) stream(first ? 999 : 2);
      if (dirty || camPos.distanceToSquared(lastFill) > 36) fill(bz);
      padTimer += frame.dtRaw;
      if (ctx.params.florastats && padTimer > 4) {
        padTimer = 0;
        const st = api.stats();
        console.info(`[flora] main ${st.calls} calls ${(st.tris / 1000).toFixed(0)}k tris, reflected ${st.reflCalls} calls ${(st.reflTris / 1000).toFixed(0)}k | `
          + Object.entries(st.per).map(([k, v]) => `${k}:${v[0]}/${(v[1] / 1000).toFixed(0)}k`).join(' ')
          + ` | frame ${frame.stats.fps.toFixed(0)}fps ${frame.stats.calls} calls ${(frame.stats.triangles / 1000).toFixed(0)}k`);
      }
      // boat capsule (half length 2.5 m) that floating pads and reeds yield to
      const bp = ctx.boat.position, bf = ctx.boat.forward;
      const fl = Math.hypot(bf.x, bf.z) || 1, fx = bf.x / fl * 2.5, fz = bf.z / fl * 2.5;
      shared.hull.value.set(bp.x + fx, bp.z + fz, bp.x - fx, bp.z - fz);
      bobPads();
      updateTint();
      debugGround?.update(frame);
    },
    reset() { rebuildAll(); boatCi = null; debugGround?.reset(); },
    /** Reach (place) type at a world position: 'willow'|'sakura'|'maple'|'bamboo'|'pine'|'mixed'. */
    reachAt(x, z) { return scatter.reachAt(z, riverGeo.bankSide(x, z)); },
    /**
     * Visible flower positions (wildflowers, azaleas, water lilies) near a point, for
     * butterflies and bees. Fills `out` with {x, y, z} objects (reused) and returns the count.
     */
    flowersNear(x, z, radius, out, max = 32) {
      let n = 0;
      const r2 = radius * radius;
      for (const key of FLOWER_KEYS) {
        const e = entries.get(key), a = e.mesh.instanceMatrix.array;
        for (let i = 0; i < e.n && n < max; i++) {
          const o = i * 16, dx = a[o + 12] - x, dz = a[o + 14] - z;
          if (dx * dx + dz * dz > r2) continue;
          const p = out[n] ??= { x: 0, y: 0, z: 0, kind: '' };
          p.x = a[o + 12]; p.y = a[o + 13] + (key === 'lily' ? 0.08 : key === 'azalea' ? 1.2 : 0.45); p.z = a[o + 14]; p.kind = key;
          n++;
        }
      }
      return n;
    },
    /** Debug: per-mesh instance counts and the triangles this module submits per pass. */
    stats() {
      let calls = 0, tris = 0, reflCalls = 0, reflTris = 0;
      const per = {};
      for (const e of entries.values()) {
        if (!e.n) continue;
        const t = e.n * e.tris;
        calls++; tris += t; per[e.key] = [e.n, t];
        if (e.layer === LAYERS.DEFAULT) { reflCalls++; reflTris += t; }
      }
      return { calls, tris, reflCalls, reflTris, per };
    },
    dispose() {
      for (const e of entries.values()) { scene.remove(e.mesh); e.mesh.dispose(); e.geo.dispose(); }
      for (const m of Object.values(M)) { m.mat.dispose(); m.depth.dispose(); }
      atlas.dispose();
      debugGround?.dispose();
    },
  };
  return api;
}
