// Lotus pickups: a pink sacred lotus with layered translucent petals and a golden seed head,
// standing over a big round pad with buds and a raised leaf. Bobs on the waves and slowly turns.
// Soft inner glow (stronger at dusk and night), a faint light shaft and rising motes on FX.
import * as THREE from 'three';
import { canvas, canvasTexture, rng, merge, lerp, place, tfbm } from './util.js';
import { patchMaterial } from './patch.js';
import { GLOW, SHAFT, MOTE } from './glow.js';

const CAP = 10;
const SCALE = 1.25;
const srgb = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
const P_BASE = srgb(1.0, 0.95, 0.9), P_MID = srgb(0.99, 0.70, 0.79), P_TIP = srgb(0.90, 0.33, 0.54);
const GOLD = srgb(1.0, 0.78, 0.22), SEED = srgb(0.72, 0.66, 0.24), STAMEN = srgb(1.0, 0.86, 0.38);
const STEM = srgb(0.30, 0.42, 0.16), SEPAL = srgb(0.52, 0.55, 0.30);

/** Geometry builder with position, normal, color, uv, aGlow. */
class Builder {
  constructor() { this.p = []; this.c = []; this.u = []; this.g = []; this.i = []; }
  v(x, y, z, col, u, w, glow) { this.p.push(x, y, z); this.c.push(col[0], col[1], col[2]); this.u.push(u, w); this.g.push(glow); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.g, 1));
    g.setIndex(this.i);
    g.computeVertexNormals();
    return g;
  }
}

const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/**
 * One petal. Base at radius r0 / height y0 around the axis; opens by `tilt` (rad from vertical).
 */
function petal(B, { len, wid, cup, tilt, yaw, r0, y0, glow, flare = 0.12, tipCol = P_TIP, rnd }) {
  const NU = 6, NV = 8;
  const ox = Math.cos(yaw), oz = Math.sin(yaw);
  const A = [Math.sin(tilt) * ox, Math.cos(tilt), Math.sin(tilt) * oz];
  const T = [-oz, 0, ox];
  // Inward normal: perpendicular to A in the plane of A and the outward direction.
  const N = [-Math.cos(tilt) * ox, Math.sin(tilt), -Math.cos(tilt) * oz];
  const bx = ox * r0, bz = oz * r0;
  const twist = (rnd() - 0.5) * 0.25;
  const base = B.p.length / 3;
  for (let j = 0; j <= NV; j++) {
    const v = j / NV;
    const w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.92)), 0.75) * (1 - 0.25 * v);
    const col = v < 0.45 ? mixc(P_BASE, P_MID, v / 0.45) : mixc(P_MID, tipCol, (v - 0.45) / 0.55);
    for (let i = 0; i <= NU; i++) {
      const u = (i / NU) * 2 - 1;
      const x = u * w;
      const along = v * len;
      const c = cup * w * u * u * (1 - 0.4 * v);
      const bend = flare * len * v * v; // tips curl outward
      const tw = twist * v * u * w;
      const px = bx + A[0] * along + T[0] * x + N[0] * (c - bend) + ox * tw;
      const py = y0 + A[1] * along + N[1] * (c - bend) + (v > 0.9 ? 0 : 0);
      const pz = bz + A[2] * along + T[2] * x + N[2] * (c - bend) + oz * tw;
      const edge = 1 - 0.1 * Math.abs(u);
      B.v(px, py, pz, [col[0] * edge, col[1] * edge, col[2] * edge], (u + 1) / 2, v, glow * (1 - 0.75 * v));
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = base + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
    B.tri(a, c, b); B.tri(b, c, d);
  }
}

function lathe(B, profile, seg, col, glow, ox = 0, oy = 0, oz = 0, tiltX = 0, tiltZ = 0) {
  const base = B.p.length / 3;
  const cx = Math.cos(tiltX), sx = Math.sin(tiltX), cz = Math.cos(tiltZ), sz = Math.sin(tiltZ);
  for (let j = 0; j < profile.length; j++) {
    const [r, y, cc] = profile[j];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      let x = Math.cos(a) * r, yy = y, z = Math.sin(a) * r;
      let y2 = yy * cx - z * sx; z = yy * sx + z * cx; yy = y2;
      const x2 = x * cz - yy * sz; yy = x * sz + yy * cz; x = x2;
      B.v(x + ox, yy + oy, z + oz, cc ?? col, i / seg, j / (profile.length - 1), typeof glow === 'function' ? glow(j) : glow);
    }
  }
  for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < seg; i++) {
    const a = base + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
    B.tri(a, b, c); B.tri(b, d, c);
  }
}

function spike(B, x0, y0, z0, x1, y1, z1, w, col, tip, glow) {
  const b = B.p.length / 3;
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094;
    B.v(x0 + Math.cos(a) * w, y0, z0 + Math.sin(a) * w, col, 0, 0, glow);
  }
  B.v(x1, y1, z1, tip, 0, 0, glow);
  B.tri(b, b + 3, b + 1); B.tri(b + 1, b + 3, b + 2); B.tri(b + 2, b + 3, b);
}

/** Flower + buds + stems (vertex coloured). */
function buildFlower() {
  const rnd = rng(77);
  const B = new Builder();
  const FY = 0.2; // flower base height over the water
  // Stem.
  lathe(B, [[0.014, -0.05], [0.013, FY * 0.5], [0.016, FY - 0.01]], 6, STEM, 0);
  // Calyx.
  lathe(B, [[0.016, FY - 0.02], [0.045, FY + 0.005], [0.05, FY + 0.02]], 10, SEPAL, 0);
  // Petal rings (outer to inner).
  const rings = [
    { n: 9, len: 0.2, wid: 0.072, tilt: 1.32, r0: 0.045, y: FY + 0.01, glow: 0.35, cup: 0.5, flare: 0.18 },
    { n: 9, len: 0.205, wid: 0.078, tilt: 1.0, r0: 0.04, y: FY + 0.018, glow: 0.6, cup: 0.6, flare: 0.14 },
    { n: 8, len: 0.19, wid: 0.075, tilt: 0.68, r0: 0.035, y: FY + 0.025, glow: 0.85, cup: 0.7, flare: 0.1 },
    { n: 7, len: 0.16, wid: 0.065, tilt: 0.36, r0: 0.03, y: FY + 0.03, glow: 1.0, cup: 0.75, flare: 0.05 },
  ];
  rings.forEach((r, k) => {
    for (let i = 0; i < r.n; i++) {
      const yaw = (i / r.n) * Math.PI * 2 + k * 0.45 + (rnd() - 0.5) * 0.2;
      petal(B, { len: r.len * (0.92 + rnd() * 0.16), wid: r.wid, cup: r.cup, tilt: r.tilt + (rnd() - 0.5) * 0.16, yaw, r0: r.r0, y0: r.y, glow: r.glow, flare: r.flare, rnd });
    }
  });
  // Golden receptacle with seeds.
  const RY = FY + 0.035;
  lathe(B, [[0.012, RY - 0.01], [0.03, RY + 0.02], [0.046, RY + 0.05], [0.044, RY + 0.056], [0.0, RY + 0.058]], 14, GOLD, 1.3);
  for (let k = 0; k < 10; k++) {
    const a = k * 2.399, r = k === 0 ? 0 : 0.012 + 0.022 * Math.sqrt(k / 10);
    lathe(B, [[0.0, RY + 0.055], [0.0055, RY + 0.057], [0.004, RY + 0.062], [0, RY + 0.063]], 5, SEED, 0.8, Math.cos(a) * r, 0, Math.sin(a) * r);
  }
  // Stamens.
  for (let k = 0; k < 44; k++) {
    const a = k * 2.399 + rnd() * 0.2, r0 = 0.04;
    const out = 0.03 + rnd() * 0.02;
    spike(B, Math.cos(a) * r0, RY + 0.01, Math.sin(a) * r0, Math.cos(a) * (r0 + out), RY + 0.045 + rnd() * 0.02, Math.sin(a) * (r0 + out), 0.002, STAMEN, srgb(1, 0.95, 0.7), 1.1);
  }
  // Buds on their own stems.
  // Stem of the raised leaf (the leaf itself is in the pad mesh).
  lathe(B, [[0.01, -0.05], [0.009, 0.15], [0.008, 0.22]], 5, STEM, 0, -0.32, 0, 0.27, 0, 0);
  const buds = [[0.25, -0.2, 0.36, 0.15], [-0.3, 0.12, 0.26, -0.22]];
  for (const [bx, bz, h, lean] of buds) {
    const tx = bx + Math.sin(lean) * 0.08;
    lathe(B, [[0.011, -0.05], [0.01, h * 0.5], [0.011, h - 0.01]], 5, STEM, 0, bx, 0, bz, 0, lean * 0.3);
    const prof = [[0.01, 0, SEPAL], [0.035, 0.03, P_MID], [0.045, 0.07, P_MID], [0.04, 0.11, P_MID], [0.025, 0.15, P_TIP], [0.002, 0.185, P_TIP]];
    lathe(B, prof, 10, P_MID, (j) => 0.5 - j * 0.07, tx, h - 0.01, bz, 0, lean * 0.6);
  }
  return B.build();
}

function padTexture() {
  const S = 512;
  const { c, g } = canvas(S);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x / S * 2 - 1, dy = y / S * 2 - 1;
    const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const vein = Math.pow(Math.abs(Math.cos(a * 11 + Math.sin(r * 8) * 0.15)), 60) * Math.min(1, r * 3);
    const n = tfbm(x / 32, y / 32, 16, 4, 3);
    let gr = 0.30 + 0.09 * (1 - r) + 0.08 * n, rr = 0.15 + 0.05 * n, bb = 0.07 + 0.03 * n;
    gr += vein * 0.1; rr += vein * 0.06; bb += vein * 0.04;
    if (r > 0.86) { const t = (r - 0.86) / 0.14; rr += t * 0.18; gr += t * 0.06; } // dry rim
    if (r < 0.05) { rr = 0.4; gr = 0.45; bb = 0.2; }
    const o = (y * S + x) * 4;
    img.data[o] = Math.min(255, rr * 255); img.data[o + 1] = Math.min(255, gr * 255); img.data[o + 2] = Math.min(255, bb * 255); img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return canvasTexture(c, { repeat: false });
}

/** Pads: one big, two small, and a raised cupped leaf. UVs map the round texture. */
function buildPads() {
  const parts = [];
  const pad = (R, x, z, y, cupK, rot, raise = 0, segs = 40) => {
    const g = new THREE.CircleGeometry(R, segs, 0, Math.PI * 2);
    const pos = g.attributes.position, uv = g.attributes.uv;
    const RINGS = 5;
    // CircleGeometry has no rings: rebuild as a polar grid.
    const p = [], u = [], idx = [];
    for (let j = 0; j <= RINGS; j++) {
      const rr = (j / RINGS) * R;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const t = rr / R;
        const wave = 0.012 * Math.sin(a * 7 + x * 9) * t * t * t * (R / 0.7);
        const yy = cupK * t * t * R + wave + raise * (1 - t * t) * 0;
        p.push(Math.cos(a) * rr, yy, Math.sin(a) * rr);
        u.push(0.5 + Math.cos(a) * t * 0.5, 0.5 + Math.sin(a) * t * 0.5);
      }
    }
    for (let j = 0; j < RINGS; j++) for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i, b = a + 1, c = a + segs + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    g.dispose(); void pos; void uv;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    place(geo, x, y, z, 0, rot, 0);
    return geo;
  };
  parts.push(pad(0.72, 0, 0, 0.012, 0.05, 0));
  parts.push(pad(0.36, 0.85, 0.42, 0.01, 0.06, 1.3, 0, 28));
  parts.push(pad(0.3, -0.62, -0.7, 0.01, 0.07, 2.1, 0, 24));
  // Raised leaf: a deep cup on a stem, held off the water like Nelumbo.
  const up = pad(0.27, 0, 0, 0, 0.55, 0.4, 0, 28);
  // Centre lands on the stem top (flower mesh scale 1.45, pad mesh scale 0.85 in xz).
  place(up, -0.54, 0.31, 0.46, 0.3, 0, -0.2);
  parts.push(up);
  return merge(parts, ['position', 'normal', 'uv']);
}

export function createLotuses(ctx, glow, api) {
  const { sim, water, coords, env, events, S } = ctx;
  const u = env.uniforms;
  const lotusUniforms = { uGlow: { value: 0.1 }, uLightDir: u.uLightDir, uLightColor: u.uLightColor, uPulse: { value: 0 } };
  const flowerMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, metalness: 0 });
  patchMaterial(flowerMat, {
    vPars: 'attribute float aGlow; varying float vGlow; varying vec2 vPUv;',
    vMain: 'vGlow = aGlow; vPUv = uv;',
    fPars: 'uniform float uGlow; uniform float uPulse; uniform vec3 uLightDir; uniform vec3 uLightColor; varying float vGlow; varying vec2 vPUv;',
    fColor: 'diffuseColor.rgb *= 1. - .12 * pow(abs(sin(vPUv.x * 31.4)), 6.) * step(.001, vPUv.y) * step(vGlow, 1.05);',
    fEmis: `
      vec3 lv = normalize((viewMatrix * vec4(uLightDir, 0.)).xyz);
      float through = clamp(-dot(normal, lv), 0., 1.);
      totalEmissiveRadiance += diffuseColor.rgb * uLightColor * through * .1 * step(.01, vGlow);
      totalEmissiveRadiance += diffuseColor.rgb * vGlow * (uGlow + uPulse);`,
  }, lotusUniforms, 'lotus');
  const padTex = padTexture();
  const padMat = new THREE.MeshStandardMaterial({ map: padTex, side: THREE.DoubleSide, roughness: 0.42, metalness: 0 });

  const flowerGeo = buildFlower();
  flowerGeo.scale(1.45, 1.45, 1.45);
  const padGeo = buildPads();
  padGeo.scale(0.85, 1, 0.85);
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, CAP);
  const pads = new THREE.InstancedMesh(padGeo, padMat, CAP);
  for (const m of [flowers, pads]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = true; m.receiveShadow = true;
    m.count = 0;
    ctx.scene.add(m);
  }
  flowers.name = 'riverObjects.lotusFlowers'; pads.name = 'riverObjects.lotusPads';

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(SCALE, SCALE, SCALE);
  const nrm = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), yAxis = new THREE.Vector3(0, 1, 0);
  const last = new Map(); // lotus -> {x,y,z,rot}
  const dying = []; // pads left behind after a pickup
  let pulse = 0;
  const gallery = ctx.params.roShow === 'lotus' ? [0, 1, 2].map((i) => ({ x: 0, d: 0, a: i * 2.1, taken: false })) : null;

  const off = events.on('catchAt', (e) => {
    if (e.kind !== 'lotus') return;
    // The sim already removed it from the list (or will this frame); find the closest known one.
    let best = null, bd = 1e9;
    for (const [l, s] of last) {
      const d = Math.hypot(l.x - e.x, l.d - e.d);
      if (d < bd) { bd = d; best = l; }
    }
    const s = best ? last.get(best) : { x: coords.wx(e.x), y: 0, z: coords.wz(e.d), rot: 0 };
    api.floaters?.burst(s.x, s.y + 0.2 * SCALE, s.z, 22);
    dying.push({ x: s.x, z: s.z, rot: s.rot, t: 0, flash: 1 });
    if (best) last.delete(best);
    pulse = 1;
  });

  function update(frame) {
    const t = water.time, dt = frame.wdt;
    const bz = coords.wz(sim.boat.d);
    const night = env.night, dusk = env.dusk;
    const lit = Math.max(night, dusk * 0.75);
    lotusUniforms.uGlow.value = 0.06 + 0.5 * lit + 0.15 * env.weather.fog;
    pulse = Math.max(0, pulse - frame.dt * 1.5);
    lotusUniforms.uPulse.value = 0;
    let n = 0;
    let list = sim.lotuses;
    if (gallery) {
      gallery.forEach((g, i) => { g.d = sim.boat.d + 75 + i * 45; g.x = sim.boat.x + (i % 2 ? -14 : 14); });
      list = gallery;
    }
    for (const l of list) {
      if (l.taken) continue;
      const x = coords.wx(l.x), z = coords.wz(l.d);
      const dist = Math.abs(z - bz);
      if (dist > ctx.quality.drawDistance || n >= CAP) continue;
      const y = water.heightAt(x, z);
      water.normalAt(x, z, nrm);
      nrm.lerp(up, 0.5).normalize();
      const rot = l.a + t * 0.12;
      q.setFromAxisAngle(yAxis, rot);
      q2.setFromUnitVectors(up, nrm);
      q.premultiply(q2);
      m4.compose(v.set(x, y, z), q, sc);
      flowers.setMatrixAt(n, m4);
      pads.setMatrixAt(n, m4);
      n++;
      let s = last.get(l);
      if (!s) { s = { x, y, z, rot }; last.set(l, s); }
      s.x = x; s.y = y; s.z = z; s.rot = rot;
      // Glow: halo in the cup, a faint shaft, rising motes.
      const fy = y + 0.28 * SCALE;
      const k = 0.3 + 0.7 * lit;
      glow.add(x, fy, z, 0.5, 0.5, 1.3 * k, 0.62 * k, 0.55 * k, 1, GLOW, 0, 0, 0.6);
      glow.add(x, fy, z, 1.9, 1.9, 0.2 * k, 0.08 * k, 0.11 * k, 1, GLOW, 0, 0, 0);
      if (dist < 160) {
        const sk = 0.015 + 0.05 * lit;
        glow.add(x, fy + 0.1, z, 0.4, 3.5 + 1.5 * lit, 1.0 * sk, 0.62 * sk, 0.72 * sk, 1, SHAFT, 0, l.a);
        for (let m = 0; m < 5; m++) {
          const ph = (t * 0.22 + m / 5 + l.a) % 1;
          const a = l.a * 3 + m * 1.3 + ph * 2;
          const r = 0.12 + ph * 0.35;
          const fade = Math.sin(ph * Math.PI) * k;
          glow.add(x + Math.cos(a) * r, fy + ph * 2.6, z + Math.sin(a) * r, 0.05, 0.05, 3.5 * fade, 2.4 * fade, 1.4 * fade, 1, MOTE);
        }
      }
    }
    for (const l of last.keys()) if (!list.includes(l)) last.delete(l);
    // Left-behind pads sink away; a short flash where the flower was.
    for (let i = dying.length - 1; i >= 0; i--) {
      const d = dying[i];
      d.t += dt;
      if (d.t > 3 || n >= CAP) { dying.splice(i, 1); continue; }
      const s = SCALE * (1 - 0.3 * d.t / 3);
      const y = water.heightAt(d.x, d.z) - d.t * 0.05;
      q.setFromAxisAngle(yAxis, d.rot);
      m4.compose(v.set(d.x, y, d.z), q, sc.set(s, s, s));
      sc.set(SCALE, SCALE, SCALE);
      pads.setMatrixAt(n, m4);
      m4.makeScale(0, 0, 0);
      flowers.setMatrixAt(n, m4);
      n++;
      const f = Math.max(0, 1 - d.t * 1.6);
      if (f > 0) glow.add(d.x, y + 0.4, d.z, 1.2 + d.t * 2.5, 1.2 + d.t * 2.5, 1.1 * f, 0.55 * f, 0.65 * f, 1, GLOW, 0, 0, 0.3);
    }
    flowers.count = pads.count = n;
    flowers.instanceMatrix.needsUpdate = pads.instanceMatrix.needsUpdate = true;
  }

  function reset() { last.clear(); dying.length = 0; }

  return {
    update, reset,
    dispose() { off(); flowerGeo.dispose(); padGeo.dispose(); flowerMat.dispose(); padMat.dispose(); padTex.dispose(); },
  };
}
