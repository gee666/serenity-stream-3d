// Flora: all vegetation of the river valley. Trees (willow, Japanese maple, sakura,
// black and red pine, cedar, zelkova / oak, ginkgo, bamboo), azalea mounds and shrubs,
// ferns, hostas, moss cushions, fallen logs, reeds and cattails, meadow grass,
// wildflower drifts, lily pads, water lilies and lotus leaves.
//
// Everything is an InstancedMesh, streamed in CH-metre chunks along the river.
// Chunk contents are deterministic (hashes of chunk index and bank side) and are
// rebuilt on reset(). Trees use three LODs by camera distance: full mesh, reduced
// crown, and a baked 8-view impostor quad. Instances outside the camera's
// horizontal view wedge are not submitted at all (the reflection camera shares
// the wedge, shadow casters near the camera are always kept).
import * as THREE from 'three';
import { createAtlas } from './flora/atlas.js';
import { createFloraMaterial } from './flora/material.js';
import { createGrove } from './flora/grove.js';
import { buildTree } from './flora/treeGen.js';
import { SPECIES, buildBamboo, buildAzalea } from './flora/species.js';
import * as plants from './flora/plants.js';
import * as plants2 from './flora/plants2.js';
import { createScatter, CH } from './flora/scatter.js';
import { bakeImpostors, impostorGeometry, createImpostorMaterial } from './flora/impostor.js';

/** Tree variants: [species, variant]. Index = variant id stored in chunk tree lists. */
const TV = [['willow', 0], ['willow', 1], ['maple', 0], ['maple', 1], ['sakura', 0], ['sakura', 1], ['pine', 0], ['pine', 1],
  ['cedar', 0], ['broad', 0], ['broad', 1], ['ginkgo', 0], ['bamboo', 0]];
const TV_INDEX = new Map(TV.map(([s, v], i) => [s + v, i]));
const BAMBOO_ID = TV_INDEX.get('bamboo0');
const BEHIND = 60;
const SHRUB_LOD = 45;

export async function create(ctx) {
  const { scene, quality, env, LAYERS, riverGeo, river } = ctx;
  const atlas = createAtlas(quality);
  const shared = { tint: { value: new THREE.Color(1, 1, 1) }, hull: { value: new THREE.Vector4(0, 1e5, 0, 1e5) } };

  /* ---------------- materials ---------------- */
  const mk = (o) => createFloraMaterial(ctx, atlas, shared, o);
  const M = {
    tree: mk({ name: 'floraTree', wind: { k: [0.014, 0.16, 0.045], f: [0.55, 1.35, 6.5] },
      transmit: 1, roughness: 0.8, bump: 1.0, envMapIntensity: 0.45, night: [0.75, 0.5, 0.45] }),
    shrub: mk({ name: 'floraShrub', wind: { k: [0.05, 0.18, 0.04], f: [0.9, 1.9, 7.5] },
      transmit: 1, roughness: 0.75, envMapIntensity: 0.5, night: [0.7, 0.45, 0.45] }),
    grass: mk({ name: 'floraGrass', wind: { k: [0.42, 0.3, 0.05], f: [1.7, 2.6, 8.5] },
      fade: [24, 80], transmit: 0.75, roughness: 0.82, gustSheen: 0.22, envMapIntensity: 0.6, night: [0.42, 0.2, 0.25] }),
    reed: mk({ name: 'floraReed', wind: { k: [0.16, 0.4, 0.05], f: [1.2, 2.1, 7] },
      fade: [80, 175], transmit: 0.8, roughness: 0.7, gustSheen: 0.12, hull: 'instance', envMapIntensity: 0.55, night: [0.42, 0.2, 0.25] }),
    flower: mk({ name: 'floraFlower', wind: { k: [0.32, 0.5, 0.05], f: [1.5, 2.8, 8] },
      fade: [32, 92], transmit: 1.1, roughness: 0.55, envMapIntensity: 0.6, night: [0.5, 0.3, 0.3] }),
    ground: mk({ name: 'floraGround', wind: { k: [0.05, 0.2, 0.03], f: [1.0, 2.0, 6] },
      fade: [45, 80], transmit: 0.6, roughness: 0.85, bump: 0.6, envMapIntensity: 0.5, night: [0.6, 0.35, 0.4] }),
    log: mk({ name: 'floraLog', wind: { k: [0, 0, 0], f: [1, 1, 1] }, transmit: 0, roughness: 0.9, bump: 1.2, envMapIntensity: 0.4, night: [0.75, 0.5, 1] }),
    water: mk({ name: 'floraWater', wind: { k: [0, 0.3, 0.02], f: [1, 1.2, 3] },
      fade: [60, 150], transmit: 0.9, roughness: 0.5, envMapIntensity: 0.8, hull: 'vertex', night: [0.55, 0.2, 0.4] }),
  };

  /* ---------------- geometry ---------------- */
  const entries = new Map(); // key -> { key, geo, mat, layer, cast, cap, mesh, n, range, tris, r }
  function addEntry(key, geo, mat, layer, cast, range, cap, tris, r = 1) {
    const e = { key, geo, mat, layer, cast, range, cap, mesh: null, n: 0, tris, r };
    entries.set(key, e);
    return e;
  }
  const treeE = []; // [variant] -> [lod0 entry, lod1 entry]
  const [grove, low] = await Promise.all([createGrove(env, 'grove'), createGrove(env, 'understory')]);
  const understory = [[0,1.25,2.6,.5],[1,.79,1.6,.5],[2,.94,1.32,.66],[3,8.5,8,.76]].map(([tile,h,w,anchor]) =>
    addEntry('understory.' + tile, low.tree(tile,h,w,anchor,4), low, LAYERS.DEFAULT, tile !== 2, 120, 256, 72, w));
  const crownSegments = quality.level === 0 ? 6 : 12;
  const crowns = [[3,10,9],[3,13,10],[0,6,7],[0,8,9],[1,8,7],[1,10,8],[2,11,6],[2,15,8],[2,19,8],[0,14,14],[0,11,13],[0,13,9]].map(([tile,h,w], id) =>
    addEntry('grove.' + id, grove.tree(tile,h,w,tile === 1 ? .2 : .5,crownSegments), grove, LAYERS.DEFAULT, true, 1e9, 128, 4 * crownSegments ** 2, w));
  const bakeList = [];
  TV.forEach(([sp, v], id) => {
    const t = sp === 'bamboo' ? buildBamboo(4242) : buildTree(SPECIES[sp][v], 1000 + id * 131 + v * 17);
    const r = sp === 'bamboo' ? 4 : Math.max(3, t.crown.R.x + Math.abs(t.crown.c.x), t.crown.R.z + 1);
    treeE[id] = [
      addEntry(`t.${sp}.${v}.0`, t.geo0, M.tree, LAYERS.DEFAULT, true, 1e9, 48, t.tris0, r),
      addEntry(`t.${sp}.${v}.1`, t.geo1, M.tree, LAYERS.DEFAULT, false, 1e9, 128, t.tris1, r),
    ];
    bakeList.push({ geo: t.geo1 });
  });
  const bake = bakeImpostors(ctx, atlas, bakeList);
  const impMat = createImpostorMaterial(ctx, bake, shared);
  const impE = addEntry('impostor', impostorGeometry(), { mat: impMat, depth: null }, LAYERS.DEFAULT, false, 1e9, 2048, 2, 7);
  impE.imp = true;

  const shrub = buildTree(SPECIES.shrub[0], 555), azalea = buildAzalea(777);
  const sh0 = addEntry('shrub', shrub.geo0, M.shrub, LAYERS.DEFAULT, true, 220, 256, shrub.tris0, 1.5);
  const az0 = addEntry('azalea', azalea.geo0, M.shrub, LAYERS.DEFAULT, true, 220, 256, azalea.tris0, 1.2);
  sh0.lod = addEntry('shrub.1', shrub.geo1, M.shrub, LAYERS.DEFAULT, false, 220, 256, shrub.tris1, 1.5);
  az0.lod = addEntry('azalea.1', azalea.geo1, M.shrub, LAYERS.DEFAULT, false, 220, 256, azalea.tris1, 1.2);
  const reed = plants.reedClump(11), cat = plants.cattailClump(12);
  addEntry('reed', reed.geo, M.reed, LAYERS.DEFAULT, false, 180, 1024, reed.tris);
  addEntry('cattail', cat.geo, M.reed, LAYERS.DEFAULT, false, 180, 512, cat.tris);
  const g0 = plants.grassTuft(false), g1 = plants.grassTuft(true);
  addEntry('grass', g0.geo, M.grass, LAYERS.DETAIL, false, 80, 8192, g0.tris, 0.6);
  addEntry('tallgrass', g1.geo, M.grass, LAYERS.DETAIL, false, 80, 2048, g1.tris, 0.8);
  const fern = plants.fernClump(21), hosta = plants2.hosta(22), moss = plants2.mossCushion(23);
  addEntry('fern', fern.geo, M.ground, LAYERS.DETAIL, false, 95, 512, fern.tris);
  addEntry('hosta', hosta.geo, M.ground, LAYERS.DETAIL, false, 85, 256, hosta.tris);
  addEntry('moss', moss.geo, M.ground, LAYERS.DETAIL, false, 80, 512, moss.tris);
  const log = plants2.fallenLog(24);
  addEntry('log', log.geo, M.log, LAYERS.DEFAULT, true, 160, 64, log.tris, 3);
  for (const [k, fn, seed] of [['iris', plants.iris, 31], ['poppy', plants.poppy, 32], ['daisy', plants.daisy, 33],
    ['lavender', plants.lavender, 34], ['buttercup', plants.buttercup, 35], ['cosmos', plants.cosmos, 36]]) {
    const r = fn(seed);
    addEntry(k, r.geo, M.flower, LAYERS.DETAIL, false, 95, 512, r.tris);
  }
  const pads = plants.lilyPads(41), lily = plants.waterLily(42), lotus = plants2.lotusLeaves(43);
  addEntry('pads', pads.geo, M.water, LAYERS.DETAIL, false, 140, 512, pads.tris);
  addEntry('lily', lily.geo, M.water, LAYERS.DETAIL, false, 140, 256, lily.tris);
  addEntry('lotus', lotus.geo, M.water, LAYERS.DEFAULT, false, 160, 256, lotus.tris, 1.5);
  const BOB = ['pads', 'lily', 'lotus'].map((k) => entries.get(k));
  const FLOWER_KEYS = ['poppy', 'daisy', 'lavender', 'buttercup', 'cosmos', 'iris', 'azalea', 'lily'];

  function makeMesh(e, cap) {
    const m = new THREE.InstancedMesh(e.geo, e.mat.mat, cap);
    m.name = 'flora.' + e.key;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    if (e.imp) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      e.geo.setAttribute('aImp', a);
      e.impAttr = a;
    }
    m.count = 0;
    m.visible = false;
    m.frustumCulled = false;
    m.castShadow = e.cast;
    m.receiveShadow = !e.imp;
    if (e.mat.depth) m.customDepthMaterial = e.mat.depth;
    m.layers.set(e.layer);
    m.matrixAutoUpdate = false;
    scene.add(m);
    return m;
  }
  for (const e of entries.values()) e.mesh = makeMesh(e, e.cap);

  function grow(e) {
    const cap = Math.ceil(e.cap * 1.6);
    const old = e.mesh, oldImp = e.impAttr;
    const m = makeMesh(e, cap);
    m.instanceMatrix.array.set(old.instanceMatrix.array);
    m.instanceColor.array.set(old.instanceColor.array);
    if (oldImp) e.impAttr.array.set(oldImp.array);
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
    return i;
  }

  /* ---------------- view wedge culling ---------------- */
  const cull = { on: true, fx: 0, fz: -1, cosL: 0, sinL: 1 };
  const MARGIN = 0.26; // rad beyond the horizontal half fov
  function setupCull(cam) {
    cam.getWorldDirection(fwd);
    const h = Math.hypot(fwd.x, fwd.z);
    cull.on = h > 0.55 && cull.enabled;
    if (h > 1e-4) { cull.fx = fwd.x / h; cull.fz = fwd.z / h; }
    const hf = Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * cam.aspect);
    const L = Math.min(Math.PI * 0.95, hf + MARGIN);
    cull.cosL = Math.cos(L); cull.sinL = Math.sin(L);
  }
  /** Is a sphere (x, z, r) inside the horizontal view wedge of the camera? */
  function inView(x, z, r, keep) {
    if (!cull.on) return true;
    const dx = x - camPos.x, dz = z - camPos.z;
    if (dx * dx + dz * dz < keep * keep) return true;
    const p = dx * cull.fx + dz * cull.fz, q = Math.abs(dx * cull.fz - dz * cull.fx);
    return q * cull.cosL - p * cull.sinL <= r;
  }
  cull.enabled = ctx.params.floracull !== '0';

  /* ---------------- streaming ---------------- */
  // landmark footprints from the river-objects plan (optional, read-only)
  let landmarkClearance = null;
  try {
    const lp = await import('./objects/landmarkPlan.js');
    if (typeof lp.landmarkClearance === 'function') landmarkClearance = lp.landmarkClearance;
  } catch (err) { console.warn('[flora] landmarkPlan unavailable', err); }
  const scatter = createScatter(ctx, (sp, v) => TV_INDEX.get(sp + v), landmarkClearance);
  const chunks = new Map();
  let boatCi = null, version = -1, dirty = true;
  const lastFill = new THREE.Vector3(1e9, 0, 0), lastDir = new THREE.Vector2(0, 0), fwd = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const lo = quality.level <= 0;
  const L0D = lo ? 30 : quality.level === 1 ? 40 : 48, L1D = lo ? 85 : quality.level === 1 ? 105 : 125, HILL_L1 = lo ? 35 : 52;
  const ahead = quality.drawDistance;
  let statTimer = 0, pending = true, fillMs = 0, fills = 0;

  function stream(budget) {
    const a = boatCi - Math.ceil(BEHIND / CH), b = boatCi + Math.ceil(ahead / CH);
    for (const ci of chunks.keys()) if (ci < a || ci > b) { chunks.delete(ci); dirty = true; }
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
      const near = ch.ci * CH - boatD;
      for (const key in ch.lists) {
        const e = entries.get(key);
        if (!e || near > e.range || near + CH < -(e.layer === LAYERS.DETAIL ? 30 : BEHIND)) continue;
        const L = ch.lists[key];
        const keep = e.cast ? 18 : 3;
        for (let i = 0; i < L.length; i += 9) {
          const x = L[i], z = L[i + 2];
          if (!inView(x, z, e.r * L[i + 4], keep)) continue;
          const variation = L[i + 3];
          if (near < 90 && (key === 'iris' || key === 'reed' || key === 'shrub' || key === 'azalea' || key === 'tallgrass')) {
            const bush = key === 'azalea' || key === 'shrub';
            const patch = bush ? 0 : key === 'reed' || key === 'tallgrass' ? 2 : 1;
            if (variation < (bush ? 5 : patch === 2 ? 1.45 : 3.9)) {
              const scale = .87 + .32 * Math.sin(z * 7.5);
              const k = patch === 0 ? .94 : .46 + .15 * Math.cos(x);
              put(understory[patch], x, L[i + 1] - .04, z, variation, scale, scale * (.82 + .24 * Math.sin(x)), k, k, k);
              if (key !== 'iris' || variation < 2.6) continue;
            }
          }
          let t = e;
          if (e.lod) { const dx = x - cx, dz = z - cz; if (dx * dx + dz * dz > SHRUB_LOD * SHRUB_LOD) t = e.lod; }
          put(t, x, L[i + 1], z, L[i + 3], L[i + 4], L[i + 5], L[i + 6], L[i + 7], L[i + 8]);
        }
      }
      const t = ch.trees;
      for (let i = 0; i < t.length; i += 11) {
        const x = t[i], z = t[i + 2], id = t[i + 9], zone = t[i + 10];
        const pair = treeE[id];
        if (!inView(x, z, pair[0].r * t[i + 4] + 2, 22)) continue;
        const d = Math.hypot(x - cx, z - cz);
        const lod = zone === 0 ? (d < (id === BAMBOO_ID ? L0D * 0.85 : L0D) ? 0 : d < L1D ? 1 : 2) : (d < HILL_L1 ? 1 : 2);
        if (crowns[id] && d < 160) {
          const k = 0.79 + 0.26 * Math.sin(t[i + 3] * 4);
          const mixed = Math.sin(x + z);
          let crown = crowns[id];
          if (id === 6 && mixed > -.4) crown = crowns[9];
          if (id === 7 && mixed > -.2) crown = crowns[0];
          if ((id === 2 || id === 3 || id === 5 || id === 9 || id === 10) && mixed > .47) crown = understory[3];
          // The grove atlas already has green leaves. Tint deciduous crowns
          // toward the same autumn colours as their distant counterparts.
          const autumn = (TV[id][0] === 'maple' || TV[id][0] === 'ginkgo') && scatter.seasonAt(z) >= 2;
          put(crown, x, t[i + 1], z, t[i + 3], t[i + 4] * (.83 + .14 * Math.sin(z)), t[i + 5] * (1 + .13 * Math.sin(x)),
            autumn ? k * (1 + t[i + 6] * 1.5) : k, autumn ? k * (.23 + t[i + 7]) : k * 1.04, autumn ? k * .52 : k * 1.12);
        } else if (lod < 2) {
          put(pair[lod], x, t[i + 1], z, t[i + 3], t[i + 4], t[i + 5], t[i + 6], t[i + 7], t[i + 8]);
        } else {
          const cell = bake.cells[id];
          const k = put(impE, x, t[i + 1], z, t[i + 3], t[i + 4], t[i + 5], t[i + 6], t[i + 7], t[i + 8]);
          const ia = impE.impAttr.array, o = k * 4;
          ia[o] = cell.row; ia[o + 1] = cell.S; ia[o + 2] = cell.y0; ia[o + 3] = 0;
        }
      }
    }
    for (const e of entries.values()) {
      const m = e.mesh;
      m.count = e.n; m.visible = e.n > 0;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
      if (e.impAttr) e.impAttr.needsUpdate = true;
    }
    lastFill.copy(camPos);
    lastDir.set(cull.fx, cull.fz);
    dirty = false;
  }

  /** Floating leaves ride the waves near the camera. */
  function bobPads() {
    for (const e of BOB) {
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

  let debugGround = null;
  if (ctx.params.floraground) {
    const { createDebugGround } = await import('./flora/debugGround.js');
    debugGround = createDebugGround(ctx);
  }

  /* ---------------- debug view: ?floraview=side,s,h,dz,ts,th,fov ---------------- */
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
      const cam = frame.camera;
      camPos.copy(cam.position);
      setupCull(cam);
      const bz = ctx.boat.position.z;
      const ci = Math.floor(-bz / CH);
      const first = boatCi === null || chunks.size === 0;
      if (ci !== boatCi) { boatCi = ci; dirty = true; pending = true; }
      if (pending) stream(first ? 999 : 2);
      const turned = cull.on && (cull.fx * lastDir.x + cull.fz * lastDir.y) < Math.cos(MARGIN * 0.45);
      if (dirty || turned || camPos.distanceToSquared(lastFill) > 16) {
        const t0 = performance.now();
        fill(bz);
        fillMs += performance.now() - t0; fills++;
      }
      statTimer += frame.dtRaw;
      if (ctx.params.florastats && statTimer > 4) {
        statTimer = 0;
        const st = api.stats();
        console.info(`[flora] main ${st.calls} calls ${(st.tris / 1000).toFixed(0)}k tris, reflected ${st.reflCalls} calls ${(st.reflTris / 1000).toFixed(0)}k, shadow ${(st.castTris / 1000).toFixed(0)}k | `
          + Object.entries(st.per).map(([k, v]) => `${k}:${v[0]}/${(v[1] / 1000).toFixed(1)}k`).join(' ')
          + ` | frame ${frame.stats.fps.toFixed(0)}fps ${frame.stats.calls} calls ${(frame.stats.triangles / 1000).toFixed(0)}k | fills ${fills} in 4 s, ${(fillMs / Math.max(1, fills)).toFixed(2)} ms each`);
        fills = 0; fillMs = 0;
      }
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
    /** Season at world z: 0 spring, 1 summer, 2 autumn (continuous 0..3). */
    seasonAt(z) { return scatter.seasonAt(z); },
    /**
     * Visible flower positions (wildflowers, azaleas, water lilies) near a point, for
     * butterflies and bees. Fills `out` with {x, y, z, kind} objects (reused) and returns the count.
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
          p.x = a[o + 12]; p.y = a[o + 13] + (key === 'lily' ? 0.08 : key === 'azalea' ? 0.7 : 0.45); p.z = a[o + 14]; p.kind = key;
          n++;
        }
      }
      return n;
    },
    /** Debug: per-mesh instance counts and the triangles this module submits per pass. */
    stats() {
      let calls = 0, tris = 0, reflCalls = 0, reflTris = 0, castTris = 0;
      const per = {};
      for (const e of entries.values()) {
        if (!e.n) continue;
        const t = e.n * e.tris;
        calls++; tris += t; per[e.key] = [e.n, t];
        if (e.layer === LAYERS.DEFAULT) { reflCalls++; reflTris += t; }
        if (e.cast) castTris += t;
      }
      return { calls, tris, reflCalls, reflTris, castTris, per };
    },
    dispose() {
      for (const e of entries.values()) { scene.remove(e.mesh); e.mesh.dispose(); e.geo.dispose(); }
      for (const m of Object.values(M)) { m.mat.dispose(); m.depth.dispose(); }
      impMat.dispose(); bake.dispose(); grove.dispose(); low.dispose();
      atlas.dispose();
      debugGround?.dispose();
    },
  };
  return api;
}
