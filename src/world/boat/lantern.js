// Paper lantern (chochin) hanging from the bamboo pole, swinging as a damped
// pendulum in the boat frame; warm light at dusk/night. Also the loose rope
// tail hanging off the stem head (verlet chain).
import * as THREE from 'three';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function lanternGeometry() {
  const prof = [];
  const H = 0.31, RMAX = 0.118, RCAP = 0.066, ribs = 13;
  const add = (r, y, v) => prof.push([r, y, v]);
  add(0.0005, -0.012, 0.0); add(RCAP * 0.7, -0.012, 0.01); add(RCAP, -0.006, 0.03); add(RCAP, 0.018, 0.06);
  const N = 52;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let r = RCAP + (RMAX - RCAP) * Math.pow(Math.sin(Math.PI * t), 0.62);
    const rv = t * ribs, rf = Math.abs(rv - Math.round(rv));
    r += 0.0022 * Math.exp(-rf * rf * 90) - 0.0012;
    add(r, 0.02 + t * (H - 0.04), 0.07 + t * 0.86);
  }
  add(RCAP, H - 0.018, 0.94); add(RCAP, H + 0.008, 0.97); add(RCAP * 0.7, H + 0.012, 0.99); add(0.0005, H + 0.012, 1.0);
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 32);
  const uv = g.attributes.uv, M = prof.length;
  for (let i = 0; i < uv.count; i++) { const j = i % M; uv.setY(i, prof[j][2]); }
  // cord and bail, mapped onto the black cap texels
  const cord = new THREE.CylinderGeometry(0.0035, 0.0035, 0.1, 6, 1, true);
  cord.translate(0, H + 0.012 + 0.05, 0);
  const cuv = cord.attributes.uv; for (let i = 0; i < cuv.count; i++) cuv.setY(i, 0.995);
  const bail = new THREE.TorusGeometry(0.045, 0.0025, 4, 16, Math.PI);
  bail.translate(0, H + 0.012, 0);
  const buv = bail.attributes.uv; for (let i = 0; i < buv.count; i++) buv.setY(i, 0.995);
  const parts = [g, cord, bail].map((x) => x.index ? x.toNonIndexed() : x);
  const pos = [], nor = [], uvs = [];
  for (const p of parts) { pos.push(...p.attributes.position.array); nor.push(...p.attributes.normal.array); uvs.push(...p.attributes.uv.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const att = new Float32Array(pos.length); for (let i = 0; i < att.length; i += 3) { att[i] = 0; att[i + 1] = 1; att[i + 2] = 1; }
  out.setAttribute('aWood', new THREE.BufferAttribute(att, 3));
  return { geo: out, height: H + 0.012 + 0.1 };
}

export function createLantern(ctx, mats, tipPos) {
  const group = new THREE.Group(); group.name = 'lanternRig';
  const pivot = new THREE.Object3D(); pivot.position.copy(tipPos).add(new THREE.Vector3(0, -0.035, -0.018));
  group.add(pivot);
  const { geo, height } = lanternGeometry();
  const body = new THREE.Mesh(geo, mats.paper);
  body.position.y = -height; body.castShadow = true; body.receiveShadow = true;
  pivot.add(body);
  const centre = new THREE.Object3D(); centre.position.y = -height + 0.155; pivot.add(centre);
  const light = new THREE.PointLight(new THREE.Color(1.0, 0.6, 0.3), 0, 7.5, 2);
  light.castShadow = false;
  centre.add(light);
  const glowMat = new THREE.SpriteMaterial({ map: mats.glowTex, color: new THREE.Color(1.0, 0.58, 0.26), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(1.25); glow.layers.set(ctx.LAYERS.FX);
  centre.add(glow);

  // pendulum state (bob position relative to pivot, boat frame)
  const L = height - 0.155;
  const bob = new THREE.Vector3(0, -L, 0), vel = new THREE.Vector3();
  const g = new THREE.Vector3(), qInv = new THREE.Quaternion(), dirV = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), wind = new THREE.Vector3();
  let lit = 0, prevSpeed = 0, twist = 0;

  function update(frame, boat, env) {
    const dt = Math.min(frame.dt, 0.05);
    qInv.copy(boat.quaternion).invert();
    if (dt > 0) {
      g.set(0, -9.8, 0).applyQuaternion(qInv);
      // pseudo forces: forward acceleration, turning, roll/pitch rates come through g changing
      const fwdAcc = THREE.MathUtils.clamp(boat.accel ?? 0, -6, 6);
      g.z += fwdAcc * 0.9;
      g.x += (boat.yawRate ?? 0) * (boat.speed ?? 0) * 0.6;
      wind.set(env.wind.x, 0, env.wind.z).applyQuaternion(qInv).multiplyScalar((env.wind.strength * 2.2 + env.wind.gust * 3) * (0.7 + 0.3 * Math.sin(frame.time * 1.7)));
      g.add(wind);
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) {
        vel.addScaledVector(g, h);
        vel.multiplyScalar(1 - 0.9 * h);
        bob.addScaledVector(vel, h);
        const d = bob.length();
        bob.multiplyScalar(L / d);
        const radial = bob.dot(vel) / L; vel.addScaledVector(bob, -radial / L);
      }
      twist += dt * 0.25;
    }
    dirV.copy(bob).negate().normalize();
    pivot.quaternion.setFromUnitVectors(up, dirV);
    body.rotation.y = Math.sin(twist) * 0.5;
    void prevSpeed;

    const want = Math.max(sm(0.1, 0.8, env.dusk) * 0.85, sm(0.05, 0.6, env.night)) * (1 - (boat.spirit ?? 0));
    lit += (want - lit) * Math.min(1, dt * 1.5 + frame.dtRaw * 0.5);
    const t = frame.time;
    const flick = ctx.quality.mobile ? 1 : 1 + 0.07 * Math.sin(t * 12.7) + 0.045 * Math.sin(t * 23.1 + 1.3) + 0.03 * Math.sin(t * 41.7 + 0.4);
    mats.paper.emissiveIntensity = lit * 1.5 * flick;
    light.intensity = lit * 3.2 * flick;
    light.visible = lit > 0.01;
    glowMat.opacity = lit * 0.3 * flick;
    glow.visible = lit > 0.01;
  }
  return { group, pivot, body, centre, light, update, reset() { bob.set(0, -L, 0); vel.set(0, 0, 0); } };
}

/** Loose rope end hanging from the stem head. */
export function createRopeTail(ctx, mats, start) {
  const NPT = 9, SEG = 0.06, SIDES = 6, R = 0.0105;
  const pts = [], prev = [];
  for (let i = 0; i < NPT; i++) { pts.push(new THREE.Vector3(start.x, start.y - i * SEG, start.z - 0.01 * i)); prev.push(pts[i].clone()); }
  const nv = NPT * (SIDES + 1);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), att = new Float32Array(nv * 3);
  const idx = [];
  for (let i = 0; i < NPT - 1; i++) for (let k = 0; k < SIDES; k++) { const a = i * (SIDES + 1) + k; idx.push(a, a + SIDES + 1, a + 1, a + 1, a + SIDES + 1, a + SIDES + 2); }
  for (let i = 0; i < NPT; i++) for (let k = 0; k <= SIDES; k++) { const j = i * (SIDES + 1) + k; uv[j * 2] = (i * SEG) / 0.07; uv[j * 2 + 1] = k / SIDES; att[j * 3 + 1] = 1; att[j * 3 + 2] = 1; }
  const geo = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), na = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pa); geo.setAttribute('normal', na); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('aWood', new THREE.BufferAttribute(att, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(start.clone(), 1);
  const mesh = new THREE.Mesh(geo, mats.rope); mesh.castShadow = true; mesh.frustumCulled = false;
  const g = new THREE.Vector3(), qInv = new THREE.Quaternion(), T = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Vector3(), tmp = new THREE.Vector3(), ref = new THREE.Vector3(1, 0, 0);

  function update(frame, boat) {
    const dt = Math.min(frame.dt, 0.05);
    if (dt > 0) {
      qInv.copy(boat.quaternion).invert();
      g.set(0, -9.8, 0).applyQuaternion(qInv);
      g.z += THREE.MathUtils.clamp(boat.accel ?? 0, -6, 6) * 0.9 + 0.6 * (boat.relSpeed ?? 0) * 0.3;
      g.x += (boat.yawRate ?? 0) * (boat.speed ?? 0) * 0.6;
      const h2 = dt * dt;
      for (let i = 1; i < NPT; i++) {
        const p = pts[i], q = prev[i];
        tmp.copy(p);
        p.x += (p.x - q.x) * 0.985 + g.x * h2; p.y += (p.y - q.y) * 0.985 + g.y * h2; p.z += (p.z - q.z) * 0.985 + g.z * h2;
        q.copy(tmp);
      }
      for (let it = 0; it < 4; it++) {
        pts[0].copy(start);
        for (let i = 1; i < NPT; i++) {
          tmp.subVectors(pts[i], pts[i - 1]); const d = tmp.length() || 1e-6;
          const corr = (d - SEG) / d;
          if (i === 1) pts[i].addScaledVector(tmp, -corr);
          else { pts[i].addScaledVector(tmp, -corr * 0.5); pts[i - 1].addScaledVector(tmp, corr * 0.5); }
          // keep forward of the stem face
          if (pts[i].z > start.z + 0.01 && pts[i].y > 0.3) pts[i].z = start.z + 0.01;
        }
      }
    }
    let j = 0;
    for (let i = 0; i < NPT; i++) {
      T.subVectors(pts[Math.min(NPT - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      U.crossVectors(T, ref).normalize(); W.crossVectors(T, U);
      const r = R * (i === NPT - 1 ? 1.35 : 1);
      for (let k = 0; k <= SIDES; k++) {
        const th = (k / SIDES) * Math.PI * 2;
        Q.copy(U).multiplyScalar(Math.cos(th)).addScaledVector(W, Math.sin(th));
        pos[j * 3] = pts[i].x + Q.x * r; pos[j * 3 + 1] = pts[i].y + Q.y * r; pos[j * 3 + 2] = pts[i].z + Q.z * r;
        nor[j * 3] = Q.x; nor[j * 3 + 1] = Q.y; nor[j * 3 + 2] = Q.z; j++;
      }
    }
    pa.needsUpdate = true; na.needsUpdate = true;
  }
  return { mesh, update, reset() { for (let i = 0; i < NPT; i++) { pts[i].set(start.x, start.y - i * SEG, start.z - 0.01 * i); prev[i].copy(pts[i]); } } };
}
