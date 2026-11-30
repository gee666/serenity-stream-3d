// Shore dressing: bank stones and boulders, flat stones in the shallows,
// pebble scatter (DETAIL layer), driftwood, exposed roots, dry-stone retaining
// walls, stone steps from the footpath down to the water, and stones and
// sunken branches on the river bed. Deterministic per world cell,
// streamed with the terrain chunks, drawn with a handful of InstancedMeshes.
import * as THREE from 'three';
import { hash21 } from '../../engine/noise.js';
import { makeRockGeometry, makePebbleGeometry, makeLogGeometry, makeBlockGeometry, makeRootGeometry, createRockMaterial, ROCK_EXTENT } from './rocks.js';
import { pathCenter, pathOn, wallOn } from './features.js';

const VARIANTS = 3;
const ROCK_DETAIL = [5, 2, 1]; // hi, mid, lo
const CAP_ROCK = [700, 2200, 3200];
const CAP_PEBBLE = 5000;
const CAP_LOG = 140;
const CAP_BLOCK = 2600;
const CAP_ROOT = 160;
/** Spacing of candidate step flights along a bank (m). */
const STEP_CELL = 120;
const STRIDE = 20; // [type, variant, big, m0..m15, tint]
const T_ROCK = 0, T_PEBBLE = 1, T_LOG = 2, T_BLOCK = 3, T_ROOT = 4;

export function createDressing(ctx, detailTex, chunkSys, tintUniform, blocked = null) {
  const { THREE: T3, riverGeo, scene, quality, LAYERS, coords } = ctx;
  void T3;
  const tint = tintUniform ?? { value: new THREE.Color(1, 1, 1) };
  const rockMat = createRockMaterial(ctx, detailTex, tint, 'rock');
  const woodMat = createRockMaterial(ctx, detailTex, tint, 'wood');
  const meshes = [];

  // rocks[lod][variant]
  const rockMeshes = ROCK_DETAIL.map((det, lod) => {
    const list = [];
    for (let v = 0; v < VARIANTS; v++) {
      const geo = makeRockGeometry(11 + v * 17, det);
      const m = new THREE.InstancedMesh(geo, rockMat, Math.round(CAP_ROCK[lod] / VARIANTS));
      m.name = `terrainRock_l${lod}_v${v}`;
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = lod < 2;
      m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      scene.add(m);
      list.push(m); meshes.push(m);
    }
    return list;
  });
  const pebbleMesh = new THREE.InstancedMesh(makePebbleGeometry(5), rockMat, CAP_PEBBLE);
  pebbleMesh.name = 'terrainPebbles';
  pebbleMesh.count = 0; pebbleMesh.frustumCulled = false; pebbleMesh.receiveShadow = true; pebbleMesh.castShadow = false;
  pebbleMesh.setColorAt(0, new THREE.Color(1, 1, 1));
  coords.setLayer(pebbleMesh, LAYERS.DETAIL);
  scene.add(pebbleMesh); meshes.push(pebbleMesh);
  const logMesh = new THREE.InstancedMesh(makeLogGeometry(3, 14, 18), woodMat, CAP_LOG);
  logMesh.name = 'terrainLogs';
  logMesh.count = 0; logMesh.frustumCulled = false; logMesh.castShadow = true; logMesh.receiveShadow = true;
  logMesh.setColorAt(0, new THREE.Color(1, 1, 1));
  scene.add(logMesh); meshes.push(logMesh);
  const mk = (name, geo, mat, cap, cast) => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.name = name; m.count = 0; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true;
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(m); meshes.push(m);
    return m;
  };
  const logLoMesh = mk('terrainLogsLo', makeLogGeometry(3, 7, 8), woodMat, CAP_LOG, false);
  const blockMesh = mk('terrainBlocks', makeBlockGeometry(7), rockMat, CAP_BLOCK, true);
  const rootMesh = mk('terrainRoots', makeRootGeometry(9), woodMat, CAP_ROOT, true);

  /* ---------------- placement ---------------- */
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), Pv = new THREE.Vector3(), Sv = new THREE.Vector3();
  const density = quality.density;

  function put(out, type, variant, big, x, y, z, rx, ry, rz, sx, sy, sz, tintV) {
    if (blocked && blocked(x, z)) return;
    E.set(rx, ry, rz, 'YXZ');
    Q.setFromEuler(E);
    M.compose(Pv.set(x, y, z), Q, Sv.set(sx, sy, sz));
    out.push(type, variant, big);
    for (let i = 0; i < 16; i++) out.push(M.elements[i]);
    out.push(tintV);
  }

  /** x at shore distance s on a side, at z. */
  const xAt = (z, side, s) => riverGeo.riverCenter(z) + side * (riverGeo.riverHalfWidth(z) + s);
  const H = (a, b, c) => hash21(a * 92821 + c, b);

  /** z of step flights inside (z0 - L, z0] on a side (deterministic per STEP_CELL cell, only where the path runs). */
  function stepFlights(z0, L, side, sk) {
    const list = [];
    for (let c = Math.floor(-z0 / STEP_CELL) - 1; c * STEP_CELL < -z0 + L; c++) {
      if (H(c, sk, 170) > 0.65) continue;
      const z = -(c * STEP_CELL + 10 + H(c, sk, 175) * (STEP_CELL - 20));
      if (z > z0 || z <= z0 - L) continue;
      if (pathOn(z, side) < 0.85) continue;
      list.push(z);
    }
    return list;
  }

  function placeChunk(k) {
    const out = [];
    const z0 = -k * chunkSys.CHUNK_LEN, L = chunkSys.CHUNK_LEN;
    for (const side of [-1, 1]) {
      const sk = side < 0 ? 101 : 211;
      // --- waterline boulders (clustered), 2.6 m cells ---
      for (let cz = Math.ceil(-z0 / 2.6); cz * 2.6 < -z0 + L; cz++) {
        const z = -cz * 2.6 - H(cz, sk, 1) * 2.6;
        const cl = hash21(Math.floor(cz / 5), sk + 7) * 0.6 + hash21(Math.floor(cz / 13), sk + 9) * 0.4;
        if (H(cz, sk, 2) > 0.18 + 0.55 * cl) continue;
        const h = H(cz, sk, 3);
        const r = 0.28 + 0.85 * h * h * (0.6 + cl * 0.6);
        const sx = r * (0.85 + H(cz, sk, 4) * 0.4), sz = r * (0.85 + H(cz, sk, 5) * 0.4), sy = r * (0.55 + H(cz, sk, 6) * 0.3);
        const foot = ROCK_EXTENT * Math.max(sx, sz);
        const s = Math.max(-0.6 + foot, -0.2 + H(cz, sk, 7) * 1.8);
        const x = xAt(z, side, s);
        const y = riverGeo.terrainHeight(x, z) - sy * (0.25 + H(cz, sk, 8) * 0.3);
        put(out, T_ROCK, Math.floor(H(cz, sk, 9) * VARIANTS), r > 0.55 ? 1 : 0, x, y, z,
          (H(cz, sk, 10) - 0.5) * 0.4, H(cz, sk, 11) * 6.283, (H(cz, sk, 12) - 0.5) * 0.4, sx, sy, sz, H(cz, sk, 13));
        // companions: small stones around a big one
        const nComp = r > 0.6 ? 2 + Math.floor(H(cz, sk, 14) * 3) : 0;
        for (let i = 0; i < nComp; i++) {
          const a = H(cz, sk, 20 + i) * 6.283, d = r * (1.1 + H(cz, sk, 30 + i) * 0.8);
          const zz = z + Math.sin(a) * d;
          const rr = 0.12 + H(cz, sk, 40 + i) * 0.22;
          const ss = Math.max(-0.6 + rr * ROCK_EXTENT * 1.2, s + Math.cos(a) * d);
          const xx = xAt(zz, side, ss);
          put(out, T_ROCK, i % VARIANTS, 0, xx, riverGeo.terrainHeight(xx, zz) - rr * 0.3, zz,
            H(cz, sk, 50 + i), H(cz, sk, 60 + i) * 6.283, 0, rr * 1.15, rr * 0.7, rr, H(cz, sk, 70 + i));
        }
      }
      // --- flat stones in the shallows, 3.1 m cells ---
      for (let cz = Math.ceil(-z0 / 3.1); cz * 3.1 < -z0 + L; cz++) {
        if (H(cz, sk, 80) > 0.33) continue;
        const z = -cz * 3.1 - H(cz, sk, 81) * 3.1;
        const r = 0.3 + H(cz, sk, 82) * 0.4;
        const sxz = r * ROCK_EXTENT * 1.25;
        const s = -0.6 + sxz + H(cz, sk, 83) * 0.35;
        const x = xAt(z, side, s);
        const ty = riverGeo.terrainHeight(x, z);
        const yTop = 0.03 + H(cz, sk, 84) * 0.09;
        const hh = Math.min(0.35, Math.max(0.08, (yTop - ty) * 0.65));
        put(out, T_ROCK, Math.floor(H(cz, sk, 85) * VARIANTS), 0, x, yTop - hh * 0.75, z,
          (H(cz, sk, 86) - 0.5) * 0.12, H(cz, sk, 87) * 6.283, (H(cz, sk, 88) - 0.5) * 0.12, r * 1.25, hh, r * 1.05, H(cz, sk, 89));
      }
      // --- terrace boulders (sparse), 7 m cells ---
      for (let cz = Math.ceil(-z0 / 7); cz * 7 < -z0 + L; cz++) {
        if (H(cz, sk, 90) > 0.3) continue;
        const z = -cz * 7 - H(cz, sk, 91) * 7;
        const r = 0.3 + H(cz, sk, 92) * H(cz, sk, 92) * 1.1;
        const s = 2.5 + H(cz, sk, 93) * 12;
        const x = xAt(z, side, s);
        put(out, T_ROCK, Math.floor(H(cz, sk, 94) * VARIANTS), r > 0.55 ? 1 : 0, x, riverGeo.terrainHeight(x, z) - r * 0.42, z,
          (H(cz, sk, 95) - 0.5) * 0.5, H(cz, sk, 96) * 6.283, (H(cz, sk, 97) - 0.5) * 0.5,
          r * 1.15, r * (0.5 + H(cz, sk, 98) * 0.3), r, H(cz, sk, 99));
      }
      // --- outcrops on the valley walls, 9 m cells ---
      for (let cz = Math.ceil(-z0 / 9); cz * 9 < -z0 + L; cz++) {
        if (H(cz, sk, 110) > 0.22) continue;
        const z = -cz * 9 - H(cz, sk, 111) * 9;
        const s = 16 + H(cz, sk, 112) * 30;
        const r = 1.0 + H(cz, sk, 113) * 2.2;
        const x = xAt(z, side, s);
        put(out, T_ROCK, Math.floor(H(cz, sk, 114) * VARIANTS), 1, x, riverGeo.terrainHeight(x, z) - r * 0.6, z,
          (H(cz, sk, 115) - 0.5) * 0.6, H(cz, sk, 116) * 6.283, (H(cz, sk, 117) - 0.5) * 0.6,
          r * 1.2, r * 0.75, r, H(cz, sk, 118));
      }
      // --- driftwood ---
      const nLog = H(k, sk, 120) < 0.45 ? 1 : 0;
      for (let i = 0; i < nLog; i++) {
        const z = z0 - H(k, sk, 121 + i) * L;
        const len = 1.6 + H(k, sk, 123 + i) * 2.6;
        const ang = (H(k, sk, 125 + i) - 0.5) * 1.1; // vs. the shore line
        const half = len * 0.5;
        const lat = Math.abs(Math.sin(ang)) * half + len * 0.06;
        const onTerrace = H(k, sk, 127 + i) < 0.3;
        const s = onTerrace ? 4 + H(k, sk, 129 + i) * 8 : Math.max(-0.6 + lat, -0.1 + H(k, sk, 131 + i) * 1.2);
        const x = xAt(z, side, s);
        if (blocked && blocked(x, z)) continue;
        // local X along the downstream tangent (m, -1): yaw = atan2(1, m)
        const yaw = Math.atan2(1, riverGeo.riverSlope(z)) + ang * side;
        const dx = Math.cos(yaw) * half, dz = -Math.sin(yaw) * half;
        const h1 = riverGeo.terrainHeight(x - dx, z - dz), h2 = riverGeo.terrainHeight(x + dx, z + dz), hc = riverGeo.terrainHeight(x, z);
        const y = Math.max((h1 + h2) * 0.5, hc) + len * 0.03;
        const pitch = Math.atan2(h2 - h1, len);
        // rotation: yaw around Y then roll around local X; pitch around Z
        E.set(H(k, sk, 133 + i) * 6.283, yaw, pitch, 'YZX');
        Q.setFromEuler(E);
        const thick = 0.85 + H(k, sk, 135 + i) * 0.5;
        M.compose(Pv.set(x, y, z), Q, Sv.set(len, len * thick, len * thick));
        out.push(T_LOG, 0, 0);
        for (let j = 0; j < 16; j++) out.push(M.elements[j]);
        out.push(H(k, sk, 137 + i));
      }
      // --- exposed roots where the bank is undercut, 6 m cells ---
      for (let cz = Math.ceil(-z0 / 6); cz * 6 < -z0 + L; cz++) {
        if (H(cz, sk, 150) > 0.16) continue;
        const z = -cz * 6 - H(cz, sk, 151) * 6;
        const s = 0.55 + H(cz, sk, 152) * 0.8;
        const x = xAt(z, side, s);
        const m = riverGeo.riverSlope(z);
        const sc = 0.7 + H(cz, sk, 153) * 0.6;
        put(out, T_ROOT, 0, 0, x, riverGeo.terrainHeight(x, z) - 0.03 * sc, z,
          0, Math.atan2(side * m, -side) + (H(cz, sk, 154) - 0.5) * 0.6, (H(cz, sk, 155) - 0.5) * 0.2, sc, sc, sc, H(cz, sk, 156));
      }
      // --- stone steps from the footpath down to the water ---
      const steps = stepFlights(z0, L, side, sk);
      for (const zs of steps) {
        const sTop = pathCenter(zs, side) - 0.45;
        const m = riverGeo.riverSlope(zs), yaw = Math.atan2(1, m);
        const n = Math.max(3, Math.ceil((sTop + 0.35) / 0.46));
        const zk = Math.round(zs * 10);
        for (let i = 0; i < n; i++) {
          const s = sTop - i * ((sTop + 0.35) / (n - 1));
          const x = xAt(zs, side, s);
          // the slab sits level at the height of its uphill edge, so the flight reads as steps
          const g = Math.max(riverGeo.terrainHeight(x, zs), riverGeo.terrainHeight(xAt(zs, side, s + 0.24), zs));
          const h = 0.18;
          put(out, T_BLOCK, 0, 1, x, Math.max(g, -0.12) + h * 0.2, zs,
            (H(i, zk, 171) - 0.5) * 0.04, yaw + (H(i, zk, 172) - 0.5) * 0.1, 0,
            1.05 + H(i, zk, 173) * 0.2, h, 0.56, 0.3 + H(i, zk, 174) * 0.4);
        }
      }
      // --- dry-stone walls along the bank top: courses of packed, irregular blocks ---
      for (let c = 0; c < 3; c++) {
        let zb = z0 - H(k, sk + c, 186) * 0.5;
        let bi = 0;
        while (zb > z0 - L) {
          const len = 0.5 + H(k * 97 + bi, sk + c, 181) * 0.55;
          const zc = zb - len * 0.5;
          zb -= len + 0.025;
          bi++;
          if (wallOn(zc, side) < 0.5) continue;
          let nearStep = false;
          for (const zs of steps) if (Math.abs(zc - zs) < 0.95) nearStep = true;
          if (nearStep) continue;
          const sW = 1.55 + 0.35 * Math.sin(zc * 0.05 + side);
          const gF = riverGeo.terrainHeight(xAt(zc, side, sW), zc);
          const gB = riverGeo.terrainHeight(xAt(zc, side, sW + 1.0), zc);
          const top = Math.max(gF + 0.62, gB + 0.1);
          const ch = (top - gF + 0.1) / 3; // three courses
          const h = ch * (0.8 + H(k * 97 + bi, sk + c, 180) * 0.45);
          const y = gF - 0.1 + ch * (c + 0.5) + (H(k * 97 + bi, sk + c, 188) - 0.5) * ch * 0.2;
          const m = riverGeo.riverSlope(zc), yaw = Math.atan2(1, m);
          const xx = xAt(zc, side, sW + 0.25 + c * 0.06); // battered: each course steps back a little
          put(out, T_BLOCK, 0, 0, xx, y, zc,
            (H(bi, sk + c, 182) - 0.5) * 0.06, yaw + (H(bi, sk + c, 183) - 0.5) * 0.08, (H(bi, sk + c, 184) - 0.5) * 0.06,
            len, h, 0.5 + H(bi, sk + c, 187) * 0.15, H(k * 97 + bi, sk + c, 185));
        }
      }
      // --- the river bed: sunken branches and stones well under the surface ---
      if (H(k, sk, 160) < 0.6) {
        const z = z0 - H(k, sk, 161) * L;
        const hw = riverGeo.riverHalfWidth(z);
        const x = xAt(z, side, -hw * (0.2 + H(k, sk, 162) * 0.45));
        const len = 1.4 + H(k, sk, 163) * 2.2;
        const yaw = Math.atan2(1, riverGeo.riverSlope(z)) + (H(k, sk, 164) - 0.5) * 1.4;
        const y = riverGeo.terrainHeight(x, z) + len * 0.02;
        if (y < -0.75 && !(blocked && blocked(x, z))) {
          E.set(H(k, sk, 165) * 6.283, yaw, (H(k, sk, 166) - 0.5) * 0.15, 'YZX');
          Q.setFromEuler(E);
          M.compose(Pv.set(x, y, z), Q, Sv.set(len, len * 1.2, len * 1.2));
          out.push(T_LOG, 1, 0);
          for (let j = 0; j < 16; j++) out.push(M.elements[j]);
          out.push(H(k, sk, 167) * 0.4);
        }
      }
      for (let i = 0; i < 4; i++) {
        const z = z0 - H(k * 31 + i, sk, 190) * L;
        const hw = riverGeo.riverHalfWidth(z);
        const r = 0.22 + H(k * 31 + i, sk, 191) * 0.4;
        const x = xAt(z, side, -1.2 - H(k * 31 + i, sk, 192) * hw * 0.55);
        const ty = riverGeo.terrainHeight(x, z);
        if (ty + r * 0.45 > -0.5) continue; // keep the tops well under the surface
        put(out, T_ROCK, i % VARIANTS, 0, x, ty - r * 0.2, z, (H(i, k, 193) - 0.5) * 0.4, H(i, k, 194) * 6.283, 0,
          r * 1.2, r * 0.6, r, H(i, k, 195) * 0.5);
      }
      // --- pebbles ---
      const nPeb = Math.round(170 * density);
      for (let i = 0; i < nPeb; i++) {
        const z = z0 - H(k * 977 + i, sk, 140) * L;
        const u = H(k * 977 + i, sk, 141);
        const r = 0.03 + Math.pow(H(k * 977 + i, sk, 142), 2) * 0.1;
        const s = Math.max(-0.6 + r * 1.5, -0.5 + u * u * 3.5);
        // patchy
        const patch = hash21(Math.floor(z / 3.3), sk + 3) * 0.7 + hash21(Math.floor(z / 1.1), sk + 5) * 0.3;
        if (patch < 0.35 && u > 0.25) continue;
        const x = xAt(z, side, s);
        put(out, T_PEBBLE, 0, 0, x, riverGeo.terrainHeight(x, z) - r * 0.15, z,
          (H(i, k, 143) - 0.5) * 0.5, H(i, k, 144) * 6.283, (H(i, k, 145) - 0.5) * 0.5,
          r * (0.9 + H(i, k, 146) * 0.5), r, r * (0.8 + H(i, k, 147) * 0.3), H(i, k, 148));
      }
    }
    return new Float32Array(out);
  }

  /* ---------------- streaming ---------------- */
  const placed = new Map(); // k -> Float32Array
  let dirty = true, lastKb = 1e9;
  const col = new THREE.Color();
  const counts = rockMeshes.map((l) => l.map(() => 0));
  let nPeb = 0, nLog = 0, nLogLo = 0, nBlock = 0, nRoot = 0;

  function write(mesh, i, data, o, t) {
    mesh.instanceMatrix.array.set(data.subarray(o + 3, o + 19), i * 16);
    // rock tints: warm/cool greys; logs: bleached to dark
    if (mesh === logMesh || mesh === logLoMesh || mesh === rootMesh) col.setRGB(0.75 + t * 0.5, 0.72 + t * 0.45, 0.7 + t * 0.4);
    else if (mesh === blockMesh) { const v = 0.6 + t * 0.6; col.setRGB(v * (t > 0.7 ? 1.06 : 1), v, v * (t < 0.3 ? 0.9 : 0.97)); }
    else col.setRGB(0.82 + t * 0.32, 0.8 + t * 0.3 + (t > 0.7 ? 0.04 : 0), 0.78 + t * 0.28 - (t < 0.3 ? 0.05 : 0));
    mesh.instanceColor.array[i * 3] = col.r; mesh.instanceColor.array[i * 3 + 1] = col.g; mesh.instanceColor.array[i * 3 + 2] = col.b;
  }

  function rebuild(bz) {
    for (const l of counts) l.fill(0);
    nPeb = 0; nLog = 0; nLogLo = 0; nBlock = 0; nRoot = 0;
    for (const [k, data] of placed) {
      const zA = -k * chunkSys.CHUNK_LEN, zB = zA - chunkSys.CHUNK_LEN;
      const dist = Math.max(0, bz - zA, zB - bz);
      const band = dist < 45 ? 0 : dist < 140 ? 1 : 2;
      for (let o = 0; o < data.length; o += STRIDE) {
        const type = data[o];
        if (type === T_PEBBLE) {
          if (band > 0 || nPeb >= CAP_PEBBLE) continue;
          write(pebbleMesh, nPeb++, data, o, data[o + 19]);
        } else if (type === T_LOG) {
          if (band === 0) { if (nLog < CAP_LOG) write(logMesh, nLog++, data, o, data[o + 19]); }
          else if (nLogLo < CAP_LOG) write(logLoMesh, nLogLo++, data, o, data[o + 19]);
        } else if (type === T_BLOCK) {
          if (band === 2 && data[o + 2] < 0.5 && data[o + 19] > 0.6) continue; // thin far walls a little
          if (nBlock < CAP_BLOCK) write(blockMesh, nBlock++, data, o, data[o + 19]);
        } else if (type === T_ROOT) {
          if (band < 2 && nRoot < CAP_ROOT) write(rootMesh, nRoot++, data, o, data[o + 19]);
        } else {
          const big = data[o + 2] > 0.5;
          if (!big && band === 2 && data[o + 19] > 0.5) continue; // thin out small far stones
          const lod = band === 0 ? (big ? 0 : 1) : band === 1 ? (big ? 1 : 2) : 2;
          const v = data[o + 1];
          const m = rockMeshes[lod][v];
          if (counts[lod][v] >= m.instanceMatrix.count) continue;
          write(m, counts[lod][v]++, data, o, data[o + 19]);
        }
      }
    }
    rockMeshes.forEach((l, lod) => l.forEach((m, v) => {
      m.count = counts[lod][v];
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }));
    pebbleMesh.count = nPeb; pebbleMesh.instanceMatrix.needsUpdate = true; pebbleMesh.instanceColor.needsUpdate = true;
    for (const [m, n] of [[logMesh, nLog], [logLoMesh, nLogLo], [blockMesh, nBlock], [rootMesh, nRoot]]) {
      m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    }
  }

  function update(bz, sync = false) {
    // follow the chunk set
    for (const k of placed.keys()) if (!chunkSys.chunks.has(k)) { placed.delete(k); dirty = true; }
    let budget = sync ? 1e9 : 1;
    const kb = Math.floor(-bz / chunkSys.CHUNK_LEN);
    // nearest first
    for (let d = 0; d < 80 && budget > 0; d++) {
      const k = kb + ((d & 1) ? -((d + 1) >> 1) : (d >> 1));
      if (chunkSys.chunks.has(k) && !placed.has(k)) { placed.set(k, placeChunk(k)); budget--; dirty = true; }
    }
    if (kb !== lastKb) { lastKb = kb; dirty = true; }
    if (dirty) { rebuild(bz); dirty = false; }
  }

  return {
    update,
    clear() { placed.clear(); dirty = true; },
    dispose() {
      for (const m of meshes) { scene.remove(m); m.geometry.dispose(); m.dispose(); }
      rockMat.dispose(); woodMat.dispose();
    },
  };
}
