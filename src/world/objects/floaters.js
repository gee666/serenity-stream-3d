// Small things lying on the water, one InstancedMesh with a cut-out atlas:
//   drifting leaves (sim.polish.leaves), whirlpool debris circling into the eye,
//   scattered lotus petals after a pickup. Plus mist over whirlpool eyes (FX sprites).
import * as THREE from 'three';
import { canvas, canvasTexture, rng } from './util.js';
import { patchMaterial } from './patch.js';
import { MIST } from './glow.js';

export const CELL = { MAPLE: 0, GINKGO: 1, LOTUS: 2, CHERRY: 3, TWIG: 4, OVAL: 5, MAPLE_O: 6, BROWN: 7 };
const CAP = 160;
const WHIRL_N = 22;
const LEAF_CELLS = [CELL.MAPLE, CELL.GINKGO, CELL.MAPLE_O, CELL.OVAL, CELL.BROWN];

function drawAtlas() {
  const S = 256;
  const { c, g } = canvas(S * 4, S * 2);
  g.clearRect(0, 0, c.width, c.height);
  const cell = (i, fn) => { g.save(); g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2); fn(); g.restore(); };
  const veins = (pts, col, w) => { g.strokeStyle = col; g.lineWidth = w; for (const [x, y] of pts) { g.beginPath(); g.moveTo(0, 18); g.lineTo(x, y); g.stroke(); } };

  const maple = (c1, c2) => () => {
    g.beginPath();
    for (let i = 0; i <= 400; i++) {
      const t = (i / 400) * Math.PI * 2;
      const lobe = Math.pow(Math.abs(Math.cos(t * 2.5)), 2.4);
      const r = (0.3 + 0.62 * lobe + 0.045 * Math.abs(Math.sin(t * 27))) * 118;
      const x = Math.sin(t) * r, y = -Math.cos(t) * r + 14;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    const gr = g.createRadialGradient(0, 14, 5, 0, 14, 120);
    gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    g.fillStyle = gr; g.fill();
    const tips = [0, 1, 2, 3, 4].map((k) => { const t = (k - 2) * 1.2566; return [Math.sin(t) * 105, -Math.cos(t) * 105 + 14]; });
    veins(tips, 'rgba(90,20,10,0.45)', 2.2);
    g.strokeStyle = 'rgba(80,40,20,0.9)'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 18); g.lineTo(4, 122); g.stroke();
  };
  cell(CELL.MAPLE, maple('#e8502a', '#a8161c'));
  cell(CELL.MAPLE_O, maple('#f6b23a', '#d9582a'));
  cell(CELL.GINKGO, () => {
    g.beginPath();
    g.moveTo(0, 70);
    for (let i = 0; i <= 100; i++) {
      const t = -1.1 + (i / 100) * 2.2;
      const notch = 1 - 0.22 * Math.exp(-t * t * 60);
      const r = (100 + 6 * Math.sin(i * 0.9)) * notch;
      g.lineTo(Math.sin(t) * r, 70 - Math.cos(t) * r * 1.05);
    }
    g.closePath();
    const gr = g.createLinearGradient(0, 70, 0, -40);
    gr.addColorStop(0, '#c99a1c'); gr.addColorStop(1, '#f2cf3b');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(150,110,20,0.35)'; g.lineWidth = 1.2;
    for (let k = -10; k <= 10; k++) { const t = k * 0.1; g.beginPath(); g.moveTo(0, 70); g.lineTo(Math.sin(t) * 98, 70 - Math.cos(t) * 100); g.stroke(); }
    g.strokeStyle = '#8a6a18'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 70); g.lineTo(2, 124); g.stroke();
  });
  cell(CELL.LOTUS, () => {
    g.beginPath();
    g.moveTo(0, 120);
    g.bezierCurveTo(70, 90, 64, -50, 0, -122);
    g.bezierCurveTo(-64, -50, -70, 90, 0, 120);
    const gr = g.createLinearGradient(0, 120, 0, -122);
    gr.addColorStop(0, '#fff3e6'); gr.addColorStop(0.45, '#ffc4d6'); gr.addColorStop(1, '#e0528a');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(200,70,120,0.25)'; g.lineWidth = 1.5;
    for (let k = -4; k <= 4; k++) { g.beginPath(); g.moveTo(k * 4, 115); g.quadraticCurveTo(k * 14, 0, k * 3, -112); g.stroke(); }
  });
  cell(CELL.CHERRY, () => {
    g.beginPath();
    g.moveTo(0, 100);
    g.bezierCurveTo(95, 60, 90, -80, 18, -92);
    g.lineTo(0, -66);
    g.lineTo(-18, -92);
    g.bezierCurveTo(-90, -80, -95, 60, 0, 100);
    const gr = g.createRadialGradient(0, 90, 4, 0, 0, 120);
    gr.addColorStop(0, '#f07fa6'); gr.addColorStop(0.35, '#ffd9e5'); gr.addColorStop(1, '#fff0f4');
    g.fillStyle = gr; g.fill();
  });
  cell(CELL.TWIG, () => {
    g.lineCap = 'round';
    g.strokeStyle = '#5a4030'; g.lineWidth = 15;
    g.beginPath(); g.moveTo(-8, 118); g.quadraticCurveTo(10, 0, -4, -118); g.stroke();
    g.lineWidth = 8; g.beginPath(); g.moveTo(2, 10); g.quadraticCurveTo(30, -30, 52, -70); g.stroke();
    g.strokeStyle = 'rgba(160,130,95,0.6)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(-10, 110); g.quadraticCurveTo(6, 0, -7, -112); g.stroke();
  });
  const oval = (c1, c2, holes) => () => {
    g.beginPath(); g.ellipse(0, 0, 52, 118, 0, 0, Math.PI * 2);
    const gr = g.createLinearGradient(-50, 0, 50, 0);
    gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(30,40,10,0.5)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 122); g.lineTo(0, -112); g.stroke();
    g.lineWidth = 1.4;
    for (let k = -4; k <= 4; k++) { g.beginPath(); g.moveTo(0, k * 24); g.lineTo(-44, k * 24 - 26); g.moveTo(0, k * 24); g.lineTo(44, k * 24 - 26); g.stroke(); }
    if (holes) { g.globalCompositeOperation = 'destination-out'; for (const [x, y, r] of holes) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over'; }
  };
  cell(CELL.OVAL, oval('#5f7d2a', '#86a03a'));
  cell(CELL.BROWN, oval('#7a5230', '#a27444', [[18, -30, 9], [-20, 40, 6], [12, 70, 5]]));
  return c;
}

export function createFloaters(ctx, glow) {
  const { sim, water, coords, env, S } = ctx;
  const tex = canvasTexture(drawAtlas(), { repeat: false });
  const material = new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, metalness: 0,
    alphaToCoverage: ctx.quality.msaa > 0,
  });
  patchMaterial(material, {
    vPars: 'attribute float aCell;',
    vMain: 'vMapUv = vMapUv * vec2(.25, .5) + vec2(mod(aCell, 4.) * .25, (1. - floor(aCell / 4.)) * .5);',
  }, {}, 'floater');
  const geo = new THREE.PlaneGeometry(1, 1, 4, 4);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 0.12 * (x * x + z * z) - 0.04 * Math.abs(x)); }
  geo.computeVertexNormals();
  const aCell = new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aCell', aCell);
  const mesh = new THREE.InstancedMesh(geo, material, CAP);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.name = 'riverObjects.floaters';
  mesh.frustumCulled = false;
  mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.count = 0;
  ctx.scene.add(mesh);
  const tint = new THREE.Color();
  mesh.setColorAt(0, tint.setRGB(1, 1, 1));

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler();
  const v = new THREE.Vector3(), sc = new THREE.Vector3(), nrm = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let n = 0;
  function put(x, y, z, yaw, cell, sx, sz, tiltX = 0, tiltZ = 0, normal = null, bright = 1) {
    if (n >= CAP) return;
    e.set(tiltX, yaw, tiltZ, 'YXZ');
    q.setFromEuler(e);
    if (normal) { q2.setFromUnitVectors(up, normal); q.premultiply(q2); }
    m4.compose(v.set(x, y, z), q, sc.set(sx, Math.max(sx, sz), sz));
    mesh.setMatrixAt(n, m4);
    aCell.array[n] = cell;
    mesh.setColorAt(n, tint.setRGB(bright, bright, bright));
    n++;
  }

  /* ---------- whirlpool debris ---------- */
  const whirlState = new Map();
  const R = rng(4242);
  const debrisCells = [CELL.MAPLE, CELL.MAPLE_O, CELL.GINKGO, CELL.TWIG, CELL.CHERRY, CELL.OVAL, CELL.BROWN, CELL.CHERRY];
  function spawnDebris(d, Rw, first) {
    d.ang = R() * Math.PI * 2;
    d.rad = first ? 0.3 + R() * Rw * 1.5 : Rw * (1.25 + R() * 0.5);
    d.cell = debrisCells[Math.floor(R() * debrisCells.length)];
    const big = d.cell === CELL.TWIG ? 0.45 : d.cell === CELL.CHERRY ? 0.09 : 0.21;
    d.s = big * (0.8 + R() * 0.5);
    d.spin = (R() - 0.5) * 2;
    d.sink = 0;
    d.b = 0.85 + R() * 0.3;
  }

  /* ---------- petal bursts ---------- */
  const petals = [];
  const pR = rng(99);
  function burst(x, y, z, count = 20) {
    for (let i = 0; i < count; i++) {
      const a = pR() * Math.PI * 2, sp = 0.6 + pR() * 1.8;
      petals.push({
        x, y: y + 0.1 + pR() * 0.15, z, vx: Math.cos(a) * sp, vy: 1.2 + pR() * 2.2, vz: Math.sin(a) * sp,
        rx: pR() * 6, rz: pR() * 6, wx: (pR() - 0.5) * 9, wz: (pR() - 0.5) * 9, yaw: pR() * 6,
        life: 0, max: 5 + pR() * 3, wet: false, s: 0.13 + pR() * 0.06, cell: pR() < 0.8 ? CELL.LOTUS : CELL.CHERRY,
      });
    }
    while (petals.length > 72) petals.shift();
  }

  const flow = new THREE.Vector2();
  const fakeWhirl = ctx.params.roShow === 'whirl' ? [{ x: 0, d: 0, r: 62, a: 0 }] : null;
  function update(frame) {
    const dt = frame.wdt, t = water.time;
    n = 0;
    const bz = coords.wz(sim.boat.d);
    // Drifting leaves.
    for (const l of sim.polish.leaves) {
      const x = coords.wx(l.x), z = coords.wz(l.d);
      if (Math.abs(z - bz) > 140) continue;
      const k = Math.floor(l.seed * 1000) % 5;
      const cell = LEAF_CELLS[k];
      const s = (cell === CELL.GINKGO ? 0.16 : 0.22) * (0.85 + (l.seed * 7.3 % 1) * 0.4);
      water.normalAt(x, z, nrm);
      put(x, water.heightAt(x, z) + 0.025, z, l.angle, cell, s, s * (cell === CELL.OVAL || cell === CELL.BROWN ? 0.9 : 1), 0, 0, nrm);
    }
    // Whirlpool debris and mist.
    let whirls = sim.whirls;
    if (fakeWhirl) { fakeWhirl[0].d = sim.boat.d + 95; fakeWhirl[0].x = sim.boat.x + 20; fakeWhirl[0].a += dt * 2.4; whirls = fakeWhirl; }
    for (const [w] of whirlState) if (!whirls.includes(w)) whirlState.delete(w);
    for (const w of whirls) {
      const cx = coords.wx(w.x), cz = coords.wz(w.d);
      if (Math.abs(cz - bz) > 160) continue;
      const Rw = w.r * S;
      let st = whirlState.get(w);
      if (!st) {
        st = Array.from({ length: WHIRL_N }, () => ({}));
        for (const d of st) spawnDebris(d, Rw, true);
        whirlState.set(w, st);
      }
      for (const d of st) {
        if (dt > 0) {
          const omega = 0.35 + 2.6 / (d.rad + 0.6);
          d.ang += omega * dt;
          d.rad -= dt * (0.05 + 0.5 / (d.rad + 0.8));
          if (d.rad < 0.35) d.sink += dt * 0.6;
          if (d.sink > 1) spawnDebris(d, Rw, false);
        }
        const x = cx + Math.cos(d.ang) * d.rad, z = cz + Math.sin(d.ang) * d.rad;
        water.normalAt(x, z, nrm);
        const fade = Math.min(1, (Rw * 1.75 - d.rad) / 0.6);
        const s = d.s * Math.max(0.05, Math.min(fade, 1 - d.sink));
        put(x, water.heightAt(x, z) + 0.02 - d.sink * 0.25, z, -d.ang + d.spin, d.cell, s, s * (d.cell === CELL.TWIG ? 0.35 : 1), 0, 0, nrm, d.b);
      }
      // Mist over the eye.
      const lc = env.lightColor, amb = env.ambient, fc = env.fogColor;
      const mr = amb.r * 1.6 + lc.r * 0.05 + fc.r * 0.2, mg = amb.g * 1.6 + lc.g * 0.05 + fc.g * 0.2, mb = amb.b * 1.6 + lc.b * 0.05 + fc.b * 0.2;
      for (let k = 0; k < 3; k++) {
        const a = w.a * 0.35 + k * 2.1;
        glow.add(cx + Math.cos(a) * 0.4, 0.25 + k * 0.28, cz + Math.sin(a) * 0.4, 1.7 + k * 0.7, 1.0 + k * 0.4,
          mr, mg, mb, 0.13 + 0.1 * env.weather.fog, MIST, a, k * 0.37 + w.x * 0.01);
      }
    }
    // Lotus petals.
    for (let i = petals.length - 1; i >= 0; i--) {
      const pt = petals[i];
      if (dt > 0) {
        pt.life += dt;
        if (!pt.wet) {
          pt.vy -= 3.2 * dt;
          const drag = Math.exp(-1.8 * dt);
          pt.vx *= drag; pt.vz *= drag; pt.vy *= Math.exp(-0.9 * dt);
          pt.vx += Math.sin(pt.life * 5 + pt.rx) * 0.8 * dt;
          pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
          pt.rx += pt.wx * dt; pt.rz += pt.wz * dt;
          const h = water.heightAt(pt.x, pt.z) + 0.02;
          if (pt.y <= h && pt.vy < 0) { pt.wet = true; pt.y = h; }
        } else {
          water.flowAt(pt.x, pt.z, flow);
          pt.x += flow.x * dt * 0.9; pt.z += flow.y * dt * 0.9;
          pt.rx *= Math.exp(-6 * dt); pt.rz *= Math.exp(-6 * dt);
          pt.y = water.heightAt(pt.x, pt.z) + 0.02;
        }
      }
      if (pt.life > pt.max) { petals.splice(i, 1); continue; }
      const s = pt.s * Math.min(1, (pt.max - pt.life) / 1.2);
      put(pt.x, pt.y, pt.z, pt.yaw, pt.cell, s * 0.55, s, pt.wet ? 0 : Math.sin(pt.rx) * 1.2, pt.wet ? 0 : Math.sin(pt.rz) * 1.2, pt.wet ? water.normalAt(pt.x, pt.z, nrm) : null);
    }
    mesh.count = n;
    mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
    aCell.clearUpdateRanges(); aCell.addUpdateRange(0, n); aCell.needsUpdate = true;
    if (mesh.instanceColor) { mesh.instanceColor.clearUpdateRanges(); mesh.instanceColor.addUpdateRange(0, n * 3); mesh.instanceColor.needsUpdate = true; }
    void t;
  }

  function reset() { whirlState.clear(); petals.length = 0; }

  return { mesh, update, reset, burst, dispose() { geo.dispose(); material.dispose(); tex.dispose(); } };
}
