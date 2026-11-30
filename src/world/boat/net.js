// Butterfly net on a swivel post: bamboo pole with flex, hoop, soft mesh bag
// with a lagging tip particle. Pose from boatNetPose(sim.net); springs add
// follow-through. All geometry is rebuilt in place each frame (no allocations).
import * as THREE from 'three';
import { boatNetPose } from '../../sim/polish.js';
import { LEN, stripV, STRIP } from './woodAtlas.js';

// Telescoping bamboo pole: the outer section is fixed in the swivel, the inner
// section slides out for the swing and back in at rest.
const OUTER = 1.85;       // outer section length ahead of the pivot
const BUTT = 0.34;        // behind the pivot
const HOOP_R = 0.3;
const NP = 18, RP = 8;    // pole rings x sides
const NH = 40, RH = 6;    // hoop segments x sides
const BK = 22, BM = 8;    // bag around x rings
const BAG_DEPTH = 0.62;

export function createNet(ctx, mats, BU) {
  const { HULL, S } = ctx;
  const group = new THREE.Group();
  group.name = 'net';
  const pivot = new THREE.Vector3(HULL.netPivot.x, HULL.netPivot.y, HULL.netPivot.z);

  /* ---------------- pole + hoop geometry (wood material) */
  const nPole = (NP + 1) * (RP + 1), nHoop = (NH + 1) * (RH + 1);
  const nv = nPole + nHoop;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), att = new Float32Array(nv * 3);
  const idx = [];
  for (let i = 0; i < NP; i++) for (let k = 0; k < RP; k++) {
    const a = i * (RP + 1) + k; idx.push(a, a + 1, a + RP + 1, a + 1, a + RP + 2, a + RP + 1);
  }
  for (let i = 0; i < NH; i++) for (let k = 0; k < RH; k++) {
    const a = nPole + i * (RH + 1) + k; idx.push(a, a + 1, a + RH + 1, a + 1, a + RH + 2, a + RH + 1);
  }
  for (let i = 0; i < nv; i++) { att[i * 3] = 0; att[i * 3 + 1] = 1; att[i * 3 + 2] = 1; }
  for (let i = 0; i <= NP; i++) for (let k = 0; k <= RP; k++) {
    const j = i * (RP + 1) + k; uv[j * 2 + 1] = stripV(STRIP.bamboo, k / RP);
  }
  const uvA = new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i <= NH; i++) for (let k = 0; k <= RH; k++) {
    const j = nPole + i * (RH + 1) + k; uv[j * 2] = 0.1 + (i / NH) * (HOOP_R * 6.283) / LEN; uv[j * 2 + 1] = stripV(STRIP.bamboo, k / RH);
  }
  const geo = new THREE.BufferGeometry();
  const posA = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const norA = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posA); geo.setAttribute('normal', norA);
  geo.setAttribute('uv', uvA); geo.setAttribute('aWood', new THREE.BufferAttribute(att, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, -2), 6);
  const pole = new THREE.Mesh(geo, mats.wood);
  pole.castShadow = true; pole.receiveShadow = true; pole.frustumCulled = false;
  group.add(pole);

  /* ---------------- bag geometry (net material) */
  const nb = (BM + 1) * (BK + 1);
  const bpos = new Float32Array(nb * 3), buv = new Float32Array(nb * 2), batt = new Float32Array(nb * 3);
  const bidx = [];
  for (let j = 0; j < BM; j++) for (let k = 0; k < BK; k++) {
    const a = j * (BK + 1) + k; bidx.push(a, a + BK + 1, a + 1, a + 1, a + BK + 1, a + BK + 2);
  }
  for (let j = 0; j <= BM; j++) for (let k = 0; k <= BK; k++) {
    const i = j * (BK + 1) + k; buv[i * 2] = (k / BK) * 4; buv[i * 2 + 1] = (j / BM) * 1.6;
    batt[i * 3] = 0; batt[i * 3 + 1] = 1; batt[i * 3 + 2] = 1;
  }
  const bgeo = new THREE.BufferGeometry();
  const bposA = new THREE.BufferAttribute(bpos, 3).setUsage(THREE.DynamicDrawUsage);
  bgeo.setAttribute('position', bposA);
  bgeo.setAttribute('uv', new THREE.BufferAttribute(buv, 2));
  bgeo.setAttribute('aWood', new THREE.BufferAttribute(batt, 3));
  bgeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nb * 3), 3).setUsage(THREE.DynamicDrawUsage));
  bgeo.setIndex(bidx);
  bgeo.boundingSphere = geo.boundingSphere;
  const bag = new THREE.Mesh(bgeo, mats.net);
  bag.castShadow = false; bag.frustumCulled = false;
  group.add(bag);

  /* ---------------- tip marker + catch flash sprite (FX) */
  const tip = new THREE.Object3D(); tip.name = 'netTip'; group.add(tip);
  const flashMat = new THREE.SpriteMaterial({ map: mats.glowTex, color: new THREE.Color(1.0, 0.85, 0.55), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const flash = new THREE.Sprite(flashMat); flash.scale.setScalar(1.3); flash.visible = false;
  flash.layers.set(ctx.LAYERS.FX); tip.add(flash);

  /* ---------------- state */
  const st = {
    a: 0.9, av: 0, L: 2.25, Lv: 0, H: 1.65, Hv: 0, wasActive: false, prevAv: 0, bend: 0, bendV: 0, droop: 0.06, flash: 0, shake: 0,
    bagP: new THREE.Vector3(), bagV: new THREE.Vector3(), init: false,
  };
  const dir = new THREE.Vector3(), side = new THREE.Vector3(), upP = new THREE.Vector3(), P = new THREE.Vector3();
  const T = new THREE.Vector3(), U = new THREE.Vector3(), Wv = new THREE.Vector3(), C = new THREE.Vector3(), Q = new THREE.Vector3();
  const tipP = new THREE.Vector3(), prevC = new THREE.Vector3(), tmp = new THREE.Vector3(), Rk = new THREE.Vector3(), lag = new THREE.Vector3();
  const pts = []; for (let i = 0; i <= NP; i++) pts.push(new THREE.Vector3());

  function spring(x, v, target, k, c, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
    for (let i = 0; i < n; i++) { v += (k * (target - x) - c * v) * h; x += v * h; }
    st._x = x; st._v = v;
  }

  function update(frame, boat, netState) {
    const net = netState ?? ctx.sim.net;
    const dt = Math.min(frame.dt, 0.05);
    const pose = boatNetPose(net);
    const tA = pose.angle, tL = pose.length * S;
    const active = net.active;
    if (active && !st.wasActive) { st.flash = Math.max(st.flash, 0); }
    st.wasActive = active;
    if (dt > 0) {
      const k = active ? 1500 : 60, c = active ? 2 * Math.sqrt(k) * 0.55 : 6.5;
      spring(st.a, st.av, tA, k, c, dt); st.a = st._x; const newAv = st._v;
      const acc = (newAv - st.av) / dt; st.av = newAv;
      spring(st.L, st.Lv, tL, active ? 900 : 50, active ? 40 : 7, dt); st.L = st._x; st.Lv = st._v;
      const tH = active ? 0.95 + 0.85 * (1 - Math.sin(Math.PI * Math.min(1, net.t))) : 1.65;
      spring(st.H, st.Hv, tH, active ? 700 : 45, active ? 34 : 6.5, dt); st.H = st._x; st.Hv = st._v;
      // pole flex: lateral bend lags the swing, plus a droop that bounces
      const bendT = THREE.MathUtils.clamp(-st.av * 0.028 - acc * 0.0006, -0.35, 0.35);
      spring(st.bend, st.bendV, bendT, 320, 9, dt); st.bend = st._x; st.bendV = st._v;
      const droopT = 0.07 + 0.02 * Math.abs(st.av) * 0.1 + (boat.pitch ?? 0) * 0.4 + st.flash * 0.04;
      spring(st.droop, st.dv ?? 0, droopT, 180, 5, dt); st.droop = st._x; st.dv = st._v;
      st.flash = Math.max(0, st.flash - dt * 2.2);
    }
    const dh = st.H - pivot.y, Lp = Math.sqrt(st.L * st.L + dh * dh);
    const cosE = st.L / Lp, sinE = dh / Lp;
    const sa = Math.sin(st.a), ca = Math.cos(st.a);
    dir.set(sa * cosE, sinE, -ca * cosE);
    side.set(ca, 0, sa);
    upP.set(0, 1, 0).addScaledVector(dir, -dir.y).normalize();
    const reach = Lp - HOOP_R;
    const tipX = reach;
    for (let i = 0; i <= NP; i++) {
      const x = poleX(i, reach);
      const f = x > 0 ? (x / reach) * (x / reach) : 0;
      pts[i].copy(pivot).addScaledVector(dir, x).addScaledVector(side, st.bend * f).addScaledVector(upP, -st.droop * f);
    }
    // pole tube
    let j = 0;
    for (let i = 0; i <= NP; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(NP, i + 1)];
      T.subVectors(b, a).normalize();
      U.crossVectors(T, side).normalize(); Wv.crossVectors(U, T);
      const x = poleX(i, reach);
      let r = x < OUTER ? 0.022 - 0.003 * Math.max(0, x) / OUTER : 0.0155 - 0.004 * (x - OUTER) / Math.max(0.1, tipX - OUTER);
      if (Math.abs(x - OUTER) < 0.035) r = 0.025;
      if (Math.abs(x) < 0.07) r = 0.03;
      if (x < -BUTT + 0.15) r = 0.024;
      const uu = x < OUTER ? 0.47 + x / LEN : 0.83 + (x - tipX) / LEN;
      for (let k = 0; k <= RP; k++) uv[(i * (RP + 1) + k) * 2] = uu;
      for (let k = 0; k <= RP; k++) {
        const th = (k / RP) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        Q.copy(U).multiplyScalar(c).addScaledVector(Wv, s);
        P.copy(pts[i]).addScaledVector(Q, r);
        pos[j * 3] = P.x; pos[j * 3 + 1] = P.y; pos[j * 3 + 2] = P.z;
        nor[j * 3] = Q.x; nor[j * 3 + 1] = Q.y; nor[j * 3 + 2] = Q.z; j++;
      }
    }
    tipP.copy(pts[NP]);
    T.subVectors(pts[NP], pts[NP - 1]).normalize();
    U.crossVectors(side, T).normalize();         // hoop "up" in its plane
    Wv.crossVectors(T, U).normalize();           // hoop plane normal (mouth direction)
    C.copy(tipP).addScaledVector(T, HOOP_R);
    if (st.flash > 0) C.addScaledVector(U, Math.sin(frame.time * 46) * st.flash * 0.035);
    // hoop torus
    for (let i = 0; i <= NH; i++) {
      const th = Math.PI + (i / NH) * Math.PI * 2;
      Rk.copy(C).addScaledVector(T, Math.cos(th) * HOOP_R).addScaledVector(U, Math.sin(th) * HOOP_R);
      tmp.copy(T).multiplyScalar(-Math.sin(th)).addScaledVector(U, Math.cos(th)); // tangent
      const radial = lag.copy(Rk).sub(C).normalize();
      for (let k = 0; k <= RH; k++) {
        const ph = (k / RH) * Math.PI * 2;
        Q.copy(radial).multiplyScalar(Math.cos(ph)).addScaledVector(Wv, Math.sin(ph));
        P.copy(Rk).addScaledVector(Q, 0.009);
        pos[j * 3] = P.x; pos[j * 3 + 1] = P.y; pos[j * 3 + 2] = P.z;
        nor[j * 3] = Q.x; nor[j * 3 + 1] = Q.y; nor[j * 3 + 2] = Q.z; j++;
      }
    }
    posA.needsUpdate = true; norA.needsUpdate = true; uvA.needsUpdate = true;

    // bag tip particle (boat frame): gravity, relative wind, constraint to the hoop centre
    if (!st.init) { st.bagP.copy(C).addScaledVector(Wv, -0.3).y -= 0.4; st.bagV.set(0, 0, 0); prevC.copy(C); st.init = true; }
    if (dt > 0) {
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      const rel = 1.0 + 0.25 * (boat.relSpeed ?? 0);
      for (let s = 0; s < n; s++) {
        st.bagV.y -= 9.8 * h;
        st.bagV.x += (0 - st.bagV.x) * 3.5 * h;
        st.bagV.z += (rel - st.bagV.z) * 3.5 * h;
        st.bagV.y *= 1 - 1.2 * h;
        st.bagP.addScaledVector(st.bagV, h);
        tmp.subVectors(st.bagP, C);
        const d = tmp.length();
        if (d > BAG_DEPTH) {
          tmp.multiplyScalar((d - BAG_DEPTH) / d);
          st.bagP.sub(tmp);
          // remove outward velocity component
          tmp.normalize(); const vd = st.bagV.dot(tmp); if (vd > 0) st.bagV.addScaledVector(tmp, -vd * 0.9);
        }
      }
    }
    prevC.copy(C);
    // bag surface
    let b = 0;
    lag.subVectors(st.bagP, C);
    for (let jj = 0; jj <= BM; jj++) {
      const t = jj / BM;
      const rr = Math.pow(Math.cos(t * Math.PI * 0.5), 0.75);
      for (let k = 0; k <= BK; k++) {
        const th = Math.PI + (k / BK) * Math.PI * 2;
        Rk.copy(T).multiplyScalar(Math.cos(th) * HOOP_R * 0.985).addScaledVector(U, Math.sin(th) * HOOP_R * 0.985);
        P.copy(C).addScaledVector(Rk, rr).addScaledVector(lag, Math.pow(t, 0.9));
        // soft billow and sag between rings
        P.addScaledVector(lag, 0.06 * Math.sin(t * Math.PI) * Math.sin(th * 3 + frame.time * 3));
        bpos[b * 3] = P.x; bpos[b * 3 + 1] = P.y; bpos[b * 3 + 2] = P.z; b++;
      }
    }
    bposA.needsUpdate = true;
    bgeo.computeVertexNormals();

    tip.position.copy(C);
    flash.visible = st.flash > 0.01;
    flashMat.opacity = st.flash * 0.9 * (1 - (ctx.boat.spirit ?? 0));
    flash.scale.setScalar(0.9 + (1 - st.flash) * 1.4);
    mats.net.emissiveIntensity = st.flash * 1.6;
  }

  return {
    group, tip, update,
    catchFlash() { st.flash = 1; st.bagV.addScaledVector(U, -2.2).addScaledVector(Wv, -1.5); },
    reset() { st.a = 0.9; st.av = 0; st.L = 2.25; st.Lv = 0; st.H = 1.65; st.Hv = 0; st.init = false; st.flash = 0; st.bend = 0; st.bendV = 0; },
  };
}

/** Sample positions along the pole: outer section, collar, sliding inner section. */
function poleX(i, reach) {
  if (i <= 9) return -BUTT + (OUTER - 0.04 + BUTT) * (i / 9);
  if (i === 10) return OUTER - 0.03;
  if (i === 11) return OUTER + 0.03;
  const a = OUTER + 0.04;
  return a + (Math.max(a + 0.05, reach) - a) * ((i - 12) / (NP - 12));
}
