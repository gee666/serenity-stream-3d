// Floating paper lanterns (toro nagashi) from sim.polish.lanterns, and the endless-mode
// best-distance marker: a straw rope with paper shide across the river between two bamboo
// poles, with a row of small floating lanterns under it.
import * as THREE from 'three';
import { box, paint, merge, rng, place } from './util.js';
import { patchMaterial } from './patch.js';
import { GLOW } from './glow.js';

const CAP = 16;
const srgb = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
const WOOD = srgb(0.30, 0.20, 0.13), PAPER = srgb(0.95, 0.88, 0.74), RED = srgb(0.70, 0.16, 0.12);
const BAMBOO = srgb(0.55, 0.52, 0.32), STRAW = srgb(0.72, 0.62, 0.40), SHIDE = srgb(0.96, 0.95, 0.92);

function lanternGeometry() {
  const parts = [];
  parts.push(paint(box(0.38, 0.05, 0.38, 0, 0.015, 0), ...WOOD, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(paint(box(0.022, 0.36, 0.022, sx * 0.155, 0.21, sz * 0.155), ...WOOD, 0));
  const paper = new THREE.BoxGeometry(0.3, 0.3, 0.3, 1, 4, 1);
  place(paper, 0, 0.2, 0);
  paint(paper, ...PAPER, 1);
  // Red band at the foot of the paper, the candle glow strongest low down.
  const p = paper.attributes.position, c = paper.attributes.color, g = paper.attributes.aGlow;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0.09) c.setXYZ(i, RED[0], RED[1], RED[2]);
    g.setX(i, y > 0.34 ? 0.55 : 1.15 - (y - 0.05) * 1.6);
  }
  parts.push(paper);
  for (const [w, d, x, z] of [[0.36, 0.02, 0, 0.17], [0.36, 0.02, 0, -0.17], [0.02, 0.36, 0.17, 0], [0.02, 0.36, -0.17, 0]]) {
    parts.push(paint(box(w, 0.02, d, x, 0.385, z), ...WOOD, 0));
  }
  return merge(parts, ['position', 'normal', 'color', 'aGlow']);
}

function markerGeometry(ctx, d) {
  const { river, riverGeo, coords } = ctx;
  const z = coords.wz(d);
  const cx = riverGeo.riverCenter(z), hw = riverGeo.riverHalfWidth(z);
  const tan = riverGeo.riverTangent(z, new THREE.Vector2());
  // Across-river axis (perpendicular to the flow).
  const ax = -tan.y, az = tan.x;
  const lx = cx - ax * (hw + 1.2), lz = z - az * (hw + 1.2);
  const rx = cx + ax * (hw + 1.2), rz = z + az * (hw + 1.2);
  const ly = riverGeo.terrainHeight(lx, lz), ry = riverGeo.terrainHeight(rx, rz);
  const parts = [];
  const sway = (g, v) => { g.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1)); return g; };
  const pole = (x, y, z0) => {
    const g = new THREE.CylinderGeometry(0.06, 0.075, 5.2, 8);
    place(g, x, y + 2.1, z0);
    parts.push(sway(paint(g, ...BAMBOO, 0), 0));
    for (let k = 0; k < 5; k++) {
      const n = new THREE.CylinderGeometry(0.075, 0.075, 0.04, 8);
      place(n, x, y + 0.3 + k * 0.95, z0);
      parts.push(sway(paint(n, BAMBOO[0] * 0.7, BAMBOO[1] * 0.7, BAMBOO[2] * 0.6, 0), 0));
    }
  };
  pole(lx, ly, lz); pole(rx, ry, rz);
  const topL = new THREE.Vector3(lx, ly + 4.5, lz), topR = new THREE.Vector3(rx, ry + 4.5, rz);
  const pts = [];
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = new THREE.Vector3().lerpVectors(topL, topR, t);
    p.y -= (1 - Math.pow(2 * t - 1, 2)) * 1.1; // sag
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const rope = new THREE.TubeGeometry(curve, 64, 0.035, 6, false);
  parts.push(sway(paint(rope, ...STRAW, 0), 0));
  // Paper shide: zigzag strips hanging from the rope.
  const span = topL.distanceTo(topR);
  const count = Math.floor(span / 1.3);
  const r = rng(Math.floor(d));
  for (let k = 1; k < count; k++) {
    const t = k / count;
    const p = curve.getPoint(t);
    const pos = [], idx = [];
    const w = 0.07, seg = 0.09;
    for (let s = 0; s <= 4; s++) {
      const off = (s % 2 ? 1 : -1) * 0.035;
      const y = p.y - 0.03 - s * seg;
      pos.push(p.x + ax * (off - w / 2), y, p.z + az * (off - w / 2), p.x + ax * (off + w / 2), y, p.z + az * (off + w / 2));
      if (s < 4) { const a = s * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    paint(g, ...SHIDE, 0.25);
    const sw = new Float32Array(10);
    for (let s = 0; s <= 4; s++) sw[s * 2] = sw[s * 2 + 1] = s / 4 * (0.8 + r() * 0.4);
    g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
    parts.push(g);
  }
  const geo = merge(parts, ['position', 'normal', 'color', 'aGlow', 'aSway']);
  // Floating lanterns along the line.
  const floats = [];
  const nf = 5;
  for (let i = 0; i < nf; i++) {
    const t = (i + 0.5) / nf * 1.5 - 0.75;
    floats.push({ x: cx + ax * hw * t, z: z + az * hw * t, seed: i * 1.7 + 0.3 });
  }
  return { geo, floats };
}

export function createLanterns(ctx, glow) {
  const { sim, water, coords, env } = ctx;
  const u = env.uniforms;
  const lu = { uLanternGlow: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });
  patchMaterial(mat, {
    vPars: 'attribute float aGlow; varying float vGlow;',
    vMain: 'vGlow = aGlow;',
    fPars: 'uniform float uLanternGlow; varying float vGlow;',
    fEmis: 'totalEmissiveRadiance += vec3(1., .52, .2) * vGlow * uLanternGlow * vColor.r * 1.1;',
  }, lu, 'lantern');
  const geo = lanternGeometry();
  const mesh = new THREE.InstancedMesh(geo, mat, CAP);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = true; mesh.receiveShadow = false;
  mesh.name = 'riverObjects.lanterns';
  mesh.count = 0;
  const col = new THREE.Color(1, 1, 1);
  mesh.setColorAt(0, col);
  ctx.scene.add(mesh);

  // Best-distance marker (rebuilt when the best changes).
  const mu = { uWind: u.uWind, uTime: u.uTime, uMarkGlow: { value: 0 } };
  const markMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  patchMaterial(markMat, {
    vPars: 'attribute float aSway; attribute float aGlow; varying float vGlow; uniform vec4 uWind; uniform float uTime;',
    vMain: `vGlow = aGlow;
      float swP = uTime * (2.2 + uWind.z * 3.) + position.x * 1.7 + position.z * 1.3;
      transformed.xz += uWind.xy * aSway * (.04 + .14 * uWind.z + .08 * uWind.w) * (.7 + .3 * sin(swP));
      transformed.x += aSway * .02 * sin(swP * 1.7);`,
    fPars: 'uniform float uMarkGlow; varying float vGlow;',
    fEmis: 'totalEmissiveRadiance += diffuseColor.rgb * vGlow * uMarkGlow;',
  }, mu, 'marker');
  let marker = null, markerD = -1;

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const nrm = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), yAxis = new THREE.Vector3(0, 1, 0);
  let n = 0;
  function put(x, z, yaw, s, seed, t, lit) {
    if (n >= CAP) return;
    const y = water.heightAt(x, z);
    water.normalAt(x, z, nrm);
    q.setFromAxisAngle(yAxis, yaw);
    q2.setFromUnitVectors(up, nrm);
    q.premultiply(q2);
    m4.compose(v.set(x, y - 0.01, z), q, sc.set(s, s, s));
    mesh.setMatrixAt(n, m4);
    const f = ctx.quality.mobile ? 0.9 : 0.9 + 0.07 * Math.sin(t * 9.1 + seed * 13) + 0.05 * Math.sin(t * 23.7 + seed * 7);
    mesh.setColorAt(n, col.setRGB(f, f * 0.98, f * 0.95));
    n++;
    if (lit > 0.02) {
      const k = lit * f;
      glow.add(x, y + 0.28 * s, z, 0.75 * s, 0.75 * s, 2.4 * k, 1.2 * k, 0.45 * k, 1, GLOW, 0, 0, 0.5);
      glow.add(x, y + 0.25 * s, z, 2.2 * s, 2.2 * s, 0.32 * k, 0.15 * k, 0.05 * k, 1, GLOW);
    }
  }

  function buildMarker(d) {
    if (marker) { ctx.scene.remove(marker.mesh); marker.mesh.geometry.dispose(); marker = null; }
    markerD = d;
    if (d <= 0) return;
    const { geo: g, floats } = markerGeometry(ctx, d);
    const m = new THREE.Mesh(g, markMat);
    m.castShadow = true; m.receiveShadow = true;
    m.name = 'riverObjects.bestMarker';
    ctx.scene.add(m);
    marker = { mesh: m, floats, z: coords.wz(d) };
  }

  function update(frame) {
    const t = frame.time;
    const lit = Math.max(env.night, env.dusk * 0.7);
    lu.uLanternGlow.value = 0.15 + 2.6 * lit;
    mu.uMarkGlow.value = 0.25 * lit;
    n = 0;
    for (const l of sim.polish.lanterns) {
      put(coords.wx(l.x), coords.wz(l.d), l.angle + water.time * 0.05, 1, l.seed, t, lit);
    }
    const best = ctx.params.roBest ? Number(ctx.params.roBest) : sim.bestDistance;
    const want = sim.mode === 'endless' && best > 0 ? best : -1;
    if (want !== markerD) buildMarker(want);
    if (marker) {
      const near = Math.abs(marker.z - coords.wz(sim.boat.d)) < ctx.quality.drawDistance;
      marker.mesh.visible = near;
      if (near) for (const f of marker.floats) put(f.x, f.z, f.seed, 0.75, f.seed, t, Math.max(0.25, lit));
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  return {
    update,
    reset() { buildMarker(-1); },
    dispose() { buildMarker(-1); geo.dispose(); mat.dispose(); markMat.dispose(); },
  };
}
