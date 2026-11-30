// The journey's end on the RIGHT bank: a wooden pier with mooring posts, stone steps up the
// bank, a torii, two stone lanterns, a small tea pavilion with a curved tiled roof and a noren,
// two cherry trees in bloom and a string of prayer flags. Built on reset when sim.level is set.
import * as THREE from 'three';
import { box, boxUV, cyl, paint, merge, place, rng, canvas, canvasTexture } from './util.js';
import { getMaterials, updateArchGlow } from './materials.js';
import { patchMaterial } from './patch.js';
import { GLOW } from './glow.js';

const srgb = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
const BARK = srgb(0.24, 0.18, 0.16);
const FLAGS = [srgb(0.2, 0.35, 0.7), srgb(0.95, 0.95, 0.9), srgb(0.75, 0.15, 0.12), srgb(0.25, 0.55, 0.3), srgb(0.95, 0.78, 0.2)];

/** Cylinder between two points (tapered). */
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0);
function limb(a, b, r0, r1, seg = 7) {
  _a.copy(a); _b.copy(b);
  const len = _a.distanceTo(_b);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  _q.setFromUnitVectors(_y, _d.subVectors(_b, _a).normalize());
  g.applyQuaternion(_q);
  g.translate(_a.x, _a.y, _a.z);
  return g;
}

function blossomTexture() {
  const S = 256;
  const { c, g } = canvas(S);
  const R = rng(31);
  for (let i = 0; i < 70; i++) {
    const x = 20 + R() * (S - 40), y = 20 + R() * (S - 40);
    const dx = x - S / 2, dy = y - S / 2;
    if (dx * dx + dy * dy > (S * 0.46) ** 2) continue;
    const r = 9 + R() * 9, rot = R() * 6;
    const pale = R();
    for (let p = 0; p < 5; p++) {
      const a = rot + p * 1.2566;
      g.save(); g.translate(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55); g.rotate(a);
      const gr = g.createRadialGradient(-r * 0.4, 0, 1, 0, 0, r * 0.7);
      gr.addColorStop(0, pale > 0.5 ? '#f3a6c0' : '#e98aab');
      gr.addColorStop(1, pale > 0.5 ? '#fff1f5' : '#fbd3e0');
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(0, 0, r * 0.62, r * 0.45, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    g.fillStyle = '#c2406a'; g.beginPath(); g.arc(x, y, r * 0.18, 0, 7); g.fill();
  }
  return canvasTexture(c, { repeat: false });
}

/** A cherry tree at (x, y, z): returns { bark: [...geo], cards: geo } in local space. */
function cherry(x, y, z, seed, h = 4.2) {
  const R = rng(seed);
  const bark = [], tips = [];
  const grow = (a, dir, len, r, depth) => {
    const b = a.clone().addScaledVector(dir, len);
    bark.push(limb(a, b, r, r * 0.68, depth > 1 ? 7 : 5));
    if (depth === 0) { tips.push(b); return; }
    const n = depth > 2 ? 3 : 2 + (R() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const d2 = dir.clone();
      d2.x += (R() - 0.5) * 1.4; d2.z += (R() - 0.5) * 1.4; d2.y += 0.25 - depth * 0.05 - R() * 0.25;
      d2.normalize();
      grow(b, d2, len * (0.62 + R() * 0.2), r * 0.62, depth - 1);
    }
    if (depth <= 2) tips.push(b);
  };
  const base = new THREE.Vector3(x, y - 0.2, z);
  const trunkDir = new THREE.Vector3((R() - 0.5) * 0.3, 1, (R() - 0.5) * 0.3).normalize();
  grow(base, trunkDir, h * 0.38, 0.17, 3);
  const pos = [], uv = [], idx = [];
  for (const t of tips) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const c = new THREE.Vector3(t.x + (R() - 0.5) * 1.3, t.y + (R() - 0.3) * 0.8, t.z + (R() - 0.5) * 1.3);
      const s = 0.45 + R() * 0.4;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6));
      const v0 = pos.length / 3;
      for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = new THREE.Vector3(u * s, w * s, 0).applyQuaternion(q).add(c);
        pos.push(p.x, p.y, p.z); uv.push((u + 1) / 2, (w + 1) / 2);
      }
      idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
    }
  }
  const cards = new THREE.BufferGeometry();
  cards.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cards.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  cards.setIndex(idx);
  // Normals point away from the crown centre: soft, volumetric shading on the cards.
  const ctr = new THREE.Vector3(x, y + h * 0.75, z);
  const nor = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    _d.set(pos[i] - ctr.x, (pos[i + 1] - ctr.y) * 0.7 + 0.6, pos[i + 2] - ctr.z).normalize();
    nor[i] = _d.x; nor[i + 1] = _d.y; nor[i + 2] = _d.z;
  }
  cards.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return { bark, cards };
}

/** Curved hipped roof over a (2a x 2b) eave rectangle, ridge along w. Returns { top, under, ridge }. */
function roof(cs, cw, eaveY, a, b, H) {
  const NU = 30, NV = 24;
  const P = (i, j, off) => {
    const w = -a + (2 * a * i) / NU, s = -b + (2 * b * j) / NV;
    const d = Math.max(0, Math.min((a - Math.abs(w)) / b, (b - Math.abs(s)) / b));
    const lift = 0.3 * Math.pow(Math.abs(w) / a, 6) * (1 - d) * (1 - d) + 0.18 * Math.pow(Math.abs(s) / b, 6) * (1 - d) * (1 - d);
    const y = eaveY + H * (0.3 * d + 0.7 * d * d) + lift + off;
    return [cs + s, y, cw + w, d];
  };
  const mk = (off, flip) => {
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const [x, y, z, d] = P(i, j, off);
      pos.push(x, y, z);
      uv.push(z * 0.5, (1 - d) * b * 0.6 + (j > NV / 2 ? 0 : 0.5));
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const p = j * (NU + 1) + i, q = p + NU + 1;
      if (flip) idx.push(p, p + 1, q, p + 1, q + 1, q); else idx.push(p, q, p + 1, p + 1, q, q + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const top = mk(0, false), under = mk(-0.14, true);
  // Fascia band around the edge.
  const pos = [], idx = [];
  const ring = [];
  for (let i = 0; i <= NU; i++) ring.push([i, 0]);
  for (let j = 1; j <= NV; j++) ring.push([NU, j]);
  for (let i = NU - 1; i >= 0; i--) ring.push([i, NV]);
  for (let j = NV - 1; j >= 1; j--) ring.push([0, j]);
  ring.push([0, 0]);
  for (const [i, j] of ring) { const t = P(i, j, 0), u = P(i, j, -0.16); pos.push(t[0], t[1], t[2], u[0], u[1], u[2]); }
  for (let k = 0; k < ring.length - 1; k++) { const p = k * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
  const fascia = new THREE.BufferGeometry();
  fascia.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fascia.setIndex(idx);
  fascia.computeVertexNormals();
  boxUV(fascia, 1);
  const ridge = box(0.28, 0.24, 2 * (a - b) + 0.5, cs, eaveY + H + 0.08, cw, 0, 0, 0, 1);
  const oni = [box(0.36, 0.42, 0.12, cs, eaveY + H + 0.2, cw + (a - b) + 0.28), box(0.36, 0.42, 0.12, cs, eaveY + H + 0.2, cw - (a - b) - 0.28)];
  return { top, under, fascia, ridge, oni };
}

function stoneLantern(G, s, y, w) {
  G.stone.push(box(0.62, 0.16, 0.62, s, y + 0.08, w, 0, 0, 0, 1));
  G.stone.push(cyl(0.12, 0.15, 0.85, 8, s, y + 0.58, w));
  G.stone.push(box(0.5, 0.12, 0.5, s, y + 1.06, w, 0, 0.785, 0, 1));
  // Fire box: stone corners with glowing paper windows.
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) G.stone.push(box(0.08, 0.32, 0.08, s + dx * 0.15, y + 1.28, w + dz * 0.15, 0, 0, 0, 1));
  G.lamp.push(paint(box(0.28, 0.28, 0.28, s, y + 1.28, w), 0.9, 0.75, 0.5, 1));
  const kasa = new THREE.ConeGeometry(0.5, 0.32, 4, 1);
  place(kasa, s, y + 1.6, w, 0, Math.PI / 4, 0);
  G.stone.push(boxUV(kasa, 1));
  G.stone.push(cyl(0.02, 0.08, 0.12, 8, s, y + 1.8, w));
  const hoju = new THREE.SphereGeometry(0.07, 10, 8);
  hoju.translate(s, y + 1.9, w);
  G.stone.push(hoju);
  return new THREE.Vector3(s, y + 1.28, w);
}

export function buildLanding(ctx, length) {
  const { river, riverGeo, coords } = ctx;
  const M = getMaterials(ctx);
  const LG = new river.LandingGeometry(length);
  const z0 = coords.wz(LG.pierD);
  const cx = riverGeo.riverCenter(z0);
  const tan = riverGeo.riverTangent(z0, new THREE.Vector2());
  const A = new THREE.Vector2(-tan.y, tan.x), T = tan;
  const wv = new THREE.Vector2();
  const world = (s, w) => wv.set(cx + A.x * s - T.x * w, z0 + A.y * s - T.y * w);
  const ground = (s, w = 0) => { world(s, w); return riverGeo.terrainHeight(wv.x, wv.y); };
  const sR = (LG.bankX - river.centerX(LG.pierD)) * ctx.S; // shore (sim definition)
  const reach = river.LandingGeometry.pierReach * ctx.S;
  const G = { deck: [], dark: [], lacquer: [], stone: [], tiles: [], plaster: [], noren: [], lamp: [], bark: [], bloom: [], flags: [] };

  /* ---------- pier ---------- */
  const deckY = 0.62, halfW = 0.68;
  const s0 = sR - reach, s1 = sR + 1.4;
  for (let s = s0 + 0.1; s < s1; s += 0.2) G.deck.push(box(0.18, 0.06, 2 * halfW, s, deckY - 0.03, 0, 0, 0, 0, 1));
  for (const side of [-1, 1]) {
    G.dark.push(box(s1 - s0, 0.16, 0.12, (s0 + s1) / 2, deckY - 0.14, side * (halfW - 0.12), 0, 0, 0, 1));
    G.dark.push(box(s1 - s0, 0.05, 0.05, (s0 + s1) / 2, deckY + 0.02, side * (halfW - 0.02), 0, 0, 0, 1));
  }
  const lamps = [];
  for (let s = s0 + 0.12, k = 0; s < sR + 0.6; s += 1.4, k++) {
    for (const side of [-1, 1]) {
      const w = side * (halfW - 0.1);
      const gb = Math.min(ground(s, w), -0.2) - 0.6;
      G.dark.push(cyl(0.08, 0.09, deckY - gb, 9, s, (deckY + gb) / 2 - 0.05, w));
    }
    G.dark.push(box(0.12, 0.12, 2 * halfW, s, deckY - 0.26, 0, 0, 0, 0, 1));
  }
  // Mooring posts with rope coils at the tip and on the boat side.
  for (const [s, w] of [[s0 + 0.15, -halfW + 0.08], [s0 + 0.15, halfW - 0.08], [s0 + 2.0, -halfW + 0.08]]) {
    const gb = Math.min(ground(s, w), -0.2) - 0.5;
    G.dark.push(cyl(0.1, 0.11, 1.25 - gb, 10, s, (1.25 + gb) / 2, w));
    G.dark.push(cyl(0.12, 0.12, 0.05, 10, s, 1.27, w));
    for (let r = 0; r < 3; r++) {
      const t = new THREE.TorusGeometry(0.13, 0.025, 6, 16);
      t.rotateX(Math.PI / 2); t.translate(s, 0.85 + r * 0.05, w);
      G.flags.push(paint(t, 0.32, 0.24, 0.13, 0));
    }
  }
  /* ---------- steps up the bank ---------- */
  const R = rng(length | 0);
  let lastTop = deckY;
  for (let s = s1 + 0.25; s < sR + 12.0; s += 0.62) {
    const gy = Math.max(ground(s, -0.5), ground(s, 0.5), ground(s, 0));
    const top = Math.max(gy + 0.1, lastTop - 0.02);
    const hgt = top - Math.min(ground(s, -0.6), ground(s, 0.6)) + 0.35;
    G.stone.push(box(0.6 + R() * 0.06, hgt, 1.5 + R() * 0.2, s, top - hgt / 2, (R() - 0.5) * 0.12, 0, (R() - 0.5) * 0.08, 0, 1));
    lastTop = top;
  }
  /* ---------- plinth, pavilion ---------- */
  const pc = sR + 15.5, pw = 0; // beyond the cinematic orbit (<= 13 m from the boat)
  let pTop = -1e9, pBot = 1e9;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const g = ground(pc + i * 3, pw + j * 3.4); pTop = Math.max(pTop, g); pBot = Math.min(pBot, g); }
  pTop += 0.35; pBot -= 0.4;
  G.stone.push(box(6.6, pTop - pBot, 7.6, pc, (pTop + pBot) / 2, pw, 0, 0, 0, 0.5));
  // Front steps of the plinth.
  for (let k = 0; k < 3; k++) {
    const h = (pTop - lastTop) * (k + 1) / 3;
    if (h > 0.05) G.stone.push(box(0.45, h + 0.3, 2.0, pc - 3.3 - 0.45 * (2 - k) - 0.22, lastTop + h - (h + 0.3) / 2, pw, 0, 0, 0, 1));
  }
  const fl = pTop + 0.5; // floor
  G.dark.push(box(3.6, 0.5, 4.6, pc + 0.15, pTop + 0.25, pw, 0, 0, 0, 1));
  for (let s = pc - 2.25; s < pc - 1.6; s += 0.16) G.deck.push(box(0.15, 0.05, 4.6, s, fl - 0.1, pw, 0, 0, 0, 1)); // veranda
  G.deck.push(box(3.4, 0.04, 4.4, pc + 0.15, fl + 0.02, pw, 0, 0, 0, 1));
  const pil = [[-1.6, -2.1], [-1.6, -0.7], [-1.6, 0.7], [-1.6, 2.1], [1.85, -2.1], [1.85, -0.7], [1.85, 0.7], [1.85, 2.1]];
  for (const [ds, dw] of pil) G.dark.push(box(0.2, 2.5, 0.2, pc + ds, fl + 1.25, pw + dw, 0, 0, 0, 1));
  // Lintels and tie beams.
  for (const ds of [-1.6, 1.85]) { G.dark.push(box(0.16, 0.24, 4.6, pc + ds, fl + 2.38, pw, 0, 0, 0, 1)); G.dark.push(box(0.12, 0.1, 4.4, pc + ds, fl + 1.9, pw, 0, 0, 0, 1)); }
  for (const dw of [-2.1, 2.1]) G.dark.push(box(3.7, 0.24, 0.16, pc + 0.12, fl + 2.38, pw + dw, 0, 0, 0, 1));
  // Plaster walls: back and the two sides (with a window gap at the side front).
  G.plaster.push(box(0.1, 1.85, 4.2, pc + 1.85, fl + 0.93, pw, 0, 0, 0, 1));
  for (const dw of [-2.1, 2.1]) G.plaster.push(box(2.3, 1.85, 0.1, pc + 0.7, fl + 0.93, pw + dw, 0, 0, 0, 1));
  // Noren over the open front, between the middle pillars.
  {
    const pos = [], uv = [], idx = [], sway = [];
    const top = fl + 2.26, bot = fl + 1.45, ww = 1.36, N = 6;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= 8; i++) {
      const u = i / 8, v = j / N;
      pos.push(pc - 1.66, top - (top - bot) * v, pw - ww / 2 + ww * u);
      uv.push(u, 1 - v); sway.push(v * v);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < 8; i++) { const p = j * 9 + i; idx.push(p, p + 9, p + 1, p + 1, p + 9, p + 10); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    G.noren.push(g);
    G.dark.push(cyl(0.025, 0.025, 1.7, 6, pc - 1.66, top + 0.03, pw, Math.PI / 2, 0, 0));
  }
  // Inner andon lamp.
  G.lamp.push(paint(box(0.32, 0.5, 0.32, pc + 1.0, fl + 0.3, pw + 1.2), 0.95, 0.85, 0.65, 1.2));
  const inner = new THREE.Vector3(pc + 1.0, fl + 0.4, pw + 1.2);
  const rf = roof(pc + 0.12, pw, fl + 2.5, 3.35, 2.65, 1.55);
  G.tiles.push(rf.top, rf.ridge, ...rf.oni);
  G.dark.push(rf.under, rf.fascia);
  /* ---------- torii ---------- */
  const ts = sR + 2.3; // torii at the water's edge, over the pier root
  const tg = Math.min(ground(ts, -1.35), ground(ts, 1.35));
  for (const side of [-1, 1]) {
    const w = side * 1.35;
    const gy = ground(ts, w);
    G.lacquer.push(cyl(0.15, 0.17, 3.5 - (gy - tg), 14, ts, gy + (3.5 - (gy - tg)) / 2 - 0.1, w, 0, 0, side * 0.03));
    G.dark.push(cyl(0.2, 0.2, 0.32, 14, ts, gy + 0.1, w));
  }
  // Kasagi (upturned top beam) as a bent box chain, black cap on red.
  for (let i = 0; i < 12; i++) {
    const u0 = -1 + (i / 12) * 2, u1 = -1 + ((i + 1) / 12) * 2;
    const y0 = tg + 3.45 + 0.22 * Math.pow(Math.abs(u0), 2.6), y1 = tg + 3.45 + 0.22 * Math.pow(Math.abs(u1), 2.6);
    const w0 = u0 * 2.35, w1 = u1 * 2.35;
    const len = Math.hypot(w1 - w0, y1 - y0), ang = Math.atan2(y1 - y0, w1 - w0);
    G.lacquer.push(box(0.34, 0.2, len + 0.02, ts, (y0 + y1) / 2, (w0 + w1) / 2, -ang, 0, 0, 1));
    G.dark.push(box(0.4, 0.1, len + 0.02, ts, (y0 + y1) / 2 + 0.15, (w0 + w1) / 2, -ang, 0, 0, 1));
  }
  G.lacquer.push(box(0.2, 0.2, 3.6, ts, tg + 2.85, 0, 0, 0, 0, 1)); // nuki
  G.lacquer.push(box(0.16, 0.42, 0.16, ts, tg + 3.16, 0, 0, 0, 0, 1)); // gakuzuka
  /* ---------- stone lanterns ---------- */
  for (const side of [-1, 1]) {
    const s = sR + 4.3, w = side * 1.75;
    lamps.push(stoneLantern(G, s, ground(s, w) - 0.05, w));
  }
  /* ---------- cherry trees ---------- */
  const trees = [[pc - 2.6, -5.0, 11], [pc - 0.8, 5.4, 23]];
  for (const [s, w, seed] of trees) {
    const t = cherry(s, ground(s, w), w, seed, 4.4);
    for (const b of t.bark) G.bark.push(paint(b, ...BARK, 0));
    G.bloom.push(t.cards);
  }
  /* ---------- prayer flags from torii to the pavilion corner ---------- */
  {
    const a = new THREE.Vector3(ts, tg + 3.0, 1.35), b = new THREE.Vector3(pc - 1.6, fl + 2.3, 2.1 + 0.1);
    const n = 16, pos = [], idx = [], col = [], sw = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const p = new THREE.Vector3().lerpVectors(a, b, t);
      p.y -= Math.sin(Math.PI * t) * 0.6;
      if (k < n) {
        const c = FLAGS[k % FLAGS.length];
        const v0 = pos.length / 3;
        const dd = 0.13;
        for (const [du, dv] of [[-dd, 0], [dd, 0], [dd, -0.36], [-dd, -0.36]]) {
          pos.push(p.x + du * 0.7, p.y + dv, p.z + du * 0.7);
          col.push(...c); sw.push(-dv * 2.2);
        }
        idx.push(v0, v0 + 2, v0 + 1, v0, v0 + 3, v0 + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    G.flags.push(g);
    const cord = limb(a, b, 0.008, 0.008, 4);
    G.flags.push(paint(cord, 0.5, 0.45, 0.35, 0));
  }

  /* ---------- materials local to the landing ---------- */
  const u = ctx.env.uniforms;
  const swayHooks = {
    vPars: 'attribute float aSway; uniform vec4 uWind; uniform float uTime;',
    vMain: `float swP = uTime * (2. + uWind.z * 3.) + position.x * 1.3 + position.z * 1.9;
      transformed.xz += uWind.xy * aSway * (.05 + .16 * uWind.z + .08 * uWind.w) * (.7 + .3 * sin(swP));
      transformed.y += aSway * .015 * sin(swP * 1.3);`,
  };
  const bloomTex = blossomTexture();
  const local = {
    bark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    bloom: new THREE.MeshStandardMaterial({ map: bloomTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, alphaToCoverage: ctx.quality.msaa > 0 }),
    flags: patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), swayHooks, { uWind: u.uWind, uTime: u.uTime }, 'flags'),
    noren: patchMaterial(M.noren.clone(), swayHooks, { uWind: u.uWind, uTime: u.uTime }, 'noren'),
  };
  patchMaterial(local.bloom, {
    vPars: 'uniform vec4 uWind; uniform float uTime;',
    vMain: 'transformed += vec3(uWind.x, 0., uWind.y) * (.03 + .05 * uWind.z) * sin(uTime * 1.7 + position.x * .9 + position.y * 1.3);',
    fEmis: 'totalEmissiveRadiance += diffuseColor.rgb * .05;',
  }, { uWind: u.uWind, uTime: u.uTime }, 'bloom');

  const group = new THREE.Group();
  group.name = 'riverObjects.landing';
  const mtx = new THREE.Matrix4().makeBasis(new THREE.Vector3(A.x, 0, A.y), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-T.x, 0, -T.y));
  mtx.setPosition(cx, 0, z0);
  const geos = [];
  const keepFor = { lamp: ['position', 'normal', 'color', 'aGlow'], bark: ['position', 'normal', 'color'], flags: ['position', 'normal', 'color', 'aSway'], noren: ['position', 'normal', 'uv', 'aSway'] };
  for (const [key, list] of Object.entries(G)) {
    if (!list.length) continue;
    const keep = keepFor[key] ?? ['position', 'normal', 'uv'];
    if (key === 'flags') for (const g of list) if (!g.attributes.aSway) g.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    for (const g of list) if (keep.includes('uv') && !g.attributes.uv) boxUV(g, 1);
    const geo = merge(list, keep);
    geo.applyMatrix4(mtx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, local[key] ?? M[key]);
    mesh.castShadow = key !== 'noren';
    mesh.receiveShadow = true;
    mesh.name = 'landing.' + key;
    group.add(mesh);
    geos.push(geo);
  }
  for (const p of lamps) p.applyMatrix4(mtx);
  inner.applyMatrix4(mtx);
  return {
    group, lamps, inner,
    dispose() { for (const g of geos) g.dispose(); bloomTex.dispose(); for (const m of Object.values(local)) m.dispose(); },
  };
}

export function createLanding(ctx, glow) {
  const { sim, coords, env } = ctx;
  let landing = null, builtFor = null;
  const light = new THREE.PointLight(0xffb070, 0, 14, 2);
  light.castShadow = false;
  light.name = 'riverObjects.landingLight';
  // Always in the scene (intensity 0 when unused) so the light count never changes: no recompiles.
  ctx.scene.add(light);

  function clear() {
    if (!landing) return;
    ctx.scene.remove(landing.group); landing.dispose(); landing = null;
    light.intensity = 0;
  }

  function update() {
    const key = sim.level ? `${sim.level.length}:${ctx.river.riverParams.version}` : null;
    if (key !== builtFor) {
      clear();
      builtFor = key;
      if (key) {
        landing = buildLanding(ctx, sim.level.length);
        ctx.scene.add(landing.group);
        light.position.copy(landing.inner);
      }
    }
    if (!landing) { light.intensity = 0; return; }
    const dist = Math.abs(coords.wz(sim.level.length) - coords.wz(sim.boat.d));
    const vis = dist < ctx.quality.drawDistance + 60;
    landing.group.visible = vis;
    const lit = updateArchGlow(env);
    light.intensity = vis ? 6 * lit : 0;
    if (vis && lit > 0.02) {
      for (const p of landing.lamps) {
        glow.add(p.x, p.y, p.z, 0.55, 0.55, 1.6 * lit, 0.8 * lit, 0.3 * lit, 1, GLOW, 0, 0, 0.5);
        glow.add(p.x, p.y, p.z, 2.0, 2.0, 0.22 * lit, 0.1 * lit, 0.04 * lit, 1, GLOW);
      }
      const p = landing.inner;
      glow.add(p.x, p.y, p.z, 1.6, 1.6, 0.5 * lit, 0.25 * lit, 0.1 * lit, 1, GLOW);
    }
  }

  return { update, reset() { clear(); builtFor = null; }, dispose: clear, get landing() { return landing; } };
}
