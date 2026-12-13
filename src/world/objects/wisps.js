// Spirit lights (sim.extras.wisps): a small bright core hovering over the water, soft glow,
// a light pool and a reflection streak on the water, and a thread of light with drifting motes
// to the next light of the same chain. The next light to gather is more alive. Gathered lights
// streak to the boat and leave a fading afterimage; a finished chain makes its afterimages
// flare. Missed lights fade out. Cores are one InstancedMesh (reflected in the water), the rest
// goes into the shared FX sprite batch. No allocations per frame.
import * as THREE from 'three';
import { GLOW, SHAFT, MOTE, POOL, REFL } from './glow.js';

const CAP = 84; // lights drawn at once
const STREAKS = 12;
const HOVER = 0.5;
// Spirit colour (linear): pale cyan halo, warm-white core.
const SR = 0.55, SG = 0.86, SB = 1.0;
const CR = 1.0, CG = 0.97, CB = 0.86;

const LIVE = 1, GHOST = 2, FADE = 3;

export function createWisps(ctx, glow) {
  const { sim, coords, water, env, events } = ctx;

  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true });
  const mesh = new THREE.InstancedMesh(geo, mat, CAP);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.count = 0;
  mesh.name = 'riverObjects.wisps';
  // The glow batch draws a continuous reflection. Don't also reflect a
  // subpixel HDR core that blinks as it crosses reflection texels.
  if (ctx.quality.mobile) mesh.layers.set(ctx.LAYERS.DETAIL);
  ctx.scene.add(mesh);

  const recs = [];
  for (let i = 0; i < CAP; i++) {
    recs.push({
      w: null, state: 0, x: 0, z: 0, y: HOVER, ph: 0, chain: 0, index: 0, t: 0, seen: 0,
      born: 0, alive: 0, flare: 0, next: null, prev: null, vis: 0, wy: 0,
    });
  }
  const streaks = [];
  for (let i = 0; i < STREAKS; i++) streaks.push({ on: false, x: 0, y: 0, z: 0, t: 0, chain: 0, flash: 0 });
  const byWisp = new Map();
  let frameId = 0;
  const m4 = new THREE.Matrix4(), col = new THREE.Color();

  function freeRec(r) {
    if (r.w) byWisp.delete(r.w);
    if (r.next && r.next.prev === r) r.next.prev = null;
    if (r.prev && r.prev.next === r) r.prev.next = null;
    r.w = null; r.state = 0; r.next = null; r.prev = null;
  }

  function alloc(w) {
    let r = null;
    for (let i = 0; i < CAP; i++) if (recs[i].state === 0) { r = recs[i]; break; }
    if (!r) return null;
    r.w = w; r.state = LIVE; r.x = coords.wx(w.x); r.z = coords.wz(w.d); r.ph = w.ph;
    r.chain = w.chain; r.index = w.index; r.t = 0; r.born = 0; r.alive = 0; r.flare = 0;
    r.next = null; r.prev = null; r.y = HOVER; r.wy = 0;
    // Link to neighbours of the same chain that are already drawn.
    for (let i = 0; i < CAP; i++) {
      const o = recs[i];
      if (o === r || o.state === 0 || o.chain !== r.chain) continue;
      if (o.index === r.index + 1) { r.next = o; o.prev = r; }
      else if (o.index === r.index - 1) { r.prev = o; o.next = r; }
    }
    byWisp.set(w, r);
    return r;
  }

  function streak(x, y, z, chain) {
    for (let i = 0; i < STREAKS; i++) {
      const s = streaks[i];
      if (s.on) continue;
      s.on = true; s.x = x; s.y = y; s.z = z; s.t = 0; s.chain = chain; s.flash = 0;
      return;
    }
  }

  const offs = [
    events.on('wisp', (w) => {
      const r = byWisp.get(w);
      if (r) {
        streak(r.x, r.y, r.z, r.chain);
        r.state = GHOST; r.t = 0;
        byWisp.delete(w); r.w = null;
      } else {
        streak(coords.wx(w.x), HOVER, coords.wz(w.d), w.chain);
      }
    }),
    events.on('wispChain', (total, last) => {
      const id = last?.chain;
      for (let i = 0; i < CAP; i++) {
        const r = recs[i];
        if (r.state === GHOST && r.chain === id) { r.flare = 1; r.t = Math.min(r.t, 0.4); }
      }
      for (let i = 0; i < STREAKS; i++) if (streaks[i].on && streaks[i].chain === id) streaks[i].flash = 1;
    }),
  ];

  /** Brightness of a record this frame (0..). */
  function level(r) {
    if (r.state === LIVE) return r.born;
    if (r.state === GHOST) return 0.32 * Math.exp(-r.t * 1.1) + 1.3 * r.flare;
    if (r.state === FADE) return r.born * Math.max(0, 1 - r.t / 1.3);
    return 0;
  }

  function update(frame) {
    const ex = sim.extras;
    if (!ex) return;
    frameId++;
    const dt = frame.dtRaw > 0.1 ? 0.1 : frame.dtRaw;
    const wdt = frame.wdt;
    const t = frame.time;
    const cam = frame.camera.position;
    const bd = sim.boat.d;
    const ahead = bd + Math.min(ctx.quality.drawDistance, 330) / ctx.S;

    for (const w of ex.wisps) {
      if (w.taken || w.d > ahead) continue;
      let r = byWisp.get(w);
      if (!r) r = alloc(w);
      if (r) r.seen = frameId;
    }

    const night = env.night, day = env.daylight;
    const coreK = ctx.quality.mobile ? 1.5 : 2.2 + 2.8 * day;            // HDR core (blooms a little)
    const glowK = (0.55 + 0.45 * day) * (ctx.quality.mobile ? .68 : 1);
    const poolK = 0.08 + 0.32 * night + 0.1 * env.dusk;
    // Halo colour: cool spirit blue at night, pale gold by day (reads against the bright water).
    const hr = SR + (1.0 - SR) * day, hg = SG + (0.86 - SG) * day, hb = SB + (0.55 - SB) * day;
    const bf = ctx.boat.forward;
    const bx = ctx.boat.position.x + bf.x * 1.7, by = ctx.boat.position.y + 0.55, bz = ctx.boat.position.z + bf.z * 1.7;

    // State and positions.
    for (let i = 0; i < CAP; i++) {
      const r = recs[i];
      if (!r.state) continue;
      if (r.state === LIVE && r.seen !== frameId) { r.state = FADE; r.t = 0; if (r.w) byWisp.delete(r.w); r.w = null; }
      r.t += r.state === LIVE ? wdt : dt;
      if (r.state === LIVE) r.born = Math.min(1, r.born + dt * 0.8);
      if (r.state === GHOST) r.flare = Math.max(0, r.flare - dt * 0.7);
      if ((r.state === GHOST && r.t > 4 && r.flare <= 0) || (r.state === FADE && r.t > 1.3)) { freeRec(r); continue; }
      const isNext = r.state === LIVE && (!r.prev || r.prev.state !== LIVE);
      r.alive += ((isNext ? 1 : 0) - r.alive) * Math.min(1, dt * 3);
      r.wy = water.heightAt(r.x, r.z);
      let y = r.wy * 0.7 + HOVER + 0.07 * Math.sin(t * 1.7 + r.ph) + 0.03 * Math.sin(t * 3.3 + r.ph * 2.1);
      if (r.state === GHOST) y += r.t * 0.12 + (1 - r.flare) * r.flare * 1.2;
      if (r.state === FADE) y -= r.t * 0.18;
      r.y = y;
      r.vis = level(r);
    }

    let n = 0;
    for (let i = 0; i < CAP; i++) {
      const r = recs[i];
      if (!r.state || r.vis < 0.003) continue;
      const dx = r.x - cam.x, dz = r.z - cam.z;
      const dist = Math.sqrt(dx * dx + dz * dz + (r.y - cam.y) * (r.y - cam.y));
      const grow = Math.max(1, dist * (ctx.quality.mobile ? .045 : .03)); // keep a minimum size on screen far away
      const v = r.vis * Math.min(1, Math.max(0, (dist - 0.6) / 2.4));
      if (v < 0.003) continue;
      const al = r.alive;
      const pulse = ctx.quality.mobile ? .5 : 0.5 + 0.5 * Math.sin(t * 4.2 + r.ph * 3);
      const k = v * (1 + al * (0.35 + 0.45 * pulse));
      if (r.state === LIVE || r.state === FADE) {
        const s = (0.07 + 0.025 * al * pulse) * Math.min(1.6, 0.75 + 0.25 * grow) * (0.6 + 0.4 * v);
        m4.makeScale(s, s * 1.15, s);
        m4.setPosition(r.x, r.y, r.z);
        mesh.setMatrixAt(n, m4);
        col.setRGB(CR * coreK * k, CG * coreK * k, CB * coreK * k);
        mesh.setColorAt(n, col);
        n++;
      }
      const g = glowK * k;
      glow.add(r.x, r.y, r.z, 0.3 * grow, 0.3 * grow, hr * 0.9 * g + 0.25 * g, hg * 0.9 * g + 0.25 * g, hb * 0.9 * g + 0.25 * g, 1, GLOW, 0, 0, 1);
      glow.add(r.x, r.y, r.z, 1.25 * grow, 1.25 * grow, hr * 0.11 * g, hg * 0.11 * g, hb * 0.11 * g, 1, GLOW);
      const wy = r.wy + 0.03;
      const pk = poolK * k * (r.state === GHOST ? 0.5 : 1);
      glow.add(r.x, wy, r.z, 1.0, 1.0, hr * pk, hg * pk, hb * pk, 1, POOL, r.ph);
      const rk = (0.025 + 0.4 * night + 0.1 * env.dusk) * k;
      glow.add(r.x, wy, r.z, 0.16 + 0.004 * dist, Math.min(2 + 4 * night, 1.2 + dist * 0.05), hr * rk + 0.1 * rk, hg * rk + 0.1 * rk, hb * rk + 0.1 * rk, 1, REFL);
      if (r.flare > 0.01) {
        const f = r.flare;
        glow.add(r.x, r.y - 0.4, r.z, 0.35 * grow, 3.2, hr * 0.5 * f, hg * 0.5 * f, hb * 0.5 * f, 1, SHAFT, 0, r.ph);
      }
      if (al > 0.02 && r.state === LIVE) {
        // The next light: a faint column, motes circling it and a breathing pool.
        const a = al * v;
        const sk = a * (0.18 + 0.22 * day);
        glow.add(r.x, r.wy, r.z, 0.3 * grow, 2.2 + grow, hr * sk, hg * sk, hb * sk, 1, SHAFT, 0, r.ph);
        for (let m = 0; m < 3; m++) {
          const ang = t * (1.6 + m * 0.35) + m * 2.094 + r.ph;
          const rad = 0.22 + 0.06 * Math.sin(t * 2 + m);
          glow.add(r.x + Math.cos(ang) * rad, r.y + 0.1 * Math.sin(ang * 1.3 + m), r.z + Math.sin(ang) * rad,
            0.05 * grow, 0.05 * grow, 1.2 * a * glowK, 1.6 * a * glowK, 1.8 * a * glowK, 1, MOTE);
        }
        const br = ctx.quality.mobile ? .4 : (t * 0.6 + r.ph) % 1;
        const pa = a * (1 - br) * (0.15 + 0.35 * night);
        glow.add(r.x, wy, r.z, 0.5 + br * 2.2, 0.5 + br * 2.2, hr * pa, hg * pa, hb * pa, 1, POOL, r.ph);
      }
      // Thread to the next light of the chain, with motes drifting along it.
      const o = r.next;
      if (o && o.state && o.vis > 0.003) {
        const lk = Math.min(v, o.vis) * (r.state === LIVE && o.state === LIVE ? 1 : 0.8) * glowK;
        const fl = Math.max(r.flare, o.flare);
        const b = lk * (0.55 + 0.6 * day + 1.5 * fl);
        glow.addBeam(r.x, r.y, r.z, o.x, o.y, o.z, 0.014, hr * b, hg * b, hb * b, 1, r.ph, 7 + 8 * fl);
        for (let m = 0; m < 2; m++) {
          const u = (t * 0.22 + m * 0.5 + r.ph * 0.159) % 1;
          const mx = r.x + (o.x - r.x) * u, mz = r.z + (o.z - r.z) * u;
          const my = r.y + (o.y - r.y) * u + 0.06 * Math.sin(t * 2.3 + m * 3 + r.ph) - 0.05 * Math.sin(Math.PI * u);
          const ma = lk * Math.sin(Math.PI * u) * 0.9;
          glow.add(mx, my, mz, 0.045 * grow, 0.045 * grow, hr * ma + 0.2 * ma, hg * ma + 0.2 * ma, hb * ma + 0.2 * ma, 1, MOTE);
        }
      }
    }

    // Gathered lights streak to the boat.
    for (let i = 0; i < STREAKS; i++) {
      const s = streaks[i];
      if (!s.on) continue;
      s.t += dt;
      const D = 0.42;
      const u = Math.min(1, s.t / D);
      const e = u * u * (3 - 2 * u) * 0.4 + u * u * 0.6;
      const tu = Math.max(0, u - 0.22), te = tu * tu * (3 - 2 * tu) * 0.4 + tu * tu * 0.6;
      const px = s.x + (bx - s.x) * e, py = s.y + (by - s.y) * e + Math.sin(Math.PI * u) * 0.45, pz = s.z + (bz - s.z) * e;
      const qx = s.x + (bx - s.x) * te, qy = s.y + (by - s.y) * te + Math.sin(Math.PI * tu) * 0.45, qz = s.z + (bz - s.z) * te;
      const cdx = px - cam.x, cdy = py - cam.y, cdz = pz - cam.z;
      const kc = Math.min(1, Math.max(0.12, (Math.sqrt(cdx * cdx + cdy * cdy + cdz * cdz) - 0.8) / 3));
      const k = (1 - 0.5 * u) * glowK * (1 + s.flash) * kc;
      if (u < 1) {
        glow.addBeam(qx, qy, qz, px, py, pz, 0.03, (SR + 0.5) * 1.2 * k, (SG + 0.5) * 1.2 * k, (SB + 0.5) * 1.2 * k, 1, 0, 1);
        glow.add(px, py, pz, 0.32, 0.32, (SR + 0.3) * 1.0 * k, (SG + 0.3) * 1.0 * k, (SB + 0.3) * 1.0 * k, 1, GLOW, 0, 0, 1);
        if (n < CAP) {
          const sc = 0.07 * (1 - 0.5 * u);
          m4.makeScale(sc, sc, sc);
          m4.setPosition(px, py, pz);
          mesh.setMatrixAt(n, m4);
          col.setRGB(CR * coreK, CG * coreK, CB * coreK);
          mesh.setColorAt(n, col);
          n++;
        }
      } else {
        const f = 1 - (s.t - D) / 0.25;
        if (f <= 0) { s.on = false; continue; }
        glow.add(bx, by, bz, 0.8, 0.8, SR * 0.45 * f * k, SG * 0.45 * f * k, SB * 0.45 * f * k, 1, GLOW);
      }
    }

    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }

  function reset() {
    for (let i = 0; i < CAP; i++) if (recs[i].state) freeRec(recs[i]);
    byWisp.clear();
    for (const s of streaks) s.on = false;
    mesh.count = 0;
  }

  return {
    update, reset,
    dispose() { for (const f of offs) f?.(); ctx.scene.remove(mesh); geo.dispose(); mat.dispose(); },
  };
}
