// Arched red-lacquer footbridges (taiko-bashi) at the sim's bridge slots. Stone abutments at both
// shores carry a laminated arch rib; the deck humps over the water (>= 3 m clearance across the
// navigable width) and steps down to the banks. Railings with bronze giboshi, paper lanterns on
// the end posts. Only the nearest one or two exist at a time.
import * as THREE from 'three';
import { box, boxUV, place, paint, merge, cyl, beam } from './util.js';
import { getMaterials, updateArchGlow } from './materials.js';
import { GLOW } from './glow.js';

const DECK_W = 2.3; // across the deck
const HALF = DECK_W / 2;
const PLANK_T = 0.07;

/** Sweep a rectangular section along the deck curve f(s) between s0 and s1 at lateral offset w. */
function sweep(f, s0, s1, w, bw, bh, top = 0, step = 0.35) {
  const n = Math.max(2, Math.ceil(Math.abs(s1 - s0) / step));
  const pos = [], nor = [], uv = [], idx = [];
  const ring = [];
  let len = 0, px = 0, py = 0;
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * (i / n);
    const y = f(s) + top;
    const e = 0.02, dy = (f(s + e) - f(s - e)) / (2 * e);
    const inv = 1 / Math.hypot(1, dy);
    const nx = -dy * inv, ny = inv; // section "up"
    if (i) len += Math.hypot(s - px, y - py);
    px = s; py = y;
    ring.push({ s, y, nx, ny, len });
  }
  // four faces: top, bottom, outer, inner
  const faces = [
    [[1, -1], [1, 1], [0, 1, 0]], // top (normal = up)
    [[-1, 1], [-1, -1], [0, -1, 0]],
    [[-1, 1], [1, 1], [0, 0, 1]], // +w side
    [[1, -1], [-1, -1], [0, 0, -1]],
  ];
  for (const [a, b, fn] of faces) {
    const base = pos.length / 3;
    for (const r of ring) {
      for (const [hv, wv] of [a, b]) {
        const off = hv * bh / 2 - bh / 2; // top of the section at curve + top
        pos.push(r.s + r.nx * off, r.y + r.ny * off, w + wv * bw / 2);
        const isUp = fn[1] !== 0;
        nor.push(isUp ? r.nx * fn[1] : 0, isUp ? r.ny * fn[1] : 0, fn[2]);
        uv.push(r.len, (hv + wv) * 0.25 * (bw + bh));
      }
    }
    for (let i = 0; i < ring.length - 1; i++) {
      const p = base + i * 2;
      idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // Fix winding per face by checking the first triangle against its normal.
  fixWinding(g);
  return g;
}

function fixWinding(g) {
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), cr = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let t = 0; t < ix.length; t += 3) {
    a.fromBufferAttribute(p, ix[t]); b.fromBufferAttribute(p, ix[t + 1]); c.fromBufferAttribute(p, ix[t + 2]);
    cr.subVectors(b, a).cross(c.sub(a));
    nn.fromBufferAttribute(n, ix[t]);
    if (cr.dot(nn) < 0) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; }
  }
}

/** Onion-shaped bronze cap. */
function giboshi(x, y, z, s = 1) {
  const pts = [[0.085, 0], [0.085, 0.03], [0.06, 0.04], [0.06, 0.07], [0.09, 0.1], [0.1, 0.15], [0.085, 0.2], [0.05, 0.25], [0.02, 0.29], [0.006, 0.33], [0, 0.34]]
    .map(([r, h]) => new THREE.Vector2(r * s, h * s));
  const g = new THREE.LatheGeometry(pts, 14);
  g.translate(x, y, z);
  return g;
}

/** Round paper lantern (chochin) hanging at (x, y, z): ribbed body, dark caps, bracket hook. */
function chochin(x, y, z) {
  const parts = [];
  const prof = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, r = 0.17 * Math.sin(Math.PI * (0.12 + 0.76 * t)) * (1 + 0.04 * Math.cos(t * Math.PI * 20));
    prof.push(new THREE.Vector2(r, -0.24 + t * 0.48));
  }
  const body = new THREE.LatheGeometry(prof, 16);
  body.translate(x, y, z);
  paint(body, 0.85, 0.55, 0.32, 1);
  const col = body.attributes.color;
  for (let i = 0; i < col.count; i++) {
    const yy = body.attributes.position.getY(i) - y;
    if (Math.abs(yy) < 0.06) col.setXYZ(i, 0.62, 0.08, 0.05); // red band
  }
  parts.push(body);
  parts.push(paint(cyl(0.085, 0.085, 0.05, 12, x, y + 0.255, z), 0.04, 0.035, 0.03, 0));
  parts.push(paint(cyl(0.085, 0.085, 0.05, 12, x, y - 0.255, z), 0.04, 0.035, 0.03, 0));
  parts.push(paint(cyl(0.006, 0.006, 0.12, 4, x, y + 0.34, z), 0.04, 0.035, 0.03, 0));
  return parts;
}

/**
 * Build the bridge for one slot. Returns { group, lamps: [Vector3] (world), dispose }.
 */
export function buildBridge(ctx, d) {
  const { riverGeo, coords } = ctx;
  const M = getMaterials(ctx);
  const z0 = coords.wz(d);
  const cx = riverGeo.riverCenter(z0);
  const tan = riverGeo.riverTangent(z0, new THREE.Vector2());
  const A = new THREE.Vector2(-tan.y, tan.x); // across, towards +X
  const T = tan; // downstream
  const world = (s, w, out) => out.set(cx + A.x * s - T.x * w, z0 + A.y * s - T.y * w);
  const wv = new THREE.Vector2();
  const ground = (s, w = 0) => { world(s, w, wv); return riverGeo.terrainHeight(wv.x, wv.y); };
  const shore = (s, w = 0) => { world(s, w, wv); return riverGeo.shoreDistance(wv.x, wv.y); };

  // Shore crossings along the axis (worst case over the deck width).
  const find = (dir) => {
    let s = 0;
    while (s < 40 && Math.max(shore(dir * s, -HALF), shore(dir * s, HALF)) < 0) s += 0.25;
    let lo = s - 0.25, hi = s;
    for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (Math.max(shore(dir * m, -HALF), shore(dir * m, HALF)) < 0) lo = m; else hi = m; }
    return hi;
  };
  const sR = find(1), sL = -find(-1);
  const s0 = (sR + sL) / 2, W = (sR - sL) / 2;
  const Yab = 3.75; // deck top over the abutment faces
  const rise = 0.6 + 0.045 * W;
  const Ytop = Yab + rise;
  const k = rise / (W * W);
  const slopeW = 2 * k * W;
  // Land ends (per side): Hermite from the abutment to the ground.
  const sideEnd = (dir) => {
    const sF = dir > 0 ? sR : sL;
    let E = 0, yE = 0;
    for (let L = 4.5; L < 14; L += 0.25) {
      const g = Math.max(ground(sF + dir * L, -HALF), ground(sF + dir * L, HALF), ground(sF + dir * L, 0));
      yE = g + 0.22;
      E = L;
      if ((Yab - yE) / L < 0.4) break;
    }
    return { sF, L: E, yE };
  };
  const endR = sideEnd(1), endL = sideEnd(-1);
  const deckY = (s) => {
    const x = s - s0;
    if (Math.abs(x) <= W) return Ytop - k * x * x;
    const e = x > 0 ? endR : endL;
    const t = Math.min(1, (Math.abs(x) - W) / e.L);
    // Hermite: p0 = Yab, m0 = -slopeW * L, p1 = yE, m1 = -0.08 * L
    const L = e.L, h00 = 2 * t * t * t - 3 * t * t + 1, h10 = t * t * t - 2 * t * t + t, h01 = -2 * t * t * t + 3 * t * t, h11 = t * t * t - t * t;
    return h00 * Yab + h10 * (-slopeW * L) + h01 * e.yE + h11 * (-0.1 * L);
  };
  const sA = sL - endL.L, sB = sR + endR.L; // deck ends

  const G = { lacquer: [], deck: [], dark: [], stone: [], bronze: [], lamp: [] };

  /* ---------- deck planks ---------- */
  for (let s = sA + 0.12; s < sB - 0.1; s += 0.235) {
    const y = deckY(s), dy = (deckY(s + 0.05) - deckY(s - 0.05)) / 0.1;
    const g = box(0.22, PLANK_T, DECK_W - 0.04, s, y - PLANK_T / 2, 0, 0, 0, Math.atan(dy), 1);
    G.deck.push(g);
    // Stair cleats where the deck is steep.
    if (Math.abs(dy) > 0.2) G.dark.push(box(0.05, 0.04, DECK_W - 0.3, s + 0.08 * Math.sign(-dy), y + 0.02, 0, 0, 0, Math.atan(dy)));
  }
  /* ---------- girders, fascia, rails ---------- */
  for (const side of [-1, 1]) {
    G.lacquer.push(sweep(deckY, sA, sB, side * (HALF - 0.25), 0.16, 0.34, -PLANK_T));
    G.lacquer.push(sweep(deckY, sA, sB, side * (HALF + 0.03), 0.06, 0.3, -0.02));
    G.lacquer.push(sweep(deckY, sA + 0.1, sB - 0.1, side * (HALF - 0.05), 0.11, 0.07, 0.95)); // kasagi top rail
    G.lacquer.push(sweep(deckY, sA + 0.1, sB - 0.1, side * (HALF - 0.05), 0.06, 0.06, 0.55));
    G.lacquer.push(sweep(deckY, sA + 0.1, sB - 0.1, side * (HALF - 0.05), 0.07, 0.08, 0.16));
  }
  // Arch ribs under the water span, springing from the abutment faces.
  const ribSpring = 2.85, ribCrown = Ytop - PLANK_T - 0.34 - 0.02;
  const ribY = (s) => { const x = (s - s0) / W; return ribSpring + (ribCrown - ribSpring) * (1 - x * x); };
  for (const side of [-1, 1]) {
    G.lacquer.push(sweep(ribY, sL + 0.05, sR - 0.05, side * (HALF - 0.25), 0.2, 0.3, 0.3, 0.3));
    // Spandrel struts between rib and girder.
    for (let s = sL + 0.9; s < sR - 0.6; s += 1.15) {
      const yb = ribY(s), yt = deckY(s) - PLANK_T - 0.34;
      if (yt - yb > 0.08) G.lacquer.push(box(0.12, yt - yb + 0.04, 0.14, s, (yt + yb) / 2, side * (HALF - 0.25)));
    }
  }
  // Cross beams and X bracing under the deck (what you see from the boat).
  let prev = null;
  for (let s = sA + 0.5; s < sB - 0.3; s += 1.15) {
    const y = deckY(s) - PLANK_T - 0.34 - 0.07;
    G.dark.push(box(0.14, 0.14, DECK_W - 0.2, s, y, 0, 0, 0, 0));
    const over = s > sL && s < sR;
    if (over) {
      const yr = ribY(s) + 0.05;
      G.dark.push(box(0.12, 0.12, DECK_W - 0.5, s, yr, 0));
      if (prev) {
        const w = HALF - 0.3;
        G.dark.push(beam(prev.s, prev.y, -w, s, y, w, 0.07, 0.07, 1));
        G.dark.push(beam(prev.s, prev.y, w, s, y, -w, 0.07, 0.07, 1));
      }
      prev = { s, y };
    } else prev = null;
  }
  // Bell hanger under the crown at the river centre (s = 0): a beam between the ribs and a ring.
  const hangY = ribY(0) - 0.13;
  G.dark.push(box(0.16, 0.14, DECK_W - 0.36, 0, ribY(0) - 0.05, 0));
  G.bronze.push(place(new THREE.TorusGeometry(0.045, 0.012, 6, 14), 0, hangY + 0.03, 0, 0, 0, 0));
  /* ---------- posts, giboshi, lanterns ---------- */
  const lampsLocal = [];
  const post = (s, side, main) => {
    const yb = deckY(s) - 0.05, h = main ? 1.18 : 1.02;
    const w = side * (HALF - 0.05);
    const sz = main ? 0.15 : 0.1;
    G.lacquer.push(box(sz, h, sz, s, yb + h / 2, w));
    if (main) {
      G.bronze.push(giboshi(s, yb + h, w, 1));
      G.bronze.push(cyl(0.095, 0.095, 0.04, 12, s, yb + h - 0.05, w));
    } else G.dark.push(box(sz + 0.02, 0.03, sz + 0.02, s, yb + h + 0.015, w));
  };
  const mainAt = [sA + 0.12, sL + 0.2, s0, sR - 0.2, sB - 0.12];
  for (const side of [-1, 1]) {
    for (const s of mainAt) post(s, side, true);
    for (let s = sA + 0.12; s < sB; s += 1.5) if (!mainAt.some((m) => Math.abs(m - s) < 0.7)) post(s, side, false);
  }
  for (const [s, dir] of [[sA + 0.12, -1], [sB - 0.12, 1]]) {
    for (const side of [-1, 1]) {
      const yb = deckY(s) - 0.05;
      const w = side * (HALF + 0.32);
      // Bracket arm from the post outwards, lantern hanging under it.
      G.dark.push(box(0.05, 0.05, 0.42, s, yb + 1.0, side * (HALF + 0.14)));
      G.dark.push(box(0.03, 0.12, 0.03, s, yb + 0.93, w));
      const parts = chochin(s, yb + 0.6, w);
      G.lamp.push(...parts);
      lampsLocal.push(new THREE.Vector3(s, yb + 0.6, w));
      void dir;
    }
  }
  /* ---------- land supports and abutments ---------- */
  for (const e of [endL, endR]) {
    const dir = e === endR ? 1 : -1;
    // Battered stone abutment: profile in (s, y), extruded across the deck.
    const sF = e.sF;
    const back = sF + dir * 2.6;
    const topF = deckY(sF) - PLANK_T - 0.36, topB = deckY(back) - PLANK_T - 0.36;
    const bottom = Math.min(ground(sF - dir * 0.3), ground(back)) - 0.8;
    const shape = new THREE.Shape();
    const pts = [[sF - dir * 0.3, bottom], [sF + dir * 0.12, topF], [back, topB], [back, bottom]];
    if (dir < 0) pts.reverse();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    const ab = new THREE.ExtrudeGeometry(shape, { depth: DECK_W + 0.7, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1, steps: 1 });
    ab.translate(0, 0, -(DECK_W + 0.7) / 2);
    ab.deleteAttribute('uv');
    ab.computeVertexNormals();
    G.stone.push(boxUV(ab, 0.5));
    // Coping stones along the top edge of the face.
    G.stone.push(box(0.34, 0.18, DECK_W + 0.9, sF + dir * 0.12, topF + 0.02, 0, 0, 0, 0, 0.5));
    // Wing walls into the bank.
    for (const side of [-1, 1]) {
      const wl = box(2.2, Math.max(0.6, topB - bottom) * 0.6, 0.35, back + dir * 0.9, bottom + Math.max(0.6, topB - bottom) * 0.3, side * (HALF + 0.55), 0, 0, 0, 0.5);
      G.stone.push(wl);
    }
    // Wooden legs from the deck down to stone footings over the land.
    for (let s = back + dir * 1.1; dir * (s - (dir > 0 ? sB : sA)) < -0.6; s += dir * 1.6) {
      for (const side of [-1, 1]) {
        const w = side * (HALF - 0.25);
        const yt = deckY(s) - PLANK_T - 0.34;
        const yg = ground(s, w);
        if (yt - yg < 0.1) continue;
        G.lacquer.push(box(0.16, yt - yg + 0.1, 0.16, s, (yt + yg) / 2, w));
        G.stone.push(box(0.36, 0.3, 0.36, s, yg + 0.05, w, 0, 0.3, 0, 0.5));
      }
    }
    // Stone landing slab at the deck end.
    const sEnd = dir > 0 ? sB : sA;
    const ye = deckY(sEnd);
    const gE = ground(sEnd + dir * 0.6);
    G.stone.push(box(1.3, Math.max(0.25, ye - gE + 0.35), DECK_W + 0.5, sEnd + dir * 0.55, (ye + gE - 0.35) / 2 - 0.02, 0, 0, 0, 0, 0.5));
  }

  /* ---------- assemble ---------- */
  const group = new THREE.Group();
  group.name = 'riverObjects.bridge';
  // Local (s, y, w) -> world: X axis = A, Z axis = -T.
  const mtx = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(A.x, 0, A.y), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-T.x, 0, -T.y));
  mtx.setPosition(cx, 0, z0);
  const geos = [];
  for (const [key, list] of Object.entries(G)) {
    if (!list.length) continue;
    const keep = key === 'lamp' ? ['position', 'normal', 'color', 'aGlow'] : ['position', 'normal', 'uv'];
    for (const g of list) if (!g.attributes.uv && keep.includes('uv')) boxUV(g, 1);
    const geo = merge(list, keep);
    geo.applyMatrix4(mtx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, M[key]);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = 'bridge.' + key;
    group.add(mesh);
    geos.push(geo);
  }
  const lamps = lampsLocal.map((p) => p.applyMatrix4(mtx));
  const bell = {
    pos: new THREE.Vector3(0, hangY, 0).applyMatrix4(mtx),
    /** Swing axis (across the river) and downstream direction, world. */
    axis: new THREE.Vector3(A.x, 0, A.y).normalize(),
    down: new THREE.Vector3(T.x, 0, T.y).normalize(),
  };
  return {
    group, lamps, bell, sR, sL, W, Ytop,
    dispose() { for (const g of geos) g.dispose(); },
  };
}

export function createBridges(ctx, glow) {
  const { sim, river, S, env } = ctx;
  const live = new Map(); // slot -> bridge
  let version = river.riverParams.version;

  function clear() {
    for (const b of live.values()) { ctx.scene.remove(b.group); b.dispose(); }
    live.clear();
  }

  function update() {
    if (river.riverParams.version !== version) { version = river.riverParams.version; clear(); }
    const bd = sim.boat.d;
    const ahead = ctx.quality.drawDistance / S + 800, behind = 1200;
    const near = Math.round((bd - river.firstBridgeD) / river.bridgeSpacing);
    let built = false;
    for (const [slot, b] of live) {
      const d = river.bridgeDistance(slot);
      if (d < bd - behind - 200 || d > bd + ahead + 600) { ctx.scene.remove(b.group); b.dispose(); live.delete(slot); }
    }
    for (let slot = Math.max(0, near - 1); slot <= near + 1; slot++) {
      const d = river.bridgeDistance(slot);
      if (d < bd - behind || d > bd + ahead || live.has(slot) || built) continue;
      if (sim.level && d > sim.level.length - 300) continue; // nothing past the journey's end
      const b = buildBridge(ctx, d);
      ctx.scene.add(b.group);
      live.set(slot, b);
      built = true;
    }
    const lit = updateArchGlow(env);
    if (lit > 0.02) {
      for (const b of live.values()) for (const p of b.lamps) {
        glow.add(p.x, p.y, p.z, 0.6, 0.6, 2.2 * lit, 1.1 * lit, 0.45 * lit, 1, GLOW, 0, 0, 0.5);
        glow.add(p.x, p.y, p.z, 2.4, 2.4, 0.3 * lit, 0.14 * lit, 0.05 * lit, 1, GLOW);
      }
    }
  }

  return {
    update, reset: clear, dispose: clear,
    /** Live bridges (slot -> { group, lamps, ... }). */
    live,
  };
}

void place;
