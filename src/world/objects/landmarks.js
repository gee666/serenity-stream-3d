// Riverside landmarks streamed along the river: torii, stone lanterns, shrines, jetties with
// moored boats, a fishing hut on stilts, a mill with a turning water wheel, great stones and an
// old tree with shimenawa, banners, koinobori and prayer flags. Placement is deterministic
// (landmarkPlan.js); each site is one geometry slot in a single BatchedMesh (one draw call per
// pass) with a near and a far level of detail. Lamps glow at dusk and night (emissive paper +
// FX glow sprites + light streaks on the water), cloth moves in the wind.
import * as THREE from 'three';
import { bandSites, BAND } from './landmarkPlan.js';
import { buildSite, wheelGeometry } from './lmSites.js';
import { patchMaterial, WORLD_POS_GLSL, BUMP_GLSL } from './patch.js';
import { GLOW, REFL } from './glow.js';

const SLOTS = 22;
const HI_V = 7000, HI_I = 16000, LO_V = 3200, LO_I = 7000;
const WHEELS = 4;
const HI_RANGE = 75; // metres from the camera for the detailed build
const BEHIND = 70; // metres kept behind the boat

export function createLandmarks(ctx, glow) {
  const { sim, coords, env, S, water } = ctx;
  const u = env.uniforms;
  const lu = { uLamp: { value: 0 }, uTime: u.uTime, uWind: u.uWind, uNoise: u.uNoise, uWetness: u.uWetness };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  patchMaterial(material, {
    vPars: 'attribute vec4 aInfo; uniform vec4 uWind; uniform float uTime; varying vec4 vInfo; varying vec3 vWP; varying vec3 vWN;',
    vMain: `vInfo = aInfo;
      if (aInfo.z > 0.) {
        float sw = aInfo.z;
        float ph = uTime * (2.2 + uWind.z * 2.6) + aInfo.w * 6.283 + (position.x + position.z) * .5 - sw * 3.2;
        float amp = .05 + .2 * uWind.z + .12 * uWind.w;
        vec2 dir = uWind.xy;
        transformed.xz += dir * sw * amp * (.7 + .3 * sin(ph));
        transformed.xz += vec2(-dir.y, dir.x) * sw * amp * .45 * sin(ph * 1.3);
        transformed.y += sw * amp * .3 * sin(ph * 1.7);
      }
      vWN = objectNormal;`,
    vWorld: `${WORLD_POS_GLSL} vWP = roW.xyz;`,
    fPars: `uniform sampler2D uNoise; uniform float uLamp; uniform float uTime; uniform float uWetness;
      varying vec4 vInfo; varying vec3 vWP; varying vec3 vWN; ${BUMP_GLSL}`,
    fColor: `
      float lmC = floor(vInfo.x + .5);
      vec3 lmNn = normalize(vWN);
      float lmN = roTri(uNoise, vWP, lmNn, .8) * .55 + roTri(uNoise, vWP, lmNn, 3.1) * .45;
      float lmV = lmC == 1. ? .66 + .68 * lmN : (lmC == 2. || lmC == 6.) ? .94 + .12 * lmN : lmC == 7. ? .9 + .2 * lmN : .76 + .48 * lmN;
      diffuseColor.rgb *= lmV;
      if (lmC == 2.) {
        // Weathered vermilion lacquer: bleached sunward faces and exposed grain.
        float grain = texture2D(uNoise, vec2(dot(vWP.xz,vec2(2.8,3.2)),vWP.y * .31)).g;
        float worn = smoothstep(.46,.72,.45 * grain + .55 * lmN + .12 * lmNn.y);
        diffuseColor.rgb = mix(diffuseColor.rgb * .71, vec3(.15,.079,.04),worn * .79);
        diffuseColor.rgb *= .59 + grain * .77;
      }
      if (lmC == 1. || lmC == 8. || lmC == 4.) {
        float mo = smoothstep(.45, .85, lmNn.y) * smoothstep(.42, .7, texture2D(uNoise, vWP.xz * .31).r * .7 + lmN * .3);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .11, .03), mo * (lmC == 1. ? .75 : .35));
      }
      float lmWl = smoothstep(.4, .02, vWP.y) * step(-1.5, vWP.y);
      diffuseColor.rgb *= 1. - .42 * lmWl;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.55, .66, .42), smoothstep(.02, -.3, vWP.y));`,
    fRough: `
      float lmR = lmC == 0. ? .82 : lmC == 1. ? .9 : lmC == 2. ? .36 : lmC == 3. ? .88 : lmC == 4. ? .96 : lmC == 5. ? .38 : lmC == 6. ? .14 : lmC == 7. ? .95 : lmC == 8. ? .74 : .9;
      roughnessFactor = mix(lmR, lmR * .45, max(uWetness * (lmC == 3. || lmC == 9. ? .3 : 1.), lmWl * .85));`,
    fNormal: `metalnessFactor = lmC == 5. ? .85 : 0.;
      normal = roBump(-vViewPosition, normal, lmN * (lmC == 1. ? .022 : lmC == 4. ? .018 : lmC == 0. ? .008 : .003), faceDirection);`,
    fEmis: `
      float lmF = .86 ${ctx.quality.mobile ? '' : '+ .09 * sin(uTime * 9.3 + vWP.x * 3.1) + .06 * sin(uTime * 23.7 + vWP.z * 5.3)'};
      totalEmissiveRadiance += vec3(1., .55, .22) * vInfo.y * uLamp * lmF * (lmC == 3. ? 1. : .5);
      if (lmC == 3. || lmC == 9.) totalEmissiveRadiance += diffuseColor.rgb * .03;`,
  }, lu, 'landmark');

  const mesh = new THREE.BatchedMesh(SLOTS + WHEELS, SLOTS * (HI_V + LO_V) + 2 * 3000, SLOTS * (HI_I + LO_I) + 2 * 6000, material);
  mesh.name = 'riverObjects.landmarks';
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.sortObjects = false;
  mesh.frustumCulled = false;
  ctx.scene.add(mesh);

  const ph = new THREE.BufferGeometry();
  ph.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  ph.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));
  ph.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9), 3));
  ph.setAttribute('aInfo', new THREE.BufferAttribute(new Float32Array(12), 4));
  ph.setIndex([0, 1, 2]);
  const slots = [];
  for (let i = 0; i < SLOTS; i++) {
    const hi = mesh.addGeometry(ph, HI_V, HI_I);
    const lo = mesh.addGeometry(ph, LO_V, LO_I);
    const inst = mesh.addInstance(lo);
    mesh.setVisibleAt(inst, false);
    slots.push({ hi, lo, inst, rec: null, hasHi: false, usingHi: false });
  }
  ph.dispose();
  const wg = wheelGeometry(true);
  const wheelGeo = mesh.addGeometry(wg);
  wg.dispose();
  const wheelInst = [];
  for (let i = 0; i < WHEELS; i++) {
    const id = mesh.addInstance(wheelGeo);
    mesh.setVisibleAt(id, false);
    wheelInst.push({ id, rec: null, w: null });
  }

  const live = new Map(); // site id -> rec
  const wanted = []; // site descriptors (reused)
  const tmp = [];
  let nWanted = 0, bandFrom = 1e9, bandTo = -1e9, version = ctx.river.riverParams.version, levelLen = -1;
  let warned = false;
  // Debug: ?lmKind=hut builds that kind at every site.
  const forceKind = typeof ctx.params.lmKind === 'string' ? ctx.params.lmKind : null;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const xAxis = new THREE.Vector3(1, 0, 0), yAxis = new THREE.Vector3(0, 1, 0);
  let wheelAngle = 0;

  function freeRec(rec) {
    if (rec.slot) { mesh.setVisibleAt(rec.slot.inst, false); rec.slot.rec = null; rec.slot = null; }
    for (const w of wheelInst) if (w.rec === rec) { mesh.setVisibleAt(w.id, false); w.rec = null; w.w = null; }
    live.delete(rec.id);
  }

  function clear() {
    for (const rec of [...live.values()]) freeRec(rec);
    bandFrom = 1e9; bandTo = -1e9; nWanted = 0;
  }

  function put(slotId, geo, isHi) {
    const n = geo.attributes.position.count, ni = geo.index.count;
    if (n > (isHi ? HI_V : LO_V) || ni > (isHi ? HI_I : LO_I)) {
      if (!warned) { warned = true; console.warn('[riverObjects] landmark too large', n, ni); }
      geo.dispose();
      return false;
    }
    mesh.setGeometryAt(slotId, geo);
    geo.dispose();
    return true;
  }

  function build(site) {
    const slot = slots.find((s) => !s.rec);
    if (!slot) return;
    const r = buildSite(ctx, site, false);
    const rec = { id: site.id, kind: site.kind, site: { ...site }, slot: null, x: r.x, z: r.z, r: r.r, lamps: r.lamps, wheels: r.wheels };
    live.set(site.id, rec);
    if (!put(slot.lo, r.geo, false)) return;
    rec.slot = slot; slot.rec = rec; slot.hasHi = false; slot.usingHi = false;
    mesh.setGeometryIdAt(slot.inst, slot.lo);
    mesh.setMatrixAt(slot.inst, m4.identity());
    mesh.setVisibleAt(slot.inst, true);
    for (const w of r.wheels) {
      const wi = wheelInst.find((x) => !x.rec);
      if (!wi) break;
      wi.rec = rec; wi.w = w;
      mesh.setVisibleAt(wi.id, true);
    }
  }

  function plan(bd) {
    const ahead = Math.min(ctx.quality.drawDistance, 380);
    const from = Math.floor((bd - BEHIND / S) / BAND), to = Math.floor((bd + ahead / S) / BAND);
    const len = sim.level?.length ?? 0;
    if (from === bandFrom && to === bandTo && len === levelLen) return;
    bandFrom = from; bandTo = to; levelLen = len;
    nWanted = 0;
    for (let b = from; b <= to; b++) {
      const n = bandSites(b, tmp, len);
      for (let i = 0; i < n; i++) {
        const s = wanted[nWanted] ??= { id: 0, kind: '', side: 0, d: 0, seed: 0 };
        Object.assign(s, tmp[i]);
        if (forceKind) { s.kind = forceKind; s.side ||= 1; }
        nWanted++;
      }
    }
    // free what is no longer wanted
    for (const rec of live.values()) {
      let keep = false;
      for (let i = 0; i < nWanted; i++) if (wanted[i].id === rec.id) { keep = true; break; }
      if (!keep) freeRec(rec);
    }
  }

  function update(frame) {
    if (ctx.river.riverParams.version !== version) { version = ctx.river.riverParams.version; clear(); }
    const bd = sim.boat.d;
    plan(bd);
    // Build the nearest missing site (one per frame; four when the river is empty).
    let budget = live.size === 0 ? 4 : 1;
    while (budget-- > 0) {
      let best = null, bestD = 1e9;
      for (let i = 0; i < nWanted; i++) {
        const s = wanted[i];
        if (live.has(s.id)) continue;
        const dd = Math.abs(s.d - bd);
        if (dd < bestD) { bestD = dd; best = s; }
      }
      if (!best) break;
      build(best);
    }
    const cam = frame.camera.position;
    let hiBudget = 1;
    for (const s of slots) {
      const rec = s.rec;
      if (!rec) continue;
      const dist = Math.hypot(rec.x - cam.x, rec.z - cam.z) - rec.r * 0.5;
      const wantHi = dist < HI_RANGE;
      if (wantHi && !s.hasHi && hiBudget > 0) {
        hiBudget--;
        const r = buildSite(ctx, rec.site, true);
        s.hasHi = put(s.hi, r.geo, true);
      }
      const useHi = wantHi && s.hasHi;
      if (useHi !== s.usingHi) { mesh.setGeometryIdAt(s.inst, useHi ? s.hi : s.lo); s.usingHi = useHi; }
    }
    // Water wheels turn with the world.
    wheelAngle -= frame.wdt * 0.55;
    for (const w of wheelInst) {
      if (!w.rec) continue;
      const wl = w.w;
      q.setFromAxisAngle(yAxis, wl.yaw);
      q2.setFromAxisAngle(xAxis, wheelAngle);
      q.multiply(q2);
      m4.compose(wl.pos, q, one);
      mesh.setMatrixAt(w.id, m4);
      if (Math.abs(wl.pos.z - cam.z) < 90) water.addWake(wl.pos.x, wl.pos.z, 0.7, 2.5, 0.7);
    }
    // Lamps: emissive paper by uniform, glow sprites and light streaks on the water.
    const lit = Math.max(env.night, env.dusk * 0.8);
    lu.uLamp.value = 0.015 + 3.0 * lit;
    if (lit > 0.02) {
      lampT = frame.time; lampLit = lit; lampCam = cam;
      live.forEach(lampsOf);
    }
  }

  let lampT = 0, lampLit = 0, lampCam = null;
  function lampsOf(rec) {
    const L = rec.lamps, cam = lampCam, lit = lampLit, t = lampT;
    if (!L.length || Math.abs(rec.z - cam.z) > 260) return;
    for (let i = 0; i < L.length; i += 5) {
      const x = L[i], y = L[i + 1], z = L[i + 2], s = L[i + 3];
      const f = lit * (ctx.quality.mobile ? 0.9 : 0.9 + 0.06 * Math.sin(t * 8.1 + x * 3) + 0.04 * Math.sin(t * 21 + z * 5));
      glow.add(x, y, z, 0.5 * s, 0.5 * s, 1.5 * f, 0.75 * f, 0.28 * f, 1, GLOW, 0, 0, 0.6);
      glow.add(x, y, z, 2.0 * s, 2.0 * s, 0.12 * f, 0.055 * f, 0.02 * f, 1, GLOW);
      if (L[i + 4] > 0) {
        const dx = x - cam.x, dz = z - cam.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const k = f * (0.35 + 0.25 * env.night);
        glow.add(x, 0.03, z, 0.32 * s + dist * 0.003, Math.min(14, 2 + y * 2.2 + dist * 0.05), 1.0 * k, 0.5 * k, 0.2 * k, 1, REFL);
      }
    }
  }

  return {
    update,
    reset: clear,
    dispose() { clear(); ctx.scene.remove(mesh); mesh.dispose(); material.dispose(); },
    /** Live sites (id -> { kind, x, z, r, lamps }). */
    live,
  };
}
